import logging
import re
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi import HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.models.assessment import (
    Assessment,
    AssessmentAttempt,
    AssessmentQuestion,
    AssessmentResponseItem,
)
from app.models.document import Document, DocumentChunk
from app.schemas.assessment import (
    AssessmentAttemptActiveResponse,
    AssessmentAttemptDetailResponse,
    AssessmentAttemptSummary,
    AssessmentDetailResponse,
    AssessmentGenerateRequest,
    AssessmentListResponse,
    AssessmentQuestionReviewView,
    AssessmentQuestionStudentView,
    AssessmentSummaryResponse,
    AttemptDraftSaveRequest,
    AttemptSubmitRequest,
    TopicPerformanceItem,
)
from app.schemas.tutor import CitationSource
from app.services.ai_providers import (
    AIProviderError,
    AIProviderRateLimitError,
    EmbeddingProvider,
    LLMProvider,
)
from app.services.document_service import _get_course_with_access
from app.services.retrieval_service import RetrievedChunk, retrieve_relevant_chunks

logger = logging.getLogger(__name__)


class _GeneratedQuestionItem(BaseModel):
    question_type: str = Field(
        description="One of: mcq, true_false, short_answer, conceptual, scenario."
    )
    topic: str = Field(description="Concise topic name covered by the question.")
    difficulty: str = Field(description="One of: easy, medium, hard.")
    prompt: str = Field(description="Clear, unambiguous question text.")
    options: list[str] | None = Field(
        default=None,
        description="4 distinct options for mcq, ['True', 'False'] for true_false, or null for open-ended.",
    )
    correct_answer: str = Field(
        description="Exact winning option text for mcq/true_false, or concise reference answer for open-ended."
    )
    grading_rubric: str = Field(
        description="Explicit grading criteria highlighting key facts required for full credit."
    )
    explanation: str = Field(
        description="Why the correct answer is right and common misconceptions."
    )
    source_numbers: list[int] = Field(
        description="1-based indices of [Source N] blocks directly supporting this question."
    )


class _GeneratedAssessmentPayload(BaseModel):
    suggested_title: str = Field(description="Concise assessment title.")
    questions: list[_GeneratedQuestionItem]


class _GradedShortAnswerPayload(BaseModel):
    score_awarded: float = Field(
        ge=0.0,
        le=1.0,
        description="Score between 0.0 and 1.0 based on the explicit grading rubric.",
    )
    is_correct: bool = Field(
        description="True when score_awarded >= 0.7 and core concepts are accurate."
    )
    confidence: float = Field(
        ge=0.0,
        le=1.0,
        description="Confidence 0.0-1.0 in this automated evaluation.",
    )
    feedback: str = Field(
        description="Concise, constructive feedback referencing what was right or missing."
    )


def _chunk_to_retrieved(row: tuple[DocumentChunk, str, str]) -> RetrievedChunk:
    chunk, filename, mime_type = row
    meta = chunk.metadata_json or {}
    slide_raw = meta.get("slide_number")
    slide_number = int(slide_raw) if isinstance(slide_raw, int) else None
    heading_raw = meta.get("heading")
    heading = str(heading_raw) if isinstance(heading_raw, str) and heading_raw else None
    return RetrievedChunk(
        chunk_id=chunk.id,
        document_id=chunk.document_id,
        document_name=filename,
        mime_type=mime_type,
        chunk_index=chunk.chunk_index,
        page_number=chunk.page_number,
        slide_number=slide_number,
        heading=heading,
        text_content=chunk.text_content,
        similarity_score=1.0,
        rrf_score=1.0,
    )


