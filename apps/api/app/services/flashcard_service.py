import uuid
from datetime import UTC, datetime

from fastapi import HTTPException, status
from fsrs import Card, Rating, Scheduler
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.course import Course
from app.models.document import Document, DocumentChunk
from app.models.learning import Flashcard, FlashcardReviewLog
from app.schemas.learning import (
    FlashcardCreateRequest,
    FlashcardGenerateRequest,
    FlashcardListResponse,
    FlashcardResponse,
    FlashcardReviewRequest,
    FlashcardReviewResponse,
    FlashcardUpdateRequest,
)
from app.services.ai_providers import EmbeddingProvider, LLMProvider
from app.services.document_service import _get_course_with_access
from app.services.retrieval_service import retrieve_relevant_chunks

_FSRS_SCHEDULER = Scheduler()
_STATE_LABELS = {
    1: "Learning",
    2: "Review",
    3: "Relearning",
}


class _GeneratedFlashcardItem(BaseModel):
    topic: str = Field(..., min_length=1, max_length=255)
    front_question: str = Field(..., min_length=4, max_length=2000)
    back_answer: str = Field(..., min_length=2, max_length=4000)
    source_reference: str | None = Field(default=None, max_length=255)


class _GeneratedFlashcardsEnvelope(BaseModel):
    flashcards: list[_GeneratedFlashcardItem]


def _serialize_flashcard(
    card: Flashcard,
    *,
    course_code: str | None,
    now: datetime | None = None,
) -> FlashcardResponse:
    ref_now = now or datetime.now(UTC)
    state_dict = card.fsrs_state_json or {}
    state_num = state_dict.get("state")
    state_label = (
        "New"
        if card.review_count == 0
        else _STATE_LABELS.get(int(state_num) if state_num is not None else 1, "Learning")
    )
    stability = state_dict.get("stability")
    difficulty = state_dict.get("difficulty")

    return FlashcardResponse(
        id=card.id,
        course_id=card.course_id,
        course_code=course_code,
        document_id=card.document_id,
        topic=card.topic,
        front_question=card.front_question,
        back_answer=card.back_answer,
        source_reference=card.source_reference,
        due_at=card.due_at,
        last_reviewed_at=card.last_reviewed_at,
        review_count=card.review_count,
        is_due=card.due_at <= ref_now,
        stability=float(stability) if stability is not None else None,
        difficulty=float(difficulty) if difficulty is not None else None,
        state_label=state_label,
        created_at=card.created_at,
        updated_at=card.updated_at,
    )


def _get_owned_flashcard(
    db: Session,
    flashcard_id: uuid.UUID,
    user_id: uuid.UUID,
) -> tuple[Flashcard, Course]:
    row = db.execute(
        select(Flashcard, Course)
        .join(Course, Course.id == Flashcard.course_id)
        .where(Flashcard.id == flashcard_id)
    ).first()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Flashcard not found.",
        )
    flashcard, course = row
    if flashcard.user_id != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to access this flashcard.",
        )
    return flashcard, course


def list_flashcards(
    db: Session,
    *,
    user_id: uuid.UUID,
    course_id: uuid.UUID | None = None,
    due_only: bool = False,
) -> FlashcardListResponse:
    now = datetime.now(UTC)

    base_stmt = (
        select(Flashcard, Course.code)
        .join(Course, Course.id == Flashcard.course_id)
        .where(Flashcard.user_id == user_id)
    )
    count_due_stmt = select(func.count(Flashcard.id)).where(
        Flashcard.user_id == user_id,
        Flashcard.due_at <= now,
    )

    if course_id is not None:
        _get_course_with_access(db, course_id, user_id)
        base_stmt = base_stmt.where(Flashcard.course_id == course_id)
        count_due_stmt = count_due_stmt.where(Flashcard.course_id == course_id)

    if due_only:
        base_stmt = base_stmt.where(Flashcard.due_at <= now)

    rows = db.execute(
        base_stmt.order_by(Flashcard.due_at.asc(), Flashcard.created_at.desc())
    ).all()
    due_count = db.scalar(count_due_stmt) or 0

    items = [
        _serialize_flashcard(card, course_code=code, now=now) for card, code in rows
    ]
    return FlashcardListResponse(items=items, total=len(items), due_count=due_count)


