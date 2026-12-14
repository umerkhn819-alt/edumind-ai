import uuid

from fastapi import APIRouter, Query, Response, status

from app.api.deps import (
    CurrentUser,
    DbSession,
    EmbeddingProviderDep,
    LLMProviderDep,
)
from app.schemas.learning import (
    FlashcardCreateRequest,
    FlashcardGenerateRequest,
    FlashcardListResponse,
    FlashcardResponse,
    FlashcardReviewRequest,
    FlashcardReviewResponse,
    FlashcardUpdateRequest,
)
from app.services import flashcard_service

router = APIRouter()


@router.get(
    "",
    response_model=FlashcardListResponse,
    status_code=status.HTTP_200_OK,
    summary="List Flashcards",
)
def list_flashcards(
    db: DbSession,
    current_user: CurrentUser,
    course_id: uuid.UUID | None = None,
    due_only: bool = Query(default=False),
) -> FlashcardListResponse:
    """List student flashcards with optional course filter and due-only queue filter."""
    return flashcard_service.list_flashcards(
        db,
        user_id=current_user.id,
        course_id=course_id,
        due_only=due_only,
    )


@router.post(
    "",
    response_model=FlashcardResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create Flashcard",
)
def create_flashcard(
    payload: FlashcardCreateRequest,
    db: DbSession,
    current_user: CurrentUser,
) -> FlashcardResponse:
    """Manually create a flashcard initialized for FSRS spaced repetition."""
    return flashcard_service.create_flashcard(
        db,
        user_id=current_user.id,
        payload=payload,
    )


@router.post(
    "/generate",
    response_model=FlashcardListResponse,
    status_code=status.HTTP_201_CREATED,
    summary="AI-Generate Course-Grounded Flashcards",
)
def generate_flashcards(
    payload: FlashcardGenerateRequest,
    db: DbSession,
    current_user: CurrentUser,
    embedding_provider: EmbeddingProviderDep,
    llm_provider: LLMProviderDep,
) -> FlashcardListResponse:
    """Generate spaced-repetition flashcards grounded in course study material."""
    return flashcard_service.generate_flashcards(
        db,
        user_id=current_user.id,
        payload=payload,
        embedding_provider=embedding_provider,
        llm_provider=llm_provider,
    )


@router.patch(
    "/{flashcard_id}",
    response_model=FlashcardResponse,
    status_code=status.HTTP_200_OK,
    summary="Update Flashcard",
)
def update_flashcard(
    flashcard_id: uuid.UUID,
    payload: FlashcardUpdateRequest,
    db: DbSession,
    current_user: CurrentUser,
) -> FlashcardResponse:
    """Edit a flashcard's question, answer, topic, or source reference."""
    return flashcard_service.update_flashcard(
        db,
        flashcard_id=flashcard_id,
        user_id=current_user.id,
        payload=payload,
    )


@router.delete(
    "/{flashcard_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete Flashcard",
)
def delete_flashcard(
    flashcard_id: uuid.UUID,
    db: DbSession,
    current_user: CurrentUser,
) -> Response:
    """Delete a flashcard owned by the authenticated student."""
    flashcard_service.delete_flashcard(
        db,
        flashcard_id=flashcard_id,
        user_id=current_user.id,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/{flashcard_id}/review",
    response_model=FlashcardReviewResponse,
    status_code=status.HTTP_200_OK,
    summary="Submit FSRS Flashcard Review",
)
def review_flashcard(
    flashcard_id: uuid.UUID,
    payload: FlashcardReviewRequest,
    db: DbSession,
    current_user: CurrentUser,
) -> FlashcardReviewResponse:
    """Record recall feedback (1=Again, 2=Hard, 3=Good, 4=Easy) and schedule next review."""
    return flashcard_service.review_flashcard(
        db,
        flashcard_id=flashcard_id,
        user_id=current_user.id,
        payload=payload,
    )