def _gather_source_chunks(
    db: Session,
    *,
    user_id: uuid.UUID,
    payload: AssessmentGenerateRequest,
    embedding_provider: EmbeddingProvider,
) -> list[RetrievedChunk]:
    pool_limit = min(14, max(6, payload.question_count * 2))

    if payload.topic:
        retrieved = retrieve_relevant_chunks(
            db,
            user_id=user_id,
            course_id=payload.course_id,
            query_text=payload.topic,
            embedding_provider=embedding_provider,
            document_ids=payload.document_ids,
            top_k=pool_limit,
        )
        if retrieved:
            return retrieved
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=(
                f"Uploaded course materials do not contain enough grounded content on "
                f"topic '{payload.topic}'. Try broadening the topic or uploading relevant documents."
            ),
        )

    stmt = (
        select(DocumentChunk, Document.filename, Document.mime_type)
        .join(Document, DocumentChunk.document_id == Document.id)
        .where(
            Document.course_id == payload.course_id,
            Document.processing_status == "COMPLETED",
        )
        .order_by(Document.created_at.desc(), DocumentChunk.chunk_index.asc())
        .limit(pool_limit)
    )
    if payload.document_ids:
        stmt = stmt.where(Document.id.in_(payload.document_ids))

    rows = db.execute(stmt).all()
    if not rows:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=(
                "No extracted course documents are available for assessment generation. "
                "Upload and process PDF, PPTX, or DOCX materials in the Study Library first."
            ),
        )
    return [_chunk_to_retrieved((r[0], r[1], r[2])) for r in rows]


def _chunks_to_citations(
    chunks: list[RetrievedChunk],
    source_numbers: list[int],
) -> list[dict[str, Any]]:
    selected: list[tuple[int, RetrievedChunk]] = []
    seen_ids: set[uuid.UUID] = set()
    for num in source_numbers:
        if 1 <= num <= len(chunks):
            ch = chunks[num - 1]
            if ch.chunk_id not in seen_ids:
                seen_ids.add(ch.chunk_id)
                selected.append((num, ch))

    if not selected and chunks:
        selected = [(1, chunks[0])]

    citations: list[dict[str, Any]] = []
    for num, ch in selected:
        excerpt = " ".join(ch.text_content.split())
        if len(excerpt) > 220:
            excerpt = excerpt[:217].rstrip() + "..."
        citations.append(
            CitationSource(
                source_number=num,
                document_id=ch.document_id,
                document_name=ch.document_name,
                chunk_id=ch.chunk_id,
                chunk_index=ch.chunk_index,
                page_number=ch.page_number,
                slide_number=ch.slide_number,
                heading=ch.heading,
                excerpt=excerpt,
                score=ch.similarity_score,
            ).model_dump(mode="json")
        )
    return citations


def _normalize_text(value: str | None) -> str:
    if not value:
        return ""
    return re.sub(r"\s+", " ", value.strip().lower())


def _normalize_question_item(
    raw: _GeneratedQuestionItem,
    allowed_types: list[str],
    default_difficulty: str,
) -> _GeneratedQuestionItem:
    q_type = raw.question_type.strip().lower()
    if q_type not in allowed_types:
        q_type = allowed_types[0]

    options = raw.options
    correct = raw.correct_answer.strip()

    if q_type == "true_false":
        options = ["True", "False"]
        correct = "True" if correct.lower().startswith("t") else "False"
    elif q_type == "mcq":
        cleaned_opts = [o.strip() for o in (options or []) if o.strip()]
        if len(cleaned_opts) < 2:
            cleaned_opts = [correct, "None of the above"]
        if correct not in cleaned_opts:
            cleaned_opts[0] = correct
        options = cleaned_opts[:4]
    else:
        options = None

    diff = raw.difficulty.strip().lower()
    if diff not in {"easy", "medium", "hard"}:
        diff = "medium" if default_difficulty == "mixed" else default_difficulty

    return _GeneratedQuestionItem(
        question_type=q_type,
        topic=raw.topic.strip() or "General Course Material",
        difficulty=diff,
        prompt=raw.prompt.strip(),
        options=options,
        correct_answer=correct,
        grading_rubric=raw.grading_rubric.strip() or f"Matches key concept: {correct}",
        explanation=raw.explanation.strip() or f"Expected answer: {correct}",
        source_numbers=raw.source_numbers or [1],
    )


