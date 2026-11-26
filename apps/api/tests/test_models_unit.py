import pytest
from sqlalchemy import inspect

from app.models.course import Course, Enrollment
from app.models.document import Document, DocumentChunk, ProcessingJob
from app.models.user import User


@pytest.mark.unit
def test_user_model_metadata() -> None:
    """Verify User model columns, table name, and relationships."""
    mapper = inspect(User)
    assert mapper.tables[0].name == "users"

    col_names = {col.key for col in mapper.columns}
    expected = {
        "id",
        "email",
        "full_name",
        "hashed_password",
        "is_active",
        "created_at",
        "updated_at",
    }
    assert expected.issubset(col_names)

    rel_names = {rel.key for rel in mapper.relationships}
    assert "owned_courses" in rel_names
    assert "enrollments" in rel_names


@pytest.mark.unit
def test_course_model_metadata() -> None:
    """Verify Course model columns, table name, and relationships."""
    mapper = inspect(Course)
    assert mapper.tables[0].name == "courses"

    col_names = {col.key for col in mapper.columns}
    expected = {
        "id",
        "title",
        "code",
        "description",
        "owner_id",
        "created_at",
        "updated_at",
    }
    assert expected.issubset(col_names)

    rel_names = {rel.key for rel in mapper.relationships}
    assert "owner" in rel_names
    assert "enrollments" in rel_names
    assert "documents" in rel_names


@pytest.mark.unit
def test_enrollment_model_metadata() -> None:
    """Verify Enrollment model columns, unique constraint, and foreign keys."""
    mapper = inspect(Enrollment)
    table = mapper.tables[0]
    assert table.name == "enrollments"

    col_names = {col.key for col in mapper.columns}
    expected = {"id", "user_id", "course_id", "enrolled_at"}
    assert expected.issubset(col_names)

    # Verify unique constraint on user_id + course_id
    uq_names = {uq.name for uq in table.constraints if hasattr(uq, "name") and uq.name}
    assert "uq_enrollment_user_course" in uq_names


@pytest.mark.unit
def test_document_model_metadata() -> None:
    """Verify Document model columns, storage key reference, and relationships."""
    mapper = inspect(Document)
    assert mapper.tables[0].name == "documents"

    col_names = {col.key for col in mapper.columns}
    expected = {
        "id",
        "course_id",
        "filename",
        "storage_key",
        "mime_type",
        "file_size_bytes",
        "processing_status",
        "page_count",
        "created_at",
        "updated_at",
    }
    assert expected.issubset(col_names)

    rel_names = {rel.key for rel in mapper.relationships}
    assert "course" in rel_names
    assert "chunks" in rel_names
    assert "processing_jobs" in rel_names


@pytest.mark.unit
def test_document_chunk_model_metadata() -> None:
    """Verify DocumentChunk metadata, unique chunk index, and pgvector column."""
    mapper = inspect(DocumentChunk)
    table = mapper.tables[0]
    assert table.name == "document_chunks"

    col_names = {col.key for col in mapper.columns}
    expected = {
        "id",
        "document_id",
        "chunk_index",
        "text_content",
        "page_number",
        "metadata_json",
        "embedding",
    }
    assert expected.issubset(col_names)

    uq_names = {uq.name for uq in table.constraints if hasattr(uq, "name") and uq.name}
    assert "uq_document_chunk_index" in uq_names


@pytest.mark.unit
def test_processing_job_model_metadata() -> None:
    """Verify ProcessingJob metadata, status fields, and relationships."""
    mapper = inspect(ProcessingJob)
    assert mapper.tables[0].name == "processing_jobs"

    col_names = {col.key for col in mapper.columns}
    expected = {
        "id",
        "document_id",
        "job_type",
        "status",
        "error_details",
        "started_at",
        "completed_at",
        "created_at",
        "updated_at",
    }
    assert expected.issubset(col_names)
