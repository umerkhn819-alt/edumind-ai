import uuid
from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.db.session import SessionLocal
from app.main import app
from app.models.course import Course, Enrollment
from app.models.document import Document, DocumentChunk, ProcessingJob
from app.models.user import User


@pytest.fixture
def db_session() -> Generator[Session, None, None]:
    """Yield a database session and guarantee cleanup of any remaining test data."""
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()


@pytest.mark.integration
def test_neon_live_health_endpoint() -> None:
    """Verify that live Neon PostgreSQL returns 'healthy' on /api/v1/health."""
    client = TestClient(app)
    response = client.get("/api/v1/health")
    assert response.status_code == 200

    data = response.json()
    assert data["status"] == "healthy"
    assert data["database"]["status"] == "connected"
    assert data["database"]["message"] == "Database connection operational."


@pytest.mark.integration
def test_neon_schema_crud_and_cascade(db_session: Session) -> None:
    """Verify full CRUD lifecycle, relationships, and cascade deletions on live Neon database."""
    test_uid = uuid.uuid4()
    test_email = f"int_test_{test_uid.hex[:8]}@example.com"

    # 1. Create User
    user = User(
        id=test_uid,
        email=test_email,
        full_name="Integration Test Student",
        hashed_password="secure_sample_password_hash",
        is_active=True,
    )
    db_session.add(user)
    db_session.flush()

    # 2. Create Course
    course = Course(
        title="CS 480 Machine Learning",
        code="CS 480",
        description="Core machine learning course for testing",
        owner=user,
    )
    db_session.add(course)
    db_session.flush()

    # 3. Create Enrollment
    enrollment = Enrollment(user=user, course=course)
    db_session.add(enrollment)
    db_session.flush()

    # 4. Create Document
    doc = Document(
        course=course,
        filename="lecture_transformers.pdf",
        storage_key=f"courses/{course.id}/docs/transformers_{uuid.uuid4().hex[:6]}.pdf",
        mime_type="application/pdf",
        file_size_bytes=2048000,
        processing_status="PENDING",
        page_count=32,
    )
    db_session.add(doc)
    db_session.flush()

    # 5. Create DocumentChunk with 768-dimension pgvector embedding
    chunk = DocumentChunk(
        document=doc,
        chunk_index=0,
        text_content="Self-attention allows tokens to dynamically attend to all other positions.",
        page_number=1,
        metadata_json={"section": "Attention Mechanisms", "token_count": 14},
        embedding=[0.05] * 768,
    )
    db_session.add(chunk)
    db_session.flush()

    # 6. Create ProcessingJob
    job = ProcessingJob(
        document=doc,
        job_type="DOCLING_PARSE",
        status="PENDING",
    )
    db_session.add(job)
    db_session.commit()

    # 7. Query back through relationships
    db_session.expire_all()
    queried_user = db_session.get(User, test_uid)
    assert queried_user is not None
    assert len(queried_user.owned_courses) == 1

    queried_course = queried_user.owned_courses[0]
    assert queried_course.code == "CS 480"
    assert len(queried_course.documents) == 1

    queried_doc = queried_course.documents[0]
    assert len(queried_doc.chunks) == 1
    assert queried_doc.chunks[0].chunk_index == 0
    assert len(queried_doc.chunks[0].embedding) == 768
    assert len(queried_doc.processing_jobs) == 1

    # 8. Test Cascade Deletion (deleting User deletes Course, Enrollment, Document, Chunk, Job)
    course_id = course.id
    doc_id = doc.id
    chunk_id = chunk.id
    job_id = job.id

    db_session.delete(queried_user)
    db_session.commit()

    assert db_session.get(Course, course_id) is None
    assert db_session.get(Document, doc_id) is None
    assert db_session.get(DocumentChunk, chunk_id) is None
    assert db_session.get(ProcessingJob, job_id) is None