def generate_assessment(
    db: Session,
    *,
    user_id: uuid.UUID,
    payload: AssessmentGenerateRequest,
    embedding_provider: EmbeddingProvider,
    llm_provider: LLMProvider,
) -> AssessmentDetailResponse:
    """Generate a grounded assessment from course materials via RAG + Gemini structured output."""
    course = _get_course_with_access(
        db, payload.course_id, user_id, require_owner=False
    )

    if not llm_provider.is_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Question generation is temporarily unavailable. Please try again later.",
        )

    chunks = _gather_source_chunks(
        db,
        user_id=user_id,
        payload=payload,
        embedding_provider=embedding_provider,
    )

    source_blocks: list[str] = []
    for idx, ch in enumerate(chunks, start=1):
        loc = ch.document_name
        if ch.slide_number is not None:
            loc += f" | Slide {ch.slide_number}"
        elif ch.page_number is not None:
            loc += f" | Page {ch.page_number}"
        if ch.heading:
            loc += f" | {ch.heading}"
        source_blocks.append(f"[Source {idx}] ({loc})\n{ch.text_content}")

    context_text = "\n\n---\n\n".join(source_blocks)
    system_instruction = (
        "You are an academic exam designer for EduMind AI. Generate unambiguous, "
        "non-duplicate assessment questions strictly grounded in the numbered [Source N] "
        "excerpts provided. Never invent external facts or cite nonexistent sources."
    )
    prompt = (
        f"COURSE: {course.code} — {course.title}\n"
        f"REQUESTED QUESTION COUNT: {payload.question_count}\n"
        f"ALLOWED QUESTION TYPES: {', '.join(payload.question_types)}\n"
        f"DIFFICULTY: {payload.difficulty}\n"
        f"ASSESSMENT MODE: {payload.assessment_mode}\n"
        f"TOPIC FOCUS: {payload.topic or 'Comprehensive course coverage'}\n\n"
        "COURSE EXCERPTS:\n"
        f"{context_text}\n\n"
        f"Generate exactly {payload.question_count} unique questions distributed across "
        f"the allowed question types ({', '.join(payload.question_types)}). "
        "For mcq provide 4 distinct options where correct_answer matches one option verbatim. "
        "For true_false use options ['True', 'False']. For short_answer, conceptual, and scenario "
        "set options to null and supply a clear correct_answer + grading_rubric. "
        "Populate source_numbers with the 1-based [Source N] numbers supporting each question."
    )

    try:
        generated = llm_provider.generate_structured(
            system_instruction=system_instruction,
            prompt=prompt,
            response_schema=_GeneratedAssessmentPayload,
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

    seen_prompts: set[str] = set()
    normalized_items: list[_GeneratedQuestionItem] = []
    for raw_q in generated.questions:
        norm_prompt = _normalize_text(raw_q.prompt)
        if not norm_prompt or norm_prompt in seen_prompts:
            continue
        seen_prompts.add(norm_prompt)
        normalized_items.append(
            _normalize_question_item(
                raw_q,
                list(payload.question_types),
                payload.difficulty,
            )
        )
        if len(normalized_items) >= payload.question_count:
            break

    if not normalized_items:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Failed to generate valid grounded questions from the provided materials.",
        )

    assessment_title = (
        payload.title
        or (generated.suggested_title.strip() if generated.suggested_title else None)
        or f"{course.code} Practice Assessment"
    )[:255]

    assessment = Assessment(
        user_id=user_id,
        course_id=course.id,
        title=assessment_title,
        topic=payload.topic,
        difficulty=payload.difficulty,
        assessment_mode=payload.assessment_mode,
        question_types_json=list(payload.question_types),
        source_document_ids_json=(
            [str(d) for d in payload.document_ids] if payload.document_ids else None
        ),
        time_limit_minutes=payload.time_limit_minutes,
        question_count=len(normalized_items),
    )
    db.add(assessment)
    db.flush()

    question_rows: list[AssessmentQuestion] = []
    for idx, item in enumerate(normalized_items):
        citations = _chunks_to_citations(chunks, item.source_numbers)
        q_row = AssessmentQuestion(
            assessment_id=assessment.id,
            question_index=idx,
            question_type=item.question_type,
            topic=item.topic[:255],
            difficulty=item.difficulty,
            prompt=item.prompt,
            options_json=item.options,
            correct_answer=item.correct_answer,
            grading_rubric=item.grading_rubric,
            explanation=item.explanation,
            citations_json=citations,
        )
        question_rows.append(q_row)

    db.add_all(question_rows)
    db.commit()
    db.refresh(assessment)
    assessment.course = course
    assessment.questions = question_rows
    assessment.attempts = []

    return _build_assessment_detail(assessment)


