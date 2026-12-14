import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict


class ProcessingJobResponse(BaseModel):
    """Background document processing job status and diagnostics."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    document_id: uuid.UUID
    job_type: str
    status: str
    error_details: str | None
    started_at: datetime | None
    completed_at: datetime | None
    created_at: datetime
    updated_at: datetime


class DocumentChunkSummary(BaseModel):
    """Lightweight extracted chunk summary returned in document details."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    chunk_index: int
    text_content: str
    page_number: int | None
    metadata_json: dict[str, Any] | None


class DocumentResponse(BaseModel):
    """Document metadata and latest processing status."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    course_id: uuid.UUID
    course_code: str | None = None
    course_title: str | None = None
    filename: str
    mime_type: str
    file_size_bytes: int
    processing_status: str
    embedding_status: str = "NOT_STARTED"
    page_count: int | None
    chunk_count: int = 0
    embedded_chunk_count: int = 0
    latest_job: ProcessingJobResponse | None = None
    created_at: datetime
    updated_at: datetime


class DocumentDetailResponse(DocumentResponse):
    """Detailed document view including job history and extracted chunk previews."""

    processing_jobs: list[ProcessingJobResponse] = []
    chunk_preview: list[DocumentChunkSummary] = []


class DocumentListResponse(BaseModel):
    """Paginated list of documents."""

    items: list[DocumentResponse]
    total: int
    limit: int
    offset: int


class DocumentProcessingStatusResponse(BaseModel):
    """Dedicated status response for polling document processing progress."""

    document_id: uuid.UUID
    course_id: uuid.UUID
    filename: str
    processing_status: str
    embedding_status: str = "NOT_STARTED"
    page_count: int | None
    chunk_count: int
    embedded_chunk_count: int = 0
    latest_job: ProcessingJobResponse | None = None
    jobs: list[ProcessingJobResponse] = []


class CourseEmbeddingTriggerResponse(BaseModel):
    """Summary returned when queuing embeddings across a course."""

    course_id: uuid.UUID
    queued_documents: int
    document_ids: list[uuid.UUID]
