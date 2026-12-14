import uuid

from fastapi import APIRouter, Query, Response, status

from app.api.deps import (
    CurrentUser,
    DbSession,
    EmbeddingProviderDep,
    LLMProviderDep,
)
from app.schemas.assessment import (
    AssessmentAttemptActiveResponse,
    AssessmentAttemptDetailResponse,
    AssessmentDetailResponse,
    AssessmentGenerateRequest,
    AssessmentListResponse,
    AttemptDraftSaveRequest,
    AttemptSubmitRequest,
)
from app.services import assessment_service

router = APIRouter()


@router.post(
    "/generate",
    response_model=AssessmentDetailResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Generate Course-Grounded AI Assessment",
)
def generate_assessment(
    payload: AssessmentGenerateRequest,
    db: DbSession,
    current_user: CurrentUser,
    embedding_provider: EmbeddingProviderDep,
    llm_provider: LLMProviderDep,
) -> AssessmentDetailResponse:
    """Generate a RAG-grounded assessment from an enrolled or owned course."""
    return assessment_service.generate_assessment(
        db,
        user_id=current_user.id,
        payload=payload,
        embedding_provider=embedding_provider,
        llm_provider=llm_provider,
    )


@router.get(
    "",
    response_model=AssessmentListResponse,
    status_code=status.HTTP_200_OK,
    summary="List Assessments",
)
def list_assessments(
    db: DbSession,
    current_user: CurrentUser,
    course_id: uuid.UUID | None = None,
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> AssessmentListResponse:
    """List assessments created by the authenticated student."""
    return assessment_service.list_assessments(
        db,
        user_id=current_user.id,
        course_id=course_id,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/attempts/{attempt_id}",
    response_model=AssessmentAttemptActiveResponse | AssessmentAttemptDetailResponse,
    status_code=status.HTTP_200_OK,
    summary="Get Assessment Attempt State or Graded Report",
)
def get_attempt_state(
    attempt_id: uuid.UUID,
    db: DbSession,
    current_user: CurrentUser,
    llm_provider: LLMProviderDep,
) -> AssessmentAttemptActiveResponse | AssessmentAttemptDetailResponse:
    """Return active attempt questions (auto-submitting if expired) or graded report."""
    return assessment_service.get_attempt_state(
        db,
        attempt_id=attempt_id,
        user_id=current_user.id,
        llm_provider=llm_provider,
    )


@router.patch(
    "/attempts/{attempt_id}/draft",
    response_model=AssessmentAttemptActiveResponse,
    status_code=status.HTTP_200_OK,
    summary="Save Assessment Attempt Draft",
)
def save_attempt_draft(
    attempt_id: uuid.UUID,
    payload: AttemptDraftSaveRequest,
    db: DbSession,
    current_user: CurrentUser,
) -> AssessmentAttemptActiveResponse:
    """Persist in-progress answers and review flags so sessions survive refresh."""
    return assessment_service.save_attempt_draft(
        db,
        attempt_id=attempt_id,
        user_id=current_user.id,
        payload=payload,
    )


@router.post(
    "/attempts/{attempt_id}/submit",
    response_model=AssessmentAttemptDetailResponse,
    status_code=status.HTTP_200_OK,
    summary="Submit and Grade Assessment Attempt",
)
def submit_attempt(
    attempt_id: uuid.UUID,
    payload: AttemptSubmitRequest,
    db: DbSession,
    current_user: CurrentUser,
    llm_provider: LLMProviderDep,
) -> AssessmentAttemptDetailResponse:
    """Submit an assessment attempt, run objective + rubric evaluation, and reveal feedback."""
    return assessment_service.submit_attempt(
        db,
        attempt_id=attempt_id,
        user_id=current_user.id,
        payload=payload,
        llm_provider=llm_provider,
    )


@router.get(
    "/{assessment_id}",
    response_model=AssessmentDetailResponse,
    status_code=status.HTTP_200_OK,
    summary="Get Assessment Detail",
)
def get_assessment_detail(
    assessment_id: uuid.UUID,
    db: DbSession,
    current_user: CurrentUser,
) -> AssessmentDetailResponse:
    """Return assessment questions (without answer keys) and attempt history."""
    return assessment_service.get_assessment_detail(
        db,
        assessment_id=assessment_id,
        user_id=current_user.id,
    )


@router.delete(
    "/{assessment_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete Assessment",
)
def delete_assessment(
    assessment_id: uuid.UUID,
    db: DbSession,
    current_user: CurrentUser,
) -> Response:
    """Delete an assessment owned by the authenticated student."""
    assessment_service.delete_assessment(
        db,
        assessment_id=assessment_id,
        user_id=current_user.id,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/{assessment_id}/attempts",
    response_model=AssessmentAttemptActiveResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Start or Resume Assessment Attempt",
)
def start_or_resume_attempt(
    assessment_id: uuid.UUID,
    db: DbSession,
    current_user: CurrentUser,
    llm_provider: LLMProviderDep,
) -> AssessmentAttemptActiveResponse:
    """Resume an active attempt or create a fresh attempt for this assessment."""
    return assessment_service.start_or_resume_attempt(
        db,
        assessment_id=assessment_id,
        user_id=current_user.id,
        llm_provider=llm_provider,
    )