def _to_student_question(q: AssessmentQuestion) -> AssessmentQuestionStudentView:
    return AssessmentQuestionStudentView(
        id=q.id,
        question_index=q.question_index,
        question_type=q.question_type,  # type: ignore[arg-type]
        topic=q.topic,
        difficulty=q.difficulty,
        prompt=q.prompt,
        options=q.options_json,
    )


def _to_attempt_summary(
    attempt: AssessmentAttempt,
    assessment: Assessment | None = None,
) -> AssessmentAttemptSummary:
    target = assessment or attempt.assessment
    return AssessmentAttemptSummary(
        id=attempt.id,
        assessment_id=attempt.assessment_id,
        assessment_title=target.title if target else None,
        course_id=target.course_id if target else None,
        course_code=target.course.code if target and target.course else None,
        status=attempt.status,
        started_at=attempt.started_at,
        expires_at=attempt.expires_at,
        submitted_at=attempt.submitted_at,
        duration_seconds=attempt.duration_seconds,
        score_percent=attempt.score_percent,
        points_earned=attempt.points_earned,
        points_possible=attempt.points_possible,
    )


def _build_assessment_summary(assessment: Assessment) -> AssessmentSummaryResponse:
    completed_scores = [
        a.score_percent
        for a in assessment.attempts
        if a.status in {"SUBMITTED", "TIMED_OUT"} and a.score_percent is not None
    ]
    return AssessmentSummaryResponse(
        id=assessment.id,
        course_id=assessment.course_id,
        course_code=assessment.course.code if assessment.course else None,
        course_title=assessment.course.title if assessment.course else None,
        title=assessment.title,
        topic=assessment.topic,
        difficulty=assessment.difficulty,
        assessment_mode=assessment.assessment_mode,
        question_types=list(assessment.question_types_json or []),
        time_limit_minutes=assessment.time_limit_minutes,
        question_count=assessment.question_count,
        attempts_count=len(assessment.attempts),
        latest_score_percent=completed_scores[0] if completed_scores else None,
        best_score_percent=max(completed_scores) if completed_scores else None,
        created_at=assessment.created_at,
    )


def _build_assessment_detail(assessment: Assessment) -> AssessmentDetailResponse:
    summary = _build_assessment_summary(assessment)
    return AssessmentDetailResponse(
        **summary.model_dump(),
        questions=[_to_student_question(q) for q in assessment.questions],
        attempts=[_to_attempt_summary(a, assessment) for a in assessment.attempts],
    )


