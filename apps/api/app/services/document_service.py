import logging
import uuid
from datetime import UTC, datetime

from fastapi import HTTPException, status
from sqlalchemy import delete, exists, func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.core.config import settings
from app.db.session import SessionLocal
from app.models.course import Course, Enrollment
from app.models.document import Document, DocumentChunk, ProcessingJob
from app.schemas.document import (
    DocumentChunkSummary,
    DocumentDetailResponse,
    DocumentListResponse,
    DocumentProcessingStatusResponse,
    DocumentResponse,
    ProcessingJobResponse,
)
from app.services.ai_providers import EmbeddingProvider
from app.services.chunking_service import chunk_parsed_document
from app.services.embedding_service import (
    EMBED_NOT_STARTED,
    EMBED_PENDING,
    JOB_TYPE_EMBED,
    embed_document_chunks,
)
from app.services.file_validation import validate_uploaded_file
from app.services.parsers import DocumentParseError, parse_document_bytes
from app.services.storage_service import (
    ObjectStorageProvider,
    StorageConfigurationError,
    StorageError,
    StorageObjectNotFoundError,
    generate_storage_key,
)

logger = logging.getLogger(__name__)

JOB_TYPE_PARSE = "DOCUMENT_PARSE"
STATUS_PENDING = "PENDING"
STATUS_PROCESSING = "PROCESSING"
STATUS_COMPLETED = "COMPLETED"
STATUS_FAILED = "FAILED"


def _get_course_with_access(
    db: Session,
    course_id: uuid.UUID,
    user_id: uuid.UUID,
    *,
    require_owner: bool = False,
) -> Course:
    course = db.get(Course, course_id)
    if course is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Course not found.",
        )

    is_owner = course.owner_id == user_id
    if require_owner:
        if not is_owner:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only the course owner can modify documents for this course.",
            )
        return course

    is_enrolled = (
        db.scalar(
            select(Enrollment.id).where(
                Enrollment.course_id == course_id,
                Enrollment.user_id == user_id,
            )
        )
        is not None
    )
    if not (is_owner or is_enrolled):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to access documents in this course.",
        )
    return course


def _get_document_with_access(
    db: Session,
    document_id: uuid.UUID,
    user_id: uuid.UUID,
    *,
    require_owner: bool = False,
) -> Document:
    document = db.scalar(
        select(Document)
        .options(selectinload(Document.course), selectinload(Document.processing_jobs))
        .where(Document.id == document_id)
    )
    if document is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found.",
        )

    _get_course_with_access(
        db,
        document.course_id,
        user_id,
        require_owner=require_owner,
    )
    return document


def _get_chunk_metrics(
    db: Session,
    document_ids: list[uuid.UUID],
) -> tuple[dict[uuid.UUID, int], dict[uuid.UUID, int]]:
    if not document_ids:
        return {}, {}
    total_rows = db.execute(
        select(DocumentChunk.document_id, func.count(DocumentChunk.id))
        .where(DocumentChunk.document_id.in_(document_ids))
        .group_by(DocumentChunk.document_id)
    ).all()
    embedded_rows = db.execute(
        select(DocumentChunk.document_id, func.count(DocumentChunk.id))
        .where(
            DocumentChunk.document_id.in_(document_ids),
            DocumentChunk.embedding.is_not(None),
        )
        .group_by(DocumentChunk.document_id)
    ).all()
    return (
        {row[0]: int(row[1]) for row in total_rows},
        {row[0]: int(row[1]) for row in embedded_rows},
    )


def _latest_job(jobs: list[ProcessingJob]) -> ProcessingJob | None:
    if not jobs:
        return None
    return max(jobs, key=lambda job: job.created_at)


def _build_document_response(
    document: Document,
    *,
    chunk_count: int,
    embedded_chunk_count: int = 0,
) -> DocumentResponse:
    latest = _latest_job(document.processing_jobs)
    return DocumentResponse(
        id=document.id,
        course_id=document.course_id,
        course_code=document.course.code if document.course else None,
        course_title=document.course.title if document.course else None,
        filename=document.filename,
        mime_type=document.mime_type,
        file_size_bytes=document.file_size_bytes,
        processing_status=document.processing_status,
        embedding_status=document.embedding_status,
        page_count=document.page_count,
        chunk_count=chunk_count,
        embedded_chunk_count=embedded_chunk_count,
        latest_job=(
            ProcessingJobResponse.model_validate(latest) if latest is not None else None
        ),
        created_at=document.created_at,
        updated_at=document.updated_at,
    )


