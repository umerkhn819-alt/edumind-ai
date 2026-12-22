import json
import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.core.config import settings
from app.models.document import Document, DocumentChunk
from app.models.tutor import TutorConversation, TutorMessage
from app.schemas.tutor import (
    CitationSource,
    CourseSourcesSummaryResponse,
    TutorChatRequest,
    TutorConversationCreateRequest,
    TutorConversationDetailResponse,
    TutorConversationResponse,
    TutorMessageResponse,
)
from app.services.ai_providers import (
    AIProviderError,
    AIProviderRateLimitError,
    EmbeddingProvider,
    LLMProvider,
)
from app.services.document_service import (
    _get_course_with_access,
    list_documents,
)
from app.services.retrieval_service import RetrievedChunk, retrieve_relevant_chunks

DEFAULT_CONVERSATION_TITLE = "New Study Session"

_MODE_INSTRUCTIONS = {
    "socratic": (
        "Adopt a Socratic tutoring style: guide the student step-by-step with clear "
        "explanations and check-in questions grounded in the retrieved material."
    ),
    "detailed": (
        "Provide a clear, thorough, structured academic explanation grounded directly "
        "in the retrieved course materials."
    ),
    "exam": (
        "Focus on exam readiness: highlight key definitions, formulas, edge cases, "
        "and concise revision takeaways grounded in the retrieved course materials."
    ),
}


def _build_citations(chunks: list[RetrievedChunk]) -> list[CitationSource]:
    citations: list[CitationSource] = []
    for idx, chunk in enumerate(chunks, start=1):
        excerpt = " ".join(chunk.text_content.split())
        if len(excerpt) > 260:
            excerpt = excerpt[:257].rstrip() + "..."
        citations.append(
            CitationSource(
                source_number=idx,
                document_id=chunk.document_id,
                document_name=chunk.document_name,
                chunk_id=chunk.chunk_id,
                chunk_index=chunk.chunk_index,
                page_number=chunk.page_number,
                slide_number=chunk.slide_number,
                heading=chunk.heading,
                excerpt=excerpt,
                score=chunk.similarity_score,
            )
        )
    return citations


def _format_source_location(chunk: RetrievedChunk) -> str:
    parts: list[str] = [chunk.document_name]
    if chunk.slide_number is not None:
        parts.append(f"Slide {chunk.slide_number}")
    elif chunk.page_number is not None:
        parts.append(f"Page {chunk.page_number}")
    if chunk.heading:
        parts.append(f"Section: {chunk.heading}")
    return " | ".join(parts)


def build_rag_system_instruction(tutor_mode: str) -> str:
    mode_guidance = _MODE_INSTRUCTIONS.get(tutor_mode, _MODE_INSTRUCTIONS["detailed"])
    return (
        "You are EduMind AI's Study Assistant, helping a student understand their "
        "uploaded course materials in clear, approachable, student-friendly language. "
        "Avoid technical AI or backend jargon such as RAG, embeddings, chunks, or vector search.\n"
        f"{mode_guidance}\n\n"
        "STRICT GROUNDING RULES:\n"
        "1. Base your answer primarily on the numbered [Source N] excerpts provided below.\n"
        "2. Cite supporting sources inline using [Source N] alongside document names and page/slide numbers.\n"
        "3. Never fabricate citations, page numbers, slide numbers, or pretend outside facts came from course materials.\n"
        "4. If the provided [Source N] excerpts do not contain enough information to fully answer the question, "
        "politely tell the student which parts aren't covered in their uploaded materials."
    )


def build_grounded_user_turn(question: str, chunks: list[RetrievedChunk]) -> str:
    context_blocks: list[str] = []
    for idx, chunk in enumerate(chunks, start=1):
        location = _format_source_location(chunk)
        context_blocks.append(f"[Source {idx}] ({location})\n{chunk.text_content}")
    context_text = "\n\n---\n\n".join(context_blocks)
    return (
        "RETRIEVED COURSE CONTEXT:\n"
        f"{context_text}\n\n"
        "STUDENT QUESTION:\n"
        f"{question}"
    )


def _derive_title(message: str) -> str:
    cleaned = " ".join(message.split())
    if len(cleaned) <= 64:
        return cleaned
    return cleaned[:61].rstrip() + "..."


def _to_message_response(msg: TutorMessage) -> TutorMessageResponse:
    raw_citations = msg.citations_json or []
    citations = [CitationSource.model_validate(item) for item in raw_citations]
    role: str = "assistant" if msg.role == "assistant" else "user"
    return TutorMessageResponse(
        id=msg.id,
        conversation_id=msg.conversation_id,
        role=role,  # type: ignore[arg-type]
        content=msg.content,
        citations=citations,
        model_name=msg.model_name,
        grounded=msg.grounded,
        created_at=msg.created_at,
    )