def list_assessments(
    db: Session,
    *,
    user_id: uuid.UUID,
    course_id: uuid.UUID | None = None,
    limit: int = 20,
    offset: int = 0,
) -> AssessmentListResponse:
    if course_id is not None:
        _get_course_with_access(db, course_id, user_id, require_owner=False)

    filters = [Assessment.user_id == user_id]
    if course_id is not None:
        filters.append(Assessment.course_id == course_id)

    total = int(db.scalar(select(func.count(Assessment.id)).where(*filters)) or 0)
    rows = list(
        db.scalars(
            select(Assessment)
            .options(selectinload(Assessment.course), selectinload(Assessment.attempts))
            .where(*filters)
            .order_by(Assessment.created_at.desc())
            .limit(limit)
            .offset(offset)
        ).all()
    )
    return AssessmentListResponse(
        items=[_build_assessment_summary(a) for a in rows],
        total=total,
        limit=limit,
        offset=offset,
    )


def _get_owned_assessment(
    db: Session,
    *,
    assessment_id: uuid.UUID,
    user_id: uuid.UUID,
) -> Assessment:
    assessment = db.scalar(
        select(Assessment)
        .options(
            selectinload(Assessment.course),
            selectinload(Assessment.questions),
            selectinload(Assessment.attempts),
        )
        .where(Assessment.id == assessment_id)
    )
    if assessment is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Assessment not found.",
        )
    if assessment.user_id != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to access this assessment.",
        )
    return assessment


def get_assessment_detail(
    db: Session,
    *,
    assessment_id: uuid.UUID,
    user_id: uuid.UUID,
) -> AssessmentDetailResponse:
    assessment = _get_owned_assessment(db, assessment_id=assessment_id, user_id=user_id)
    return _build_assessment_detail(assessment)


def delete_assessment(
    db: Session,
    *,
    assessment_id: uuid.UUID,
    user_id: uuid.UUID,
) -> None:
    assessment = _get_owned_assessment(db, assessment_id=assessment_id, user_id=user_id)
    db.delete(assessment)
    db.commit()


def _to_active_attempt_response(
    attempt: AssessmentAttempt,
    assessment: Assessment,
) -> AssessmentAttemptActiveResponse:
    draft = attempt.draft_answers_json or {}
    return AssessmentAttemptActiveResponse(
        id=attempt.id,
        assessment_id=assessment.id,
        assessment_title=assessment.title,
        course_id=assessment.course_id,
        course_code=assessment.course.code if assessment.course else None,
        assessment_mode=assessment.assessment_mode,
        time_limit_minutes=assessment.time_limit_minutes,
        status=attempt.status,
        started_at=attempt.started_at,
        expires_at=attempt.expires_at,
        draft_answers=dict(draft.get("answers", {})),
        flagged_question_ids=list(draft.get("flagged_question_ids", [])),
        questions=[_to_student_question(q) for q in assessment.questions],
    )


def start_or_resume_attempt(
    db: Session,
    *,
    assessment_id: uuid.UUID,
    user_id: uuid.UUID,
    llm_provider: LLMProvider | None = None,
) -> AssessmentAttemptActiveResponse:
    assessment = _get_owned_assessment(db, assessment_id=assessment_id, user_id=user_id)
    now = datetime.now(UTC)

    in_progress = db.scalar(
        select(AssessmentAttempt)
        .where(
            AssessmentAttempt.assessment_id == assessment.id,
            AssessmentAttempt.user_id == user_id,
            AssessmentAttempt.status == "IN_PROGRESS",
        )
        .order_by(AssessmentAttempt.started_at.desc())
    )

    if in_progress is not None:
        if in_progress.expires_at and now > in_progress.expires_at:
            draft = in_progress.draft_answers_json or {}
            _grade_and_finalize_attempt(
                db,
                attempt=in_progress,
                assessment=assessment,
                answers=dict(draft.get("answers", {})),
                flagged_ids=list(draft.get("flagged_question_ids", [])),
                timed_out=True,
                llm_provider=llm_provider,
            )
        else:
            return _to_active_attempt_response(in_progress, assessment)

    expires_at = (
        now + timedelta(minutes=assessment.time_limit_minutes)
        if assessment.time_limit_minutes
        else None
    )
    attempt = AssessmentAttempt(
        assessment_id=assessment.id,
        user_id=user_id,
        status="IN_PROGRESS",
        started_at=now,
        expires_at=expires_at,
        draft_answers_json={"answers": {}, "flagged_question_ids": []},
    )
    db.add(attempt)
    db.commit()
    db.refresh(attempt)
    return _to_active_attempt_response(attempt, assessment)