def upload_course_document(
    db: Session,
    *,
    course_id: uuid.UUID,
    user_id: uuid.UUID,
    filename: str | None,
    content_type: str | None,
    data: bytes,
    storage_provider: ObjectStorageProvider,
) -> tuple[DocumentResponse, uuid.UUID]:
    """
    Validate file, store binary in cloud object storage, and persist Document +
    PENDING ProcessingJob records in PostgreSQL.
    """
    course = _get_course_with_access(db, course_id, user_id, require_owner=True)

    validated = validate_uploaded_file(
        filename=filename,
        content_type=content_type,
        data=data,
        max_size_bytes=settings.MAX_UPLOAD_SIZE_BYTES,
    )

    if not storage_provider.is_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Cloud object storage (Cloudflare R2) is not configured on this server. "
                "Upload rejected without storing binaries in PostgreSQL."
            ),
        )

    document_id = uuid.uuid4()
    storage_key = generate_storage_key(
        course_id=course.id,
        document_id=document_id,
        filename=validated.sanitized_filename,
    )

    try:
        storage_provider.upload_bytes(
            key=storage_key,
            data=data,
            content_type=validated.canonical_mime,
        )
    except StorageConfigurationError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except StorageError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(exc),
        ) from exc

    document = Document(
        id=document_id,
        course_id=course.id,
        filename=validated.sanitized_filename,
        storage_key=storage_key,
        mime_type=validated.canonical_mime,
        file_size_bytes=validated.file_size_bytes,
        processing_status=STATUS_PENDING,
        page_count=None,
    )
    job = ProcessingJob(
        document_id=document_id,
        job_type=JOB_TYPE_PARSE,
        status=STATUS_PENDING,
    )

    try:
        db.add(document)
        db.add(job)
        db.commit()
    except Exception as exc:
        db.rollback()
        try:
            storage_provider.delete_object(storage_key)
        except StorageError:
            logger.warning("Failed best-effort cleanup of storage key=%s after DB rollback", storage_key)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to save uploaded document metadata.",
        ) from exc

    db.refresh(document)
    db.refresh(job)
    document.course = course
    document.processing_jobs = [job]

    return _build_document_response(document, chunk_count=0), job.id


def process_document(
    db: Session,
    *,
    document_id: uuid.UUID,
    job_id: uuid.UUID,
    storage_provider: ObjectStorageProvider,
    embedding_provider: EmbeddingProvider | None = None,
) -> None:
    """
    Execute document download, parsing, chunking, and PostgreSQL persistence,
    followed by background embedding generation when an embedding provider is configured.

    Guarded against duplicate execution on the same job and safe against partial writes.
    """
    job = db.get(ProcessingJob, job_id)
    document = db.get(Document, document_id)
    if job is None or document is None or job.document_id != document.id:
        return

    if job.status in {STATUS_PROCESSING, STATUS_COMPLETED}:
        return

    now = datetime.now(UTC)
    job.status = STATUS_PROCESSING
    job.started_at = now
    job.completed_at = None
    job.error_details = None
    document.processing_status = STATUS_PROCESSING
    db.commit()

    try:
        raw_bytes = storage_provider.download_bytes(document.storage_key)
        parsed = parse_document_bytes(raw_bytes, document.mime_type)
        chunk_payloads = chunk_parsed_document(
            parsed,
            max_chars=settings.CHUNK_MAX_CHARS,
            overlap_chars=settings.CHUNK_OVERLAP_CHARS,
        )
        if not chunk_payloads:
            raise DocumentParseError("No textual chunks were generated from document.")

        # Replace previous chunks cleanly before inserting new ones
        db.execute(
            delete(DocumentChunk).where(DocumentChunk.document_id == document.id)
        )
        db.add_all(
            [
                DocumentChunk(
                    document_id=document.id,
                    chunk_index=chunk.chunk_index,
                    text_content=chunk.text_content,
                    page_number=chunk.page_number,
                    metadata_json=chunk.metadata_json,
                    embedding=None,
                )
                for chunk in chunk_payloads
            ]
        )

        document.page_count = parsed.page_count
        document.processing_status = STATUS_COMPLETED
        document.embedding_status = EMBED_NOT_STARTED
        job.status = STATUS_COMPLETED
        job.completed_at = datetime.now(UTC)
        job.error_details = None
        db.commit()
    except (DocumentParseError, StorageError) as exc:
        db.rollback()
        _mark_job_failed(db, document_id=document.id, job_id=job.id, reason=str(exc))
        return
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        logger.warning(
            "Unexpected document processing failure doc_id=%s (%s)",
            document.id,
            exc.__class__.__name__,
        )
        _mark_job_failed(
            db,
            document_id=document.id,
            job_id=job.id,
            reason=f"Unexpected processing error ({exc.__class__.__name__}). Please retry.",
        )
        return

    if embedding_provider is not None and embedding_provider.is_configured():
        embed_job = ProcessingJob(
            document_id=document.id,
            job_type=JOB_TYPE_EMBED,
            status=EMBED_PENDING,
        )
        document.embedding_status = EMBED_PENDING
        db.add(embed_job)
        db.commit()
        db.refresh(embed_job)
        embed_document_chunks(
            db,
            document_id=document.id,
            job_id=embed_job.id,
            embedding_provider=embedding_provider,
        )


