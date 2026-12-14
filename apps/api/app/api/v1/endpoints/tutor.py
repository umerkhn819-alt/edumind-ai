import uuid
from typing import Annotated

from fastapi import APIRouter, Query, Response, status
from fastapi.responses import StreamingResponse

from app.api.deps import (
    CurrentUser,
    DbSession,
    EmbeddingProviderDep,
    LLMProviderDep,
)
from app.schemas.tutor import (
    CourseSourcesSummaryResponse,
    TutorChatRequest,
    TutorConversationCreateRequest,
    TutorConversationDetailResponse,
    TutorConversationResponse,
)
from app.services import tutor_service

router = APIRouter()


@router.get(
    "/courses/{course_id}/sources",
    response_model=CourseSourcesSummaryResponse,
    status_code=status.HTTP_200_OK,
    summary="Get Course Grounding Sources Summary",
)
def get_course_sources(
    course_id: uuid.UUID,
    db: DbSession,
    current_user: CurrentUser,
    embedding_provider: EmbeddingProviderDep,
    llm_provider: LLMProviderDep,
) -> CourseSourcesSummaryResponse:
    """List grounding source documents, chunk/embedding counts, and AI status for a course."""
    return tutor_service.get_course_sources_summary(
        db,
        course_id=course_id,
        user_id=current_user.id,
        embedding_provider=embedding_provider,
        llm_provider=llm_provider,
    )


@router.get(
    "/conversations",
    response_model=list[TutorConversationResponse],
    status_code=status.HTTP_200_OK,
    summary="List Tutor Conversations",
)
def list_conversations(
    db: DbSession,
    current_user: CurrentUser,
    course_id: Annotated[uuid.UUID | None, Query()] = None,
) -> list[TutorConversationResponse]:
    """List AI Tutor conversations owned by the authenticated student."""
    return tutor_service.list_conversations(
        db,
        user_id=current_user.id,
        course_id=course_id,
    )


@router.post(
    "/conversations",
    response_model=TutorConversationResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create Tutor Conversation",
)
def create_conversation(
    payload: TutorConversationCreateRequest,
    db: DbSession,
    current_user: CurrentUser,
) -> TutorConversationResponse:
    """Create a new course-scoped AI Tutor conversation."""
    return tutor_service.create_conversation(
        db,
        user_id=current_user.id,
        payload=payload,
    )


@router.get(
    "/conversations/{conversation_id}",
    response_model=TutorConversationDetailResponse,
    status_code=status.HTTP_200_OK,
    summary="Get Conversation History",
)
def get_conversation(
    conversation_id: uuid.UUID,
    db: DbSession,
    current_user: CurrentUser,
) -> TutorConversationDetailResponse:
    """Retrieve a conversation and its persisted messages and citations."""
    return tutor_service.get_conversation_detail(
        db,
        conversation_id=conversation_id,
        user_id=current_user.id,
    )


@router.delete(
    "/conversations/{conversation_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete Tutor Conversation",
)
def delete_conversation(
    conversation_id: uuid.UUID,
    db: DbSession,
    current_user: CurrentUser,
) -> Response:
    """Delete a conversation owned by the authenticated student."""
    tutor_service.delete_conversation(
        db,
        conversation_id=conversation_id,
        user_id=current_user.id,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/conversations/{conversation_id}/messages",
    status_code=status.HTTP_200_OK,
    summary="Send Message and Stream Grounded Answer",
)
def send_tutor_message(
    conversation_id: uuid.UUID,
    payload: TutorChatRequest,
    db: DbSession,
    current_user: CurrentUser,
    embedding_provider: EmbeddingProviderDep,
    llm_provider: LLMProviderDep,
) -> StreamingResponse:
    """
    Execute hybrid pgvector retrieval against course documents, stream a
    grounded Gemini response via Server-Sent Events (SSE), and persist the turn.
    """
    prepared = tutor_service.prepare_tutor_turn(
        db,
        conversation_id=conversation_id,
        user_id=current_user.id,
        payload=payload,
        embedding_provider=embedding_provider,
        llm_provider=llm_provider,
    )
    return StreamingResponse(
        tutor_service.stream_tutor_response(
            db,
            prepared=prepared,
            llm_provider=llm_provider,
        ),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