def _get_owned_attempt(
    db: Session,
    *,
    attempt_id: uuid.UUID,
    user_id: uuid.UUID,
) -> AssessmentAttempt:
    attempt = db.scalar(
        select(AssessmentAttempt)
        .options(
            selectinload(AssessmentAttempt.assessment).selectinload(Assessment.course),
            selectinload(AssessmentAttempt.assessment).selectinload(Assessment.questions),
            selectinload(AssessmentAttempt.responses).selectinload(
                AssessmentResponseItem.question
            ),
        )
        .where(AssessmentAttempt.id == attempt_id)
    )
    if attempt is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Assessment attempt not found.",
        )
    if attempt.user_id != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to access this attempt.",
        )
    return attempt


def save_attempt_draft(
    db: Session,
    *,
    attempt_id: uuid.UUID,
    user_id: uuid.UUID,
    payload: AttemptDraftSaveRequest,
) -> AssessmentAttemptActiveResponse:
    attempt = _get_owned_attempt(db, attempt_id=attempt_id, user_id=user_id)
    if attempt.status != "IN_PROGRESS":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot edit answers for a submitted assessment attempt.",
        )
    attempt.draft_answers_json = {
        "answers": payload.answers,
        "flagged_question_ids": payload.flagged_question_ids,
    }
    db.commit()
    db.refresh(attempt)
    return _to_active_attempt_response(attempt, attempt.assessment)


def _grade_objective_question(
    question: AssessmentQuestion,
    student_answer: str,
) -> tuple[bool, float, str, float, str]:
    norm_student = _normalize_text(student_answer)
    norm_correct = _normalize_text(question.correct_answer)
    if not norm_student:
        return False, 0.0, "unanswered", 1.0, "No answer was submitted."

    is_match = norm_student == norm_correct
    if not is_match and question.options_json and len(norm_student) == 1:
        # Allow letter matching ('a'..'d') gracefully
        idx = ord(norm_student) - ord("a")
        if 0 <= idx < len(question.options_json):
            is_match = _normalize_text(question.options_json[idx]) == norm_correct

    if is_match:
        return True, 1.0, "exact_match", 1.0, "Correct answer."
    return (
        False,
        0.0,
        "exact_match",
        1.0,
        f"Incorrect. The expected answer is: {question.correct_answer}",
    )


def _grade_open_ended_question(
    question: AssessmentQuestion,
    student_answer: str,
    llm_provider: LLMProvider | None,
) -> tuple[bool, float, str, float, str]:
    cleaned = student_answer.strip()
    if not cleaned:
        return False, 0.0, "unanswered", 1.0, "No answer was submitted."

    if llm_provider is not None and llm_provider.is_configured():
        sys_inst = (
            "You are a fair, strict academic grader evaluating a student's written answer "
            "using explicit rubric criteria. Never award credit for vague or off-topic text."
        )
        prompt = (
            f"QUESTION ({question.question_type}): {question.prompt}\n"
            f"REFERENCE ANSWER: {question.correct_answer}\n"
            f"GRADING RUBRIC: {question.grading_rubric or question.explanation}\n"
            f"STUDENT ANSWER: {cleaned}\n\n"
            "Score from 0.0 to 1.0. Provide confidence (0.0-1.0) and specific feedback."
        )
        try:
            graded = llm_provider.generate_structured(
                system_instruction=sys_inst,
                prompt=prompt,
                response_schema=_GradedShortAnswerPayload,
            )
            score = max(0.0, min(1.0, float(graded.score_awarded)))
            return (
                bool(graded.is_correct),
                round(score, 2),
                "ai_rubric",
                round(max(0.0, min(1.0, float(graded.confidence))), 2),
                graded.feedback.strip(),
            )
        except AIProviderError:
            pass

    # Deterministic keyword-overlap fallback when LLM is unavailable
    ref_tokens = {
        tok
        for tok in re.findall(r"[a-z0-9]{4,}", _normalize_text(question.correct_answer))
    }
    ans_tokens = set(re.findall(r"[a-z0-9]{4,}", _normalize_text(cleaned)))
    if not ref_tokens:
        overlap = 1.0 if len(cleaned) >= 10 else 0.0
    else:
        overlap = len(ref_tokens & ans_tokens) / len(ref_tokens)

    score = round(min(1.0, overlap * 1.25), 2)
    is_correct = score >= 0.65
    return (
        is_correct,
        score,
        "keyword_fallback",
        0.4,
        (
            "Graded using automated keyword comparison (AI grader unavailable). "
            "Review the reference answer and explanation carefully."
        ),
    )