def create_flashcard(
    db: Session,
    *,
    user_id: uuid.UUID,
    payload: FlashcardCreateRequest,
) -> FlashcardResponse:
    course = _get_course_with_access(db, payload.course_id, user_id)

    if payload.document_id is not None:
        doc = db.scalar(
            select(Document).where(
                Document.id == payload.document_id,
                Document.course_id == payload.course_id,
            )
        )
        if doc is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Referenced document was not found in this course.",
            )

    fsrs_card = Card()
    flashcard = Flashcard(
        user_id=user_id,
        course_id=payload.course_id,
        document_id=payload.document_id,
        topic=" ".join(payload.topic.split()),
        front_question=payload.front_question.strip(),
        back_answer=payload.back_answer.strip(),
        source_reference=payload.source_reference.strip()
        if payload.source_reference
        else None,
        fsrs_state_json=fsrs_card.to_dict(),
        due_at=fsrs_card.due,
        review_count=0,
    )
    db.add(flashcard)
    db.commit()
    db.refresh(flashcard)
    return _serialize_flashcard(flashcard, course_code=course.code)


def update_flashcard(
    db: Session,
    *,
    flashcard_id: uuid.UUID,
    user_id: uuid.UUID,
    payload: FlashcardUpdateRequest,
) -> FlashcardResponse:
    flashcard, course = _get_owned_flashcard(db, flashcard_id, user_id)
    update_data = payload.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        if isinstance(value, str):
            value = value.strip()
        setattr(flashcard, field, value)

    db.commit()
    db.refresh(flashcard)
    return _serialize_flashcard(flashcard, course_code=course.code)


def delete_flashcard(
    db: Session,
    *,
    flashcard_id: uuid.UUID,
    user_id: uuid.UUID,
) -> None:
    flashcard, _ = _get_owned_flashcard(db, flashcard_id, user_id)
    db.delete(flashcard)
    db.commit()


def review_flashcard(
    db: Session,
    *,
    flashcard_id: uuid.UUID,
    user_id: uuid.UUID,
    payload: FlashcardReviewRequest,
) -> FlashcardReviewResponse:
    flashcard, course = _get_owned_flashcard(db, flashcard_id, user_id)
    now = datetime.now(UTC)

    fsrs_card = (
        Card.from_dict(flashcard.fsrs_state_json)
        if flashcard.fsrs_state_json
        else Card()
    )
    rating_enum = Rating(payload.rating)
    updated_card, _review_log = _FSRS_SCHEDULER.review_card(fsrs_card, rating_enum, now)

    flashcard.fsrs_state_json = updated_card.to_dict()
    flashcard.due_at = updated_card.due
    flashcard.last_reviewed_at = now
    flashcard.review_count += 1

    log_entry = FlashcardReviewLog(
        flashcard_id=flashcard.id,
        user_id=user_id,
        rating=payload.rating,
        reviewed_at=now,
        scheduled_due_at=updated_card.due,
    )
    db.add(log_entry)
    db.commit()
    db.refresh(flashcard)

    from app.services import knowledge_tracing_service

    stability_val = (
        float(flashcard.fsrs_state_json["stability"])
        if isinstance(flashcard.fsrs_state_json, dict)
        and flashcard.fsrs_state_json.get("stability") is not None
        else None
    )
    knowledge_tracing_service.update_mastery_from_flashcard(
        db,
        user_id=user_id,
        course_id=flashcard.course_id,
        topic=flashcard.topic,
        rating=payload.rating,
        stability_days=stability_val,
        recorded_at=now,
    )

    return FlashcardReviewResponse(
        flashcard=_serialize_flashcard(
            flashcard, course_code=course.code, now=now
        ),
        rating=payload.rating,
        scheduled_due_at=updated_card.due,
    )