def _to_conversation_response(
    conv: TutorConversation,
    *,
    message_count: int,
) -> TutorConversationResponse:
    return TutorConversationResponse(
        id=conv.id,
        course_id=conv.course_id,
        course_code=conv.course.code if conv.course else None,
        course_title=conv.course.title if conv.course else None,
        title=conv.title,
        tutor_mode=conv.tutor_mode,
        message_count=message_count,
        created_at=conv.created_at,
        updated_at=conv.updated_at,
    )


def _get_owned_conversation(
    db: Session,
    *,
    conversation_id: uuid.UUID,
    user_id: uuid.UUID,
) -> TutorConversation:
    conv = db.scalar(
        select(TutorConversation)
        .options(
            selectinload(TutorConversation.course),
            selectinload(TutorConversation.messages),
        )
        .where(TutorConversation.id == conversation_id)
    )
    if conv is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found.",
        )
    if conv.user_id != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to access this conversation.",
        )
    # Re-verify user still holds course access
    _get_course_with_access(db, conv.course_id, user_id, require_owner=False)
    return conv


def get_course_sources_summary(
    db: Session,
    *,
    course_id: uuid.UUID,
    user_id: uuid.UUID,
    embedding_provider: EmbeddingProvider,
    llm_provider: LLMProvider,
) -> CourseSourcesSummaryResponse:
    course = _get_course_with_access(db, course_id, user_id, require_owner=False)
    docs_page = list_documents(
        db,
        user_id=user_id,
        course_id=course_id,
        limit=100,
        offset=0,
    )
    total_chunks = sum(d.chunk_count for d in docs_page.items)
    embedded_chunks = sum(d.embedded_chunk_count for d in docs_page.items)
    extracted_docs = sum(
        1 for d in docs_page.items if d.processing_status == "COMPLETED"
    )
    embedded_docs = sum(
        1 for d in docs_page.items if d.embedding_status == "COMPLETED"
    )

    return CourseSourcesSummaryResponse(
        course_id=course.id,
        course_code=course.code,
        course_title=course.title,
        is_owner=(course.owner_id == user_id),
        total_documents=docs_page.total,
        extracted_documents=extracted_docs,
        embedded_documents=embedded_docs,
        total_chunks=total_chunks,
        embedded_chunks=embedded_chunks,
        ai_configured=(
            embedding_provider.is_configured() and llm_provider.is_configured()
        ),
        documents=docs_page.items,
    )


def create_conversation(
    db: Session,
    *,
    user_id: uuid.UUID,
    payload: TutorConversationCreateRequest,
) -> TutorConversationResponse:
    course = _get_course_with_access(
        db, payload.course_id, user_id, require_owner=False
    )
    conv = TutorConversation(
        user_id=user_id,
        course_id=course.id,
        title=payload.title or DEFAULT_CONVERSATION_TITLE,
        tutor_mode=payload.tutor_mode,
    )
    db.add(conv)
    db.commit()
    db.refresh(conv)
    conv.course = course
    return _to_conversation_response(conv, message_count=0)


def list_conversations(
    db: Session,
    *,
    user_id: uuid.UUID,
    course_id: uuid.UUID | None = None,
) -> list[TutorConversationResponse]:
    if course_id is not None:
        _get_course_with_access(db, course_id, user_id, require_owner=False)

    stmt = (
        select(TutorConversation)
        .options(selectinload(TutorConversation.course))
        .where(TutorConversation.user_id == user_id)
    )
    if course_id is not None:
        stmt = stmt.where(TutorConversation.course_id == course_id)

    convs = list(
        db.scalars(stmt.order_by(TutorConversation.updated_at.desc())).all()
    )
    if not convs:
        return []

    counts_rows = db.execute(
        select(TutorMessage.conversation_id, func.count(TutorMessage.id))
        .where(TutorMessage.conversation_id.in_([c.id for c in convs]))
        .group_by(TutorMessage.conversation_id)
    ).all()
    count_map = {row[0]: int(row[1]) for row in counts_rows}

    return [
        _to_conversation_response(conv, message_count=count_map.get(conv.id, 0))
        for conv in convs
    ]