def _grade_and_finalize_attempt(
    db: Session,
    *,
    attempt: AssessmentAttempt,
    assessment: Assessment,
    answers: dict[str, str],
    flagged_ids: list[str],
    timed_out: bool,
    llm_provider: LLMProvider | None,
) -> AssessmentAttemptDetailResponse:
    now = datetime.now(UTC)
    expired_by_clock = bool(attempt.expires_at and now > attempt.expires_at)
    final_status = "TIMED_OUT" if (timed_out or expired_by_clock) else "SUBMITTED"

    flagged_set = set(flagged_ids)
    response_rows: list[AssessmentResponseItem] = []
    topic_stats: dict[str, dict[str, Any]] = {}

    total_earned = 0.0
    total_possible = float(len(assessment.questions))

    for question in assessment.questions:
        q_id_str = str(question.id)
        raw_ans = answers.get(q_id_str, "") or ""
        is_flagged = q_id_str in flagged_set

        if question.question_type in {"mcq", "true_false"}:
            is_correct, score, method, conf, feedback = _grade_objective_question(
                question, raw_ans
            )
        else:
            is_correct, score, method, conf, feedback = _grade_open_ended_question(
                question, raw_ans, llm_provider
            )

        total_earned += score
        resp = AssessmentResponseItem(
            attempt_id=attempt.id,
            question_id=question.id,
            student_answer=raw_ans.strip() or None,
            flagged_for_review=is_flagged,
            is_correct=is_correct,
            score_awarded=score,
            grading_method=method,
            grading_confidence=conf,
            feedback=feedback,
        )
        response_rows.append(resp)

        bucket = topic_stats.setdefault(
            question.topic,
            {
                "topic": question.topic,
                "questions_count": 0,
                "correct_count": 0,
                "points_earned": 0.0,
                "points_possible": 0.0,
            },
        )
        bucket["questions_count"] += 1
        if is_correct:
            bucket["correct_count"] += 1
        bucket["points_earned"] += score
        bucket["points_possible"] += 1.0

    topic_breakdown: list[dict[str, Any]] = []
    for item in topic_stats.values():
        possible = item["points_possible"] or 1.0
        accuracy = round((item["points_earned"] / possible) * 100.0, 1)
        topic_breakdown.append(
            TopicPerformanceItem(
                topic=item["topic"],
                questions_count=item["questions_count"],
                correct_count=item["correct_count"],
                points_earned=round(item["points_earned"], 2),
                points_possible=round(possible, 2),
                accuracy_percent=accuracy,
            ).model_dump()
        )

    score_percent = (
        round((total_earned / total_possible) * 100.0, 1)
        if total_possible > 0
        else 0.0
    )
    elapsed = max(0, int((now - attempt.started_at).total_seconds()))

    attempt.status = final_status
    attempt.submitted_at = now
    attempt.duration_seconds = elapsed
    attempt.score_percent = score_percent
    attempt.points_earned = round(total_earned, 2)
    attempt.points_possible = total_possible
    attempt.topic_breakdown_json = topic_breakdown

    db.add_all(response_rows)
    db.commit()
    db.refresh(attempt)
    attempt.responses = response_rows
    for r, q in zip(response_rows, assessment.questions, strict=True):
        r.question = q

    # Update Bayesian Knowledge Tracing mastery states & time-series snapshots
    from app.services import knowledge_tracing_service

    knowledge_tracing_service.update_mastery_from_assessment(
        db,
        user_id=attempt.user_id,
        course_id=assessment.course_id,
        graded_items=list(zip(assessment.questions, response_rows, strict=True)),
        recorded_at=now,
    )

    return _build_attempt_detail_response(attempt)


