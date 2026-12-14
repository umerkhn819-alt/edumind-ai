import logging
import uuid
from datetime import UTC, datetime

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.config import settings
from app.db.session import SessionLocal
from app.models.course import Course
from app.models.document import Document, DocumentChunk, ProcessingJob
from app.services.ai_providers import AIProviderError, EmbeddingProvider

logger = logging.getLogger(__name__)

JOB_TYPE_EMBED = "EMBEDDING_GENERATE"
EMBED_NOT_STARTED = "NOT_STARTED"
EMBED_PENDING = "PENDING"
EMBED_PROCESSING = "PROCESSING"
EMBED_COMPLETED = "COMPLETED"
EMBED_FAILED = "FAILED"


def embed_document_chunks(
    db: Session,
    *,
    document_id: uuid.UUID,
    job_id: uuid.UUID,
    embedding_provider: EmbeddingProvider,
    force: bool = False,
) -> None:
    """
    Generate and persist 768-dimensional pgvector embeddings for a document's chunks.

    - Skips already-embedded chunks unless force=True (avoids duplicate API calls).
    - Commits per batch so partial progress survives transient rate limits.
    - Guards against duplicate concurrent execution on the same ProcessingJob.
    """
    job = db.get(ProcessingJob, job_id)
    document = db.get(Document, document_id)
    if job is None or document is None or job.document_id != document.id:
        return

    if job.status in {EMBED_PROCESSING, EMBED_COMPLETED}:
        return

    if not embedding_provider.is_configured():
        document.embedding_status = EMBED_FAILED
        job.status = EMBED_FAILED
        job.completed_at = datetime.now(UTC)
        job.error_details = (
            "Embedding provider is not configured. Set GEMINI_API_KEY to generate vectors."
        )
        db.commit()
        return

    job.status = EMBED_PROCESSING
    job.started_at = datetime.now(UTC)
    job.completed_at = None
    job.error_details = None
    document.embedding_status = EMBED_PROCESSING
    db.commit()

    try:
        all_chunks = list(
            db.scalars(
                select(DocumentChunk)
                .where(DocumentChunk.document_id == document.id)
                .order_by(DocumentChunk.chunk_index.asc())
            ).all()
        )
        if not all_chunks:
            raise AIProviderError(
                "Document has no extracted chunks available for embedding."
            )

        target_chunks = (
            all_chunks
            if force
            else [chunk for chunk in all_chunks if chunk.embedding is None]
        )

        batch_size = max(1, settings.EMBEDDING_BATCH_SIZE)
        for start in range(0, len(target_chunks), batch_size):
            batch = target_chunks[start : start + batch_size]
            vectors = embedding_provider.embed_documents(
                [chunk.text_content for chunk in batch],
                title=document.filename,
            )
            for chunk, vector in zip(batch, vectors, strict=True):
                chunk.embedding = vector
            db.commit()

        document.embedding_status = EMBED_COMPLETED
        job.status = EMBED_COMPLETED
        job.completed_at = datetime.now(UTC)
        job.error_details = None
        db.commit()
    except AIProviderError as exc:
        db.rollback()
        _mark_embed_failed(db, document_id=document.id, job_id=job.id, reason=str(exc))
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        logger.warning(
            "Unexpected embedding failure doc_id=%s (%s)",
            document.id,
            exc.__class__.__name__,
        )
        _mark_embed_failed(
            db,
            document_id=document.id,
            job_id=job.id,
            reason=f"Unexpected embedding error ({exc.__class__.__name__}). Please retry.",
        )


def _mark_embed_failed(
    db: Session,
    *,
    document_id: uuid.UUID,
    job_id: uuid.UUID,
    reason: str,
) -> None:
    document = db.get(Document, document_id)
    job = db.get(ProcessingJob, job_id)
    if document is not None:
        document.embedding_status = EMBED_FAILED
    if job is not None:
        job.status = EMBED_FAILED
        job.completed_at = datetime.now(UTC)
        job.error_details = reason[:1000]
    db.commit()


def run_document_embedding_task(
    document_id: uuid.UUID,
    job_id: uuid.UUID,
    embedding_provider: EmbeddingProvider,
    *,
    force: bool = False,
) -> None:
    """BackgroundTasks entrypoint running embedding generation in an isolated session."""
    db = SessionLocal()
    try:
        embed_document_chunks(
            db,
            document_id=document_id,
            job_id=job_id,
            embedding_provider=embedding_provider,
            force=force,
        )
    finally:
        db.close()


def queue_document_embedding(
    db: Session,
    *,
    document_id: uuid.UUID,
    user_id: uuid.UUID,
    embedding_provider: EmbeddingProvider,
    force: bool = False,
) -> tuple[Document, uuid.UUID]:
    """
    Create a PENDING EMBEDDING_GENERATE ProcessingJob for an extracted document.
    Strictly restricted to the course owner.
    """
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

    if document.course.owner_id != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the course owner can generate embeddings for this document.",
        )

    if document.processing_status != "COMPLETED":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Document text extraction must complete before generating embeddings.",
        )

    if not embedding_provider.is_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Gemini API key is not configured on this server. "
                "Set GEMINI_API_KEY to enable vector embeddings."
            ),
        )

    active_embed = any(
        j.job_type == JOB_TYPE_EMBED and j.status == EMBED_PROCESSING
        for j in document.processing_jobs
    )
    if document.embedding_status == EMBED_PROCESSING or active_embed:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Embedding generation is already in progress for this document.",
        )

    job = ProcessingJob(
        document_id=document.id,
        job_type=JOB_TYPE_EMBED,
        status=EMBED_PENDING,
    )
    document.embedding_status = EMBED_PENDING
    db.add(job)
    db.commit()
    db.refresh(job)
    db.refresh(document)
    return document, job.id


def queue_course_embeddings(
    db: Session,
    *,
    course_id: uuid.UUID,
    user_id: uuid.UUID,
    embedding_provider: EmbeddingProvider,
    force: bool = False,
) -> list[tuple[uuid.UUID, uuid.UUID]]:
    """
    Queue EMBEDDING_GENERATE jobs for all extracted documents in a course
    whose chunks are missing embeddings (or all extracted docs if force=True).
    """
    course = db.get(Course, course_id)
    if course is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Course not found.",
        )
    if course.owner_id != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the course owner can generate embeddings for this course.",
        )
    if not embedding_provider.is_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Gemini API key is not configured on this server. "
                "Set GEMINI_API_KEY to enable vector embeddings."
            ),
        )

    docs = list(
        db.scalars(
            select(Document)
            .options(selectinload(Document.processing_jobs))
            .where(
                Document.course_id == course_id,
                Document.processing_status == "COMPLETED",
            )
            .order_by(Document.created_at.asc())
        ).all()
    )

    queued: list[tuple[uuid.UUID, uuid.UUID]] = []
    for doc in docs:
        if doc.embedding_status == EMBED_PROCESSING:
            continue
        has_missing = (
            db.scalar(
                select(DocumentChunk.id)
                .where(
                    DocumentChunk.document_id == doc.id,
                    DocumentChunk.embedding.is_(None),
                )
                .limit(1)
            )
            is not None
        )
        if not force and doc.embedding_status == EMBED_COMPLETED and not has_missing:
            continue

        job = ProcessingJob(
            document_id=doc.id,
            job_type=JOB_TYPE_EMBED,
            status=EMBED_PENDING,
        )
        doc.embedding_status = EMBED_PENDING
        db.add(job)
        db.flush()
        queued.append((doc.id, job.id))

    db.commit()
    return queued