def get_conversation_detail(
    db: Session,
    *,
    conversation_id: uuid.UUID,
    user_id: uuid.UUID,
) -> TutorConversationDetailResponse:
    conv = _get_owned_conversation(
        db, conversation_id=conversation_id, user_id=user_id
    )
    messages = [_to_message_response(m) for m in conv.messages]
    return TutorConversationDetailResponse(
        id=conv.id,
        course_id=conv.course_id,
        course_code=conv.course.code if conv.course else None,
        course_title=conv.course.title if conv.course else None,
        title=conv.title,
        tutor_mode=conv.tutor_mode,
        message_count=len(messages),
        created_at=conv.created_at,
        updated_at=conv.updated_at,
        messages=messages,
    )


def delete_conversation(
    db: Session,
    *,
    conversation_id: uuid.UUID,
    user_id: uuid.UUID,
) -> None:
    conv = _get_owned_conversation(
        db, conversation_id=conversation_id, user_id=user_id
    )
    db.delete(conv)
    db.commit()


def _sse_event(event: str, payload: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(payload)}\n\n"


def _insufficient_context_message(
    db: Session,
    *,
    course_id: uuid.UUID,
    course_code: str,
    embedding_provider: EmbeddingProvider,
) -> str:
    has_chunks = (
        db.scalar(
            select(DocumentChunk.id)
            .join(Document, DocumentChunk.document_id == Document.id)
            .where(
                Document.course_id == course_id,
                Document.processing_status == "COMPLETED",
            )
            .limit(1)
        )
        is not None
    )
    if not has_chunks:
        return (
            f"I could not find any extracted course materials for {course_code} yet. "
            "Please upload and process PDF, PPTX, or DOCX documents in the Study Library first, "
            "and I will answer grounded directly in your course notes."
        )

    has_embeddings = (
        db.scalar(
            select(DocumentChunk.id)
            .join(Document, DocumentChunk.document_id == Document.id)
            .where(
                Document.course_id == course_id,
                DocumentChunk.embedding.is_not(None),
            )
            .limit(1)
        )
        is not None
    )
    if not has_embeddings and embedding_provider.is_configured():
        return (
            f"Your documents for {course_code} have extracted text, but vector embeddings "
            "have not been generated yet and no exact keyword match was found. "
            "Use 'Generate Embeddings' in the Grounding Sources panel or Study Library, then ask again."
        )

    return (
        f"I searched your uploaded materials for {course_code}, but they do not contain "
        "enough relevant information to answer that question reliably. "
        "Try rephrasing with terms from your slides/notes or uploading the relevant lecture document."
    )


def prepare_tutor_turn(
    db: Session,
    *,
    conversation_id: uuid.UUID,
    user_id: uuid.UUID,
    payload: TutorChatRequest,
    embedding_provider: EmbeddingProvider,
    llm_provider: LLMProvider,
) -> dict:
    """
    Validate authorization, retrieve grounded chunks, and prepare prompt context
    before SSE streaming begins. Raises HTTPException for pre-stream validation errors.
    """
    conv = _get_owned_conversation(
        db, conversation_id=conversation_id, user_id=user_id
    )
    active_mode = payload.tutor_mode or conv.tutor_mode
    if payload.tutor_mode and payload.tutor_mode != conv.tutor_mode:
        conv.tutor_mode = payload.tutor_mode
        db.commit()

    if not llm_provider.is_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Gemini API key is not configured on this server. "
                "Set GEMINI_API_KEY to enable the AI Tutor."
            ),
        )

    try:
        retrieved = retrieve_relevant_chunks(
            db,
            user_id=user_id,
            course_id=conv.course_id,
            query_text=payload.message,
            embedding_provider=embedding_provider,
            document_ids=payload.document_ids,
            top_k=payload.top_k,
        )
    except AIProviderRateLimitError as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=str(exc),
        ) from exc
    except AIProviderError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(exc),
        ) from exc

    history_rows = conv.messages[-settings.TUTOR_HISTORY_MESSAGES :]
    history_contents = [
        {"role": m.role, "content": m.content}
        for m in history_rows
        if m.role in {"user", "assistant"}
    ]

    citations = _build_citations(retrieved)
    insufficient_text: str | None = None
    if not retrieved:
        insufficient_text = _insufficient_context_message(
            db,
            course_id=conv.course_id,
            course_code=conv.course.code if conv.course else "this course",
            embedding_provider=embedding_provider,
        )

    return {
        "conversation": conv,
        "course_id": conv.course_id,
        "question": payload.message,
        "tutor_mode": active_mode,
        "history_contents": history_contents,
        "retrieved": retrieved,
        "citations": citations,
        "insufficient_text": insufficient_text,
    }