def _mark_job_failed(
    db: Session,
    *,
    document_id: uuid.UUID,
    job_id: uuid.UUID,
    reason: str,
) -> None:
    document = db.get(Document, document_id)
    job = db.get(ProcessingJob, job_id)
    if document is not None:
        document.processing_status = STATUS_FAILED
    if job is not None:
        job.status = STATUS_FAILED
        job.completed_at = datetime.now(UTC)
        job.error_details = reason[:1000]
    db.commit()


def run_document_processing_task(
    document_id: uuid.UUID,
    job_id: uuid.UUID,
    storage_provider: ObjectStorageProvider,
    embedding_provider: EmbeddingProvider | None = None,
) -> None:
    """BackgroundTasks entrypoint managing an isolated database session."""
    db = SessionLocal()
    try:
        process_document(
            db,
            document_id=document_id,
            job_id=job_id,
            storage_provider=storage_provider,
            embedding_provider=embedding_provider,
        )
    finally:
        db.close()


def list_documents(
    db: Session,
    *,
    user_id: uuid.UUID,
    course_id: uuid.UUID | None = None,
    processing_status: str | None = None,
    limit: int = 20,
    offset: int = 0,
) -> DocumentListResponse:
    """List documents for a specific course or across all courses accessible to user."""
    if course_id is not None:
        _get_course_with_access(db, course_id, user_id, require_owner=False)
        access_filter = Document.course_id == course_id
    else:
        is_enrolled_subquery = exists(
            select(Enrollment.id).where(
                Enrollment.course_id == Course.id,
                Enrollment.user_id == user_id,
            )
        )
        accessible_courses = select(Course.id).where(
            or_(Course.owner_id == user_id, is_enrolled_subquery)
        )
        access_filter = Document.course_id.in_(accessible_courses)

    filters = [access_filter]
    if processing_status:
        filters.append(Document.processing_status == processing_status.upper())

    total = int(
        db.scalar(select(func.count(Document.id)).where(*filters)) or 0
    )

    documents = db.scalars(
        select(Document)
        .options(selectinload(Document.course), selectinload(Document.processing_jobs))
        .where(*filters)
        .order_by(Document.created_at.desc())
        .limit(limit)
        .offset(offset)
    ).all()

    chunk_counts, embedded_counts = _get_chunk_metrics(db, [doc.id for doc in documents])

    return DocumentListResponse(
        items=[
            _build_document_response(
                doc,
                chunk_count=chunk_counts.get(doc.id, 0),
                embedded_chunk_count=embedded_counts.get(doc.id, 0),
            )
            for doc in documents
        ],
        total=total,
        limit=limit,
        offset=offset,
    )


