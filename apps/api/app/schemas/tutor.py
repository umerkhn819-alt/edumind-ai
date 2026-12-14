import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.document import DocumentResponse

TutorMode = Literal["socratic", "detailed", "exam"]


class CitationSource(BaseModel):
    """Verified source citation linked to an extracted course chunk."""

    source_number: int
    document_id: uuid.UUID
    document_name: str
    chunk_id: uuid.UUID
    chunk_index: int
    page_number: int | None = None
    slide_number: int | None = None
    heading: str | None = None
    excerpt: str
    score: float


class TutorMessageResponse(BaseModel):
    """Persisted user or assistant message inside a tutor conversation."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    conversation_id: uuid.UUID
    role: Literal["user", "assistant"]
    content: str
    citations: list[CitationSource] = []
    model_name: str | None = None
    grounded: bool = True
    created_at: datetime


class TutorConversationCreateRequest(BaseModel):
    """Create a course-scoped AI Tutor conversation."""

    course_id: uuid.UUID
    title: str | None = Field(default=None, max_length=255)
    tutor_mode: TutorMode = "detailed"

    @field_validator("title", mode="after")
    @classmethod
    def clean_title(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = " ".join(v.split())
        return cleaned if cleaned else None


class TutorConversationResponse(BaseModel):
    """Summary of a persisted tutor conversation."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    course_id: uuid.UUID
    course_code: str | None = None
    course_title: str | None = None
    title: str
    tutor_mode: str
    message_count: int = 0
    created_at: datetime
    updated_at: datetime


class TutorConversationDetailResponse(TutorConversationResponse):
    """Conversation metadata plus chronological message history."""

    messages: list[TutorMessageResponse] = []


class TutorChatRequest(BaseModel):
    """Send a student prompt to an existing tutor conversation."""

    message: str = Field(..., min_length=1, max_length=4000)
    document_ids: list[uuid.UUID] | None = None
    top_k: int | None = Field(default=None, ge=1, le=15)
    tutor_mode: TutorMode | None = None

    @field_validator("message", mode="after")
    @classmethod
    def clean_message(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Message cannot be empty or whitespace.")
        return cleaned


class CourseSourcesSummaryResponse(BaseModel):
    """Grounding source readiness summary for a course in the AI Tutor UI."""

    course_id: uuid.UUID
    course_code: str
    course_title: str
    is_owner: bool
    total_documents: int
    extracted_documents: int
    embedded_documents: int
    total_chunks: int
    embedded_chunks: int
    ai_configured: bool
    documents: list[DocumentResponse]