async def stream_tutor_response(
    db: Session,
    *,
    prepared: dict,
    llm_provider: LLMProvider,
) -> AsyncIterator[str]:
    """
    Stream SSE events (`citations`, `delta`, `done` or `error`) and persist user
    and assistant messages to PostgreSQL upon successful generation.
    """
    conv: TutorConversation = prepared["conversation"]
    question: str = prepared["question"]
    tutor_mode: str = prepared["tutor_mode"]
    history_contents: list[dict[str, str]] = prepared["history_contents"]
    retrieved: list[RetrievedChunk] = prepared["retrieved"]
    citations: list[CitationSource] = prepared["citations"]
    insufficient_text: str | None = prepared["insufficient_text"]

    citations_dicts = [c.model_dump(mode="json") for c in citations]
    yield _sse_event("citations", {"citations": citations_dicts, "grounded": bool(retrieved)})

    # Hard grounding guardrail when no relevant course material matched
    if insufficient_text is not None:
        yield _sse_event("delta", {"text": insufficient_text})
        user_msg, assistant_msg = _persist_turn(
            db,
            conv=conv,
            question=question,
            answer=insufficient_text,
            citations_dicts=[],
            model_name=None,
            grounded=False,
        )
        yield _sse_event(
            "done",
            {
                "conversation_id": str(conv.id),
                "conversation_title": conv.title,
                "user_message": _to_message_response(user_msg).model_dump(mode="json"),
                "assistant_message": _to_message_response(assistant_msg).model_dump(
                    mode="json"
                ),
            },
        )
        return

    system_instruction = build_rag_system_instruction(tutor_mode)
    user_turn_prompt = build_grounded_user_turn(question, retrieved)
    contents = [*history_contents, {"role": "user", "content": user_turn_prompt}]

    answer_parts: list[str] = []
    try:
        async for chunk_text in llm_provider.generate_stream(
            system_instruction=system_instruction,
            contents=contents,
        ):
            answer_parts.append(chunk_text)
            yield _sse_event("delta", {"text": chunk_text})
    except AIProviderRateLimitError as exc:
        yield _sse_event("error", {"detail": str(exc), "status": 429})
        return
    except AIProviderError as exc:
        yield _sse_event("error", {"detail": str(exc), "status": 502})
        return
    except Exception as exc:  # noqa: BLE001
        yield _sse_event(
            "error",
            {
                "detail": f"AI streaming failed unexpectedly ({exc.__class__.__name__}).",
                "status": 502,
            },
        )
        return

    full_answer = "".join(answer_parts).strip()
    if not full_answer:
        yield _sse_event(
            "error",
            {"detail": "AI provider returned an empty response.", "status": 502},
        )
        return

    user_msg, assistant_msg = _persist_turn(
        db,
        conv=conv,
        question=question,
        answer=full_answer,
        citations_dicts=citations_dicts,
        model_name=llm_provider.model_name,
        grounded=True,
    )
    yield _sse_event(
        "done",
        {
            "conversation_id": str(conv.id),
            "conversation_title": conv.title,
            "user_message": _to_message_response(user_msg).model_dump(mode="json"),
            "assistant_message": _to_message_response(assistant_msg).model_dump(
                mode="json"
            ),
        },
    )


def _persist_turn(
    db: Session,
    *,
    conv: TutorConversation,
    question: str,
    answer: str,
    citations_dicts: list[dict],
    model_name: str | None,
    grounded: bool,
) -> tuple[TutorMessage, TutorMessage]:
    now = datetime.now(UTC)
    if conv.title == DEFAULT_CONVERSATION_TITLE:
        conv.title = _derive_title(question)
    conv.updated_at = now

    user_msg = TutorMessage(
        conversation_id=conv.id,
        role="user",
        content=question,
        citations_json=None,
        model_name=None,
        grounded=True,
        created_at=now,
    )
    assistant_msg = TutorMessage(
        conversation_id=conv.id,
        role="assistant",
        content=answer,
        citations_json=citations_dicts,
        model_name=model_name,
        grounded=grounded,
        created_at=datetime.now(UTC),
    )
    db.add(user_msg)
    db.add(assistant_msg)
    db.commit()
    db.refresh(user_msg)
    db.refresh(assistant_msg)
    db.refresh(conv)

    from app.services import knowledge_tracing_service

    knowledge_tracing_service.record_tutor_struggle_signal(
        db,
        user_id=conv.user_id,
        course_id=conv.course_id,
        query_text=question,
        recorded_at=now,
    )
    return user_msg, assistant_msg