def generate_flashcards(
    db: Session,
    *,
    user_id: uuid.UUID,
    payload: FlashcardGenerateRequest,
    embedding_provider: EmbeddingProvider,
    llm_provider: LLMProvider,
) -> FlashcardListResponse:
    course = _get_course_with_access(db, payload.course_id, user_id)

    chunks_context: list[tuple[uuid.UUID, str, str]] = []
    if payload.topic:
        retrieved = retrieve_relevant_chunks(
            db,
            user_id=user_id,
            course_id=payload.course_id,
            query_text=payload.topic,
            embedding_provider=embedding_provider,
            document_ids=payload.document_ids,
            top_k=8,
        )
        for ch in retrieved:
            loc = (
                f"Page {ch.page_number}"
                if ch.page_number
                else f"Slide {ch.slide_number}"
                if ch.slide_number
                else "Excerpt"
            )
            chunks_context.append(
                (ch.document_id, f"{ch.document_name} ({loc})", ch.text_content)
            )

    if len(chunks_context) < 4:
        stmt = (
            select(DocumentChunk, Document.filename)
            .join(Document, Document.id == DocumentChunk.document_id)
            .where(
                Document.course_id == payload.course_id,
                Document.processing_status == "COMPLETED",
            )
        )
        if payload.document_ids:
            stmt = stmt.where(Document.id.in_(payload.document_ids))
        rows = db.execute(
            stmt.order_by(Document.created_at.asc(), DocumentChunk.chunk_index.asc()).limit(10)
        ).all()
        seen_text = {c[2] for c in chunks_context}
        for chunk, filename in rows:
            if chunk.text_content not in seen_text:
                meta = chunk.metadata_json or {}
                slide_raw = meta.get("slide_number")
                slide_number = int(slide_raw) if isinstance(slide_raw, int) else None
                loc = (
                    f"Page {chunk.page_number}"
                    if chunk.page_number
                    else f"Slide {slide_number}"
                    if slide_number
                    else "Excerpt"
                )
                chunks_context.append(
                    (chunk.document_id, f"{filename} ({loc})", chunk.text_content)
                )
                seen_text.add(chunk.text_content)

    if not chunks_context:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=(
                "No processed study material is available for this course yet. "
                "Upload and process documents before generating flashcards."
            ),
        )

    existing_fronts = {
        " ".join(q.lower().split())
        for q in db.scalars(
            select(Flashcard.front_question).where(
                Flashcard.user_id == user_id,
                Flashcard.course_id == payload.course_id,
            )
        ).all()
    }

    context_block = "\n\n".join(
        f"[SOURCE {idx + 1}: {ref}]\n{text[:1500]}"
        for idx, (_doc_id, ref, text) in enumerate(chunks_context[:8])
    )
    topic_directive = (
        f"Focus especially on the topic: '{payload.topic}'."
        if payload.topic
        else "Cover the core concepts, definitions, and relationships across the excerpts."
    )
    system_instruction = (
        "You are EduMind AI generating high-yield spaced-repetition flashcards strictly from "
        "verified course excerpts. Each card must test one atomic concept with a clear "
        "question/prompt on the front, a concise accurate answer on the back, a short topic "
        "label, and a source_reference matching one of the provided SOURCE headers. "
        "Never invent facts outside the provided excerpts."
    )
    prompt = (
        f"Course: {course.code} — {course.title}\n"
        f"{topic_directive}\n"
        f"Generate exactly {payload.count} distinct flashcards.\n\n"
        f"COURSE EXCERPTS:\n{context_block}"
    )

    envelope = llm_provider.generate_structured(
        system_instruction=system_instruction,
        prompt=prompt,
        response_schema=_GeneratedFlashcardsEnvelope,
    )

    created_cards: list[Flashcard] = []
    primary_doc_id = chunks_context[0][0]
    default_ref = chunks_context[0][1]

    for item in envelope.flashcards[: payload.count]:
        norm = " ".join(item.front_question.lower().split())
        if norm in existing_fronts:
            continue
        existing_fronts.add(norm)
        fsrs_card = Card()
        card = Flashcard(
            user_id=user_id,
            course_id=payload.course_id,
            document_id=primary_doc_id,
            topic=item.topic.strip(),
            front_question=item.front_question.strip(),
            back_answer=item.back_answer.strip(),
            source_reference=(item.source_reference or default_ref).strip(),
            fsrs_state_json=fsrs_card.to_dict(),
            due_at=fsrs_card.due,
            review_count=0,
        )
        db.add(card)
        created_cards.append(card)

    if not created_cards:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Generated flashcards duplicated existing cards in this course.",
        )

    db.commit()
    for card in created_cards:
        db.refresh(card)

    now = datetime.now(UTC)
    due_count = db.scalar(
        select(func.count(Flashcard.id)).where(
            Flashcard.user_id == user_id,
            Flashcard.course_id == payload.course_id,
            Flashcard.due_at <= now,
        )
    ) or 0

    return FlashcardListResponse(
        items=[
            _serialize_flashcard(card, course_code=course.code, now=now)
            for card in created_cards
        ],
        total=len(created_cards),
        due_count=due_count,
    )