def _build_attempt_detail_response(
    attempt: AssessmentAttempt,
) -> AssessmentAttemptDetailResponse:
    summary = _to_attempt_summary(attempt, attempt.assessment)
    ordered = sorted(attempt.responses, key=lambda r: r.question.question_index)
    reviews: list[AssessmentQuestionReviewView] = []
    for r in ordered:
        q = r.question
        raw_cits = q.citations_json or []
        citations = [CitationSource.model_validate(c) for c in raw_cits]
        reviews.append(
            AssessmentQuestionReviewView(
                question_id=q.id,
                question_index=q.question_index,
                question_type=q.question_type,
                topic=q.topic,
                difficulty=q.difficulty,
                prompt=q.prompt,
                options=q.options_json,
                student_answer=r.student_answer,
                flagged_for_review=r.flagged_for_review,
                correct_answer=q.correct_answer,
                explanation=q.explanation,
                grading_rubric=q.grading_rubric,
                is_correct=r.is_correct,
                score_awarded=r.score_awarded,
                grading_method=r.grading_method,
                grading_confidence=r.grading_confidence,
                feedback=r.feedback,
                citations=citations,
            )
        )

    breakdown = [
        TopicPerformanceItem.model_validate(item)
        for item in (attempt.topic_breakdown_json or [])
    ]
    return AssessmentAttemptDetailResponse(
        **summary.model_dump(),
        topic_breakdown=breakdown,
        responses=reviews,
    )


def submit_attempt(
    db: Session,
    *,
    attempt_id: uuid.UUID,
    user_id: uuid.UUID,
    payload: AttemptSubmitRequest,
    llm_provider: LLMProvider | None = None,
) -> AssessmentAttemptDetailResponse:
    attempt = _get_owned_attempt(db, attempt_id=attempt_id, user_id=user_id)
    if attempt.status != "IN_PROGRESS":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This assessment attempt has already been submitted.",
        )

    return _grade_and_finalize_attempt(
        db,
        attempt=attempt,
        assessment=attempt.assessment,
        answers=payload.answers,
        flagged_ids=payload.flagged_question_ids,
        timed_out=payload.timed_out,
        llm_provider=llm_provider,
    )


def get_attempt_state(
    db: Session,
    *,
    attempt_id: uuid.UUID,
    user_id: uuid.UUID,
    llm_provider: LLMProvider | None = None,
) -> AssessmentAttemptActiveResponse | AssessmentAttemptDetailResponse:
    attempt = _get_owned_attempt(db, attempt_id=attempt_id, user_id=user_id)
    now = datetime.now(UTC)
    if attempt.status == "IN_PROGRESS" and attempt.expires_at and now > attempt.expires_at:
        draft = attempt.draft_answers_json or {}
        return _grade_and_finalize_attempt(
            db,
            attempt=attempt,
            assessment=attempt.assessment,
            answers=dict(draft.get("answers", {})),
            flagged_ids=list(draft.get("flagged_question_ids", [])),
            timed_out=True,
            llm_provider=llm_provider,
        )

    if attempt.status == "IN_PROGRESS":
        return _to_active_attempt_response(attempt, attempt.assessment)
    return _build_attempt_detail_response(attempt)