def get_document_detail(
    db: Session,
    *,
    document_id: uuid.UUID,
    user_id: uuid.UUID,
    preview_limit: int = 10,
) -> DocumentDetailResponse:
    """Retrieve document metadata, job history, and extracted chunk previews."""
    document = _get_document_with_access(db, document_id, user_id, require_owner=False)
    chunk_counts, embedded_counts = _get_chunk_metrics(db, [document.id])
    chunk_count = chunk_counts.get(document.id, 0)
    embedded_chunk_count = embedded_counts.get(document.id, 0)

    chunks = db.scalars(
        select(DocumentChunk)
        .where(DocumentChunk.document_id == document.id)
        .order_by(DocumentChunk.chunk_index.asc())
        .limit(preview_limit)
    ).all()

    jobs_sorted = sorted(
        document.processing_jobs,
        key=lambda j: j.created_at,
        reverse=True,
    )
    latest = jobs_sorted[0] if jobs_sorted else None

    return DocumentDetailResponse(
        id=document.id,
        course_id=document.course_id,
        course_code=document.course.code if document.course else None,
        course_title=document.course.title if document.course else None,
        filename=document.filename,
        mime_type=document.mime_type,
        file_size_bytes=document.file_size_bytes,
        processing_status=document.processing_status,
        embedding_status=document.embedding_status,
        page_count=document.page_count,
        chunk_count=chunk_count,
        embedded_chunk_count=embedded_chunk_count,
        latest_job=(
            ProcessingJobResponse.model_validate(latest) if latest is not None else None
        ),
        created_at=document.created_at,
        updated_at=document.updated_at,
        processing_jobs=[
            ProcessingJobResponse.model_validate(j) for j in jobs_sorted
        ],
        chunk_preview=[
            DocumentChunkSummary.model_validate(c) for c in chunks
        ],
    )


def get_document_processing_status(
    db: Session,
    *,
    document_id: uuid.UUID,
    user_id: uuid.UUID,
) -> DocumentProcessingStatusResponse:
    """Retrieve current processing status and job execution history for a document."""
    document = _get_document_with_access(db, document_id, user_id, require_owner=False)
    chunk_counts, embedded_counts = _get_chunk_metrics(db, [document.id])
    chunk_count = chunk_counts.get(document.id, 0)
    embedded_chunk_count = embedded_counts.get(document.id, 0)
    jobs_sorted = sorted(
        document.processing_jobs,
        key=lambda j: j.created_at,
        reverse=True,
    )
    latest = jobs_sorted[0] if jobs_sorted else None

    return DocumentProcessingStatusResponse(
        document_id=document.id,
        course_id=document.course_id,
        filename=document.filename,
        processing_status=document.processing_status,
        embedding_status=document.embedding_status,
        page_count=document.page_count,
        chunk_count=chunk_count,
        embedded_chunk_count=embedded_chunk_count,
        latest_job=(
            ProcessingJobResponse.model_validate(latest) if latest is not None else None
        ),
        jobs=[ProcessingJobResponse.model_validate(j) for j in jobs_sorted],
    )


def queue_document_reprocessing(
    db: Session,
    *,
    document_id: uuid.UUID,
    user_id: uuid.UUID,
    storage_provider: ObjectStorageProvider,
) -> tuple[DocumentProcessingStatusResponse, uuid.UUID]:
    """
    Create a new PENDING ProcessingJob for a document (owner only).
    Prevents duplicate execution if a job is currently PROCESSING.
    """
    document = _get_document_with_access(db, document_id, user_id, require_owner=True)

    if not storage_provider.is_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="File storage is temporarily unavailable. Please try again later.",
        )

    has_active_job = any(
        job.status == STATUS_PROCESSING for job in document.processing_jobs
    )
    if document.processing_status == STATUS_PROCESSING or has_active_job:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Document is currently being processed.",
        )

    new_job = ProcessingJob(
        document_id=document.id,
        job_type=JOB_TYPE_PARSE,
        status=STATUS_PENDING,
    )
    document.processing_status = STATUS_PENDING
    db.add(new_job)
    db.commit()
    db.refresh(new_job)
    db.refresh(document)

    status_response = get_document_processing_status(
        db,
        document_id=document.id,
        user_id=user_id,
    )
    return status_response, new_job.id


def delete_document(
    db: Session,
    *,
    document_id: uuid.UUID,
    user_id: uuid.UUID,
    storage_provider: ObjectStorageProvider,
) -> None:
    """
    Delete a document from cloud object storage and PostgreSQL (owner only).
    Cascades deletion to DocumentChunk and ProcessingJob rows.
    """
    document = _get_document_with_access(db, document_id, user_id, require_owner=True)

    if not storage_provider.is_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="File storage is temporarily unavailable. Please try again later.",
        )

    try:
        storage_provider.delete_object(document.storage_key)
    except StorageObjectNotFoundError:
        pass
    except StorageError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(exc),
        ) from exc

    db.delete(document)
    db.commit()
