import uuid
from typing import Annotated

from fastapi import (
    APIRouter,
    BackgroundTasks,
    File,
    Query,
    Response,
    UploadFile,
    status,
)

from app.api.deps import (
    CurrentUser,
    DbSession,
    EmbeddingProviderDep,
    StorageProviderDep,
)
from app.schemas.document import (
    CourseEmbeddingTriggerResponse,
    DocumentDetailResponse,
    DocumentListResponse,
    DocumentProcessingStatusResponse,
    DocumentResponse,
)
from app.services import document_service, embedding_service

router = APIRouter()


@router.post(
    "/courses/{course_id}/documents",
    response_model=DocumentResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload Course Document",
)
async def upload_course_document(
    course_id: uuid.UUID,
    background_tasks: BackgroundTasks,
    db: DbSession,
    current_user: CurrentUser,
    storage_provider: StorageProviderDep,
    embedding_provider: EmbeddingProviderDep,
    file: Annotated[UploadFile, File(...)],
) -> DocumentResponse:
    """
    Upload a PDF, PPTX, or DOCX file to cloud object storage for a course,
    create Document & ProcessingJob records, and schedule background extraction
    plus vector embedding generation when configured.
    """
    file_bytes = await file.read()
    document_response, job_id = document_service.upload_course_document(
        db,
        course_id=course_id,
        user_id=current_user.id,
        filename=file.filename,
        content_type=file.content_type,
        data=file_bytes,
        storage_provider=storage_provider,
    )
    background_tasks.add_task(
        document_service.run_document_processing_task,
        document_response.id,
        job_id,
        storage_provider,
        embedding_provider,
    )
    return document_response


@router.get(
    "/courses/{course_id}/documents",
    response_model=DocumentListResponse,
    status_code=status.HTTP_200_OK,
    summary="List Course Documents",
)
def list_course_documents(
    course_id: uuid.UUID,
    db: DbSession,
    current_user: CurrentUser,
    processing_status: Annotated[str | None, Query()] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> DocumentListResponse:
    """List documents belonging to a specific course (owner or enrolled student)."""
    return document_service.list_documents(
        db,
        user_id=current_user.id,
        course_id=course_id,
        processing_status=processing_status,
        limit=limit,
        offset=offset,
    )


@router.post(
    "/courses/{course_id}/embed",
    response_model=CourseEmbeddingTriggerResponse,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Generate Embeddings for Course Documents",
)
def embed_course_documents(
    course_id: uuid.UUID,
    background_tasks: BackgroundTasks,
    db: DbSession,
    current_user: CurrentUser,
    embedding_provider: EmbeddingProviderDep,
    force: Annotated[bool, Query()] = False,
) -> CourseEmbeddingTriggerResponse:
    """Queue background vector embedding generation for extracted course documents."""
    queued = embedding_service.queue_course_embeddings(
        db,
        course_id=course_id,
        user_id=current_user.id,
        embedding_provider=embedding_provider,
        force=force,
    )
    for doc_id, job_id in queued:
        background_tasks.add_task(
            embedding_service.run_document_embedding_task,
            doc_id,
            job_id,
            embedding_provider,
            force=force,
        )
    return CourseEmbeddingTriggerResponse(
        course_id=course_id,
        queued_documents=len(queued),
        document_ids=[doc_id for doc_id, _ in queued],
    )


@router.get(
    "/documents",
    response_model=DocumentListResponse,
    status_code=status.HTTP_200_OK,
    summary="List Study Library Documents",
)
def list_library_documents(
    db: DbSession,
    current_user: CurrentUser,
    course_id: Annotated[uuid.UUID | None, Query()] = None,
    processing_status: Annotated[str | None, Query()] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> DocumentListResponse:
    """List documents across all courses owned by or enrolled in by the student."""
    return document_service.list_documents(
        db,
        user_id=current_user.id,
        course_id=course_id,
        processing_status=processing_status,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/documents/{document_id}",
    response_model=DocumentDetailResponse,
    status_code=status.HTTP_200_OK,
    summary="Get Document Metadata and Chunks",
)
def get_document_detail(
    document_id: uuid.UUID,
    db: DbSession,
    current_user: CurrentUser,
) -> DocumentDetailResponse:
    """Retrieve document metadata, processing job history, and extracted chunk previews."""
    return document_service.get_document_detail(
        db,
        document_id=document_id,
        user_id=current_user.id,
    )


@router.get(
    "/documents/{document_id}/status",
    response_model=DocumentProcessingStatusResponse,
    status_code=status.HTTP_200_OK,
    summary="Get Document Processing Status",
)
def get_document_status(
    document_id: uuid.UUID,
    db: DbSession,
    current_user: CurrentUser,
) -> DocumentProcessingStatusResponse:
    """Retrieve current processing status and job diagnostics for a document."""
    return document_service.get_document_processing_status(
        db,
        document_id=document_id,
        user_id=current_user.id,
    )


@router.post(
    "/documents/{document_id}/process",
    response_model=DocumentProcessingStatusResponse,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Trigger or Retry Document Processing",
)
def trigger_document_processing(
    document_id: uuid.UUID,
    background_tasks: BackgroundTasks,
    db: DbSession,
    current_user: CurrentUser,
    storage_provider: StorageProviderDep,
    embedding_provider: EmbeddingProviderDep,
) -> DocumentProcessingStatusResponse:
    """Schedule parsing, chunking, and embeddings for a pending or failed document."""
    status_response, job_id = document_service.queue_document_reprocessing(
        db,
        document_id=document_id,
        user_id=current_user.id,
        storage_provider=storage_provider,
    )
    background_tasks.add_task(
        document_service.run_document_processing_task,
        document_id,
        job_id,
        storage_provider,
        embedding_provider,
    )
    return status_response


@router.post(
    "/documents/{document_id}/embed",
    response_model=DocumentProcessingStatusResponse,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Generate or Retry Document Embeddings",
)
def trigger_document_embedding(
    document_id: uuid.UUID,
    background_tasks: BackgroundTasks,
    db: DbSession,
    current_user: CurrentUser,
    embedding_provider: EmbeddingProviderDep,
    force: Annotated[bool, Query()] = False,
) -> DocumentProcessingStatusResponse:
    """Queue vector embedding generation for an already-extracted document."""
    _, job_id = embedding_service.queue_document_embedding(
        db,
        document_id=document_id,
        user_id=current_user.id,
        embedding_provider=embedding_provider,
        force=force,
    )
    background_tasks.add_task(
        embedding_service.run_document_embedding_task,
        document_id,
        job_id,
        embedding_provider,
        force=force,
    )
    return document_service.get_document_processing_status(
        db,
        document_id=document_id,
        user_id=current_user.id,
    )


@router.delete(
    "/documents/{document_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete Document",
)
def delete_document(
    document_id: uuid.UUID,
    db: DbSession,
    current_user: CurrentUser,
    storage_provider: StorageProviderDep,
) -> Response:
    """Safely delete a document from cloud object storage and PostgreSQL (owner only)."""
    document_service.delete_document(
        db,
        document_id=document_id,
        user_id=current_user.id,
        storage_provider=storage_provider,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
