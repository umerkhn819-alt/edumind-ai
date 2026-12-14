import io
import uuid

import docx
import pytest
from fastapi.testclient import TestClient
from pptx import Presentation
from pypdf import PdfWriter
from sqlalchemy import select

from app.db.session import SessionLocal
from app.main import app
from app.models.document import Document, DocumentChunk, ProcessingJob
from app.models.user import User
from app.services.ai_providers import GeminiEmbeddingProvider, get_embedding_provider
from app.services.file_validation import DOCX_MIME, PDF_MIME, PPTX_MIME
from app.services.storage_service import (
    StorageObjectNotFoundError,
    get_storage_provider,
)


class InMemoryStorageProvider:
    """In-memory ObjectStorageProvider for database integration testing without live R2."""

    def __init__(self) -> None:
        self.objects: dict[str, tuple[bytes, str]] = {}

    def is_configured(self) -> bool:
        return True

    def upload_bytes(self, key: str, data: bytes, content_type: str) -> None:
        self.objects[key] = (data, content_type)

    def download_bytes(self, key: str) -> bytes:
        if key not in self.objects:
            raise StorageObjectNotFoundError("Object not found.")
        return self.objects[key][0]

    def delete_object(self, key: str) -> None:
        if key not in self.objects:
            raise StorageObjectNotFoundError("Object not found.")
        del self.objects[key]


def _make_text_pdf(text: str) -> bytes:
    escaped = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    stream = f"BT\n/F1 12 Tf\n72 720 Td\n({escaped}) Tj\nET\n".encode("latin-1")
    objs = [
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        b"2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n",
        b"3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
        b"4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n",
        f"5 0 obj\n<< /Length {len(stream)} >>\nstream\n".encode("ascii") + stream + b"endstream\nendobj\n",
    ]
    buf = io.BytesIO()
    buf.write(b"%PDF-1.4\n")
    offsets = [0]
    for obj in objs:
        offsets.append(buf.tell())
        buf.write(obj)
    xref = buf.tell()
    buf.write(f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n".encode("ascii"))
    for off in offsets[1:]:
        buf.write(f"{off:010d} 00000 n \n".encode("ascii"))
    buf.write(f"trailer\n<< /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode("ascii"))
    return buf.getvalue()


def _make_blank_pdf() -> bytes:
    writer = PdfWriter()
    writer.add_blank_page(612, 792)
    buf = io.BytesIO()
    writer.write(buf)
    return buf.getvalue()


def _make_docx() -> bytes:
    doc = docx.Document()
    doc.add_heading("Distributed Consensus", level=1)
    doc.add_paragraph("Raft separates leader election and log replication.")
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def _make_pptx() -> bytes:
    prs = Presentation()
    slide = prs.slides.add_slide(prs.slide_layouts[1])
    slide.shapes.title.text = "CAP Theorem"
    slide.placeholders[1].text = "Consistency, Availability, Partition Tolerance."
    buf = io.BytesIO()
    prs.save(buf)
    return buf.getvalue()


@pytest.mark.integration
def test_end_to_end_document_upload_processing_permissions_and_delete() -> None:
    """
    Live Neon PostgreSQL integration test covering:
    - Authenticated PDF, PPTX, and DOCX uploads + duplicate filenames
    - Separation of upload/storage and background extraction into DocumentChunk
    - Explicit failure tracking on scanned PDFs & retry endpoint
    - Strict course owner vs. enrolled vs. unrelated authorization checks
    - Safe deletion across storage provider and PostgreSQL cascades
    """
    memory_storage = InMemoryStorageProvider()
    disabled_embedder = GeminiEmbeddingProvider(
        api_key=None, model="gemini-embedding-001", dimensions=768
    )
    app.dependency_overrides[get_storage_provider] = lambda: memory_storage
    app.dependency_overrides[get_embedding_provider] = lambda: disabled_embedder

    suffix = uuid.uuid4().hex[:8]
    owner_email = f"docowner_{suffix}@university.edu"
    peer_email = f"docpeer_{suffix}@university.edu"
    outsider_email = f"docoutsider_{suffix}@university.edu"
    password = "AcademicPassword!2026"

    client_owner = TestClient(app)
    client_peer = TestClient(app)
    client_outsider = TestClient(app)

    try:
        # Register 3 users
        reg_owner = client_owner.post(
            "/api/v1/auth/register",
            json={"email": owner_email, "full_name": "Doc Owner", "password": password},
        )
        assert reg_owner.status_code == 201
        csrf_owner = reg_owner.json()["csrf_token"]

        reg_peer = client_peer.post(
            "/api/v1/auth/register",
            json={"email": peer_email, "full_name": "Enrolled Peer", "password": password},
        )
        assert reg_peer.status_code == 201
        csrf_peer = reg_peer.json()["csrf_token"]

        reg_outsider = client_outsider.post(
            "/api/v1/auth/register",
            json={"email": outsider_email, "full_name": "Outsider", "password": password},
        )
        assert reg_outsider.status_code == 201

        # Owner creates course; Peer enrolls
        course_res = client_owner.post(
            "/api/v1/courses",
            headers={"X-CSRF-Token": csrf_owner},
            json={"title": "Distributed Systems", "code": "cs 401"},
        )
        assert course_res.status_code == 201
        course_id = course_res.json()["id"]

        enroll_res = client_peer.post(
            "/api/v1/enrollments",
            headers={"X-CSRF-Token": csrf_peer},
            json={"course_id": course_id},
        )
        assert enroll_res.status_code == 201

        # Upload PDF, DOCX, PPTX + duplicate filename
        pdf_res = client_owner.post(
            f"/api/v1/courses/{course_id}/documents",
            headers={"X-CSRF-Token": csrf_owner},
            files={"file": ("lecture.pdf", _make_text_pdf("Consensus notes page 1"), PDF_MIME)},
        )
        assert pdf_res.status_code == 201
        pdf_doc_id = pdf_res.json()["id"]

        dup_pdf_res = client_owner.post(
            f"/api/v1/courses/{course_id}/documents",
            headers={"X-CSRF-Token": csrf_owner},
            files={"file": ("lecture.pdf", _make_text_pdf("Second copy"), PDF_MIME)},
        )
        assert dup_pdf_res.status_code == 201
        dup_doc_id = dup_pdf_res.json()["id"]
        assert dup_doc_id != pdf_doc_id

        docx_res = client_owner.post(
            f"/api/v1/courses/{course_id}/documents",
            headers={"X-CSRF-Token": csrf_owner},
            files={"file": ("notes.docx", _make_docx(), DOCX_MIME)},
        )
        assert docx_res.status_code == 201

        pptx_res = client_owner.post(
            f"/api/v1/courses/{course_id}/documents",
            headers={"X-CSRF-Token": csrf_owner},
            files={"file": ("slides.pptx", _make_pptx(), PPTX_MIME)},
        )
        assert pptx_res.status_code == 201

        # Check all 4 objects were uploaded under unique keys
        assert len(memory_storage.objects) == 4

        # Verify background tasks populated PostgreSQL chunks cleanly without embeddings
        detail_res = client_owner.get(f"/api/v1/documents/{pdf_doc_id}")
        assert detail_res.status_code == 200
        detail = detail_res.json()
        assert detail["processing_status"] == "COMPLETED"
        assert detail["page_count"] == 1
        assert detail["chunk_count"] >= 1
        assert "Consensus notes page 1" in detail["chunk_preview"][0]["text_content"]

        # Verify DB columns directly (embedding must remain None / untouched)
        with SessionLocal() as db:
            chunks = db.scalars(
                select(DocumentChunk).where(
                    DocumentChunk.document_id == uuid.UUID(pdf_doc_id)
                )
            ).all()
            assert len(chunks) >= 1
            assert chunks[0].embedding is None
            assert chunks[0].page_number == 1

        # Upload scanned PDF -> fails cleanly with explicit OCR error recorded
        scanned_res = client_owner.post(
            f"/api/v1/courses/{course_id}/documents",
            headers={"X-CSRF-Token": csrf_owner},
            files={"file": ("scanned.pdf", _make_blank_pdf(), PDF_MIME)},
        )
        assert scanned_res.status_code == 201
        scanned_id = scanned_res.json()["id"]

        status_res = client_owner.get(f"/api/v1/documents/{scanned_id}/status")
        assert status_res.status_code == 200
        status_data = status_res.json()
        assert status_data["processing_status"] == "FAILED"
        assert "OCR" in status_data["latest_job"]["error_details"]

        # Retry creates a second ProcessingJob
        retry_res = client_owner.post(
            f"/api/v1/documents/{scanned_id}/process",
            headers={"X-CSRF-Token": csrf_owner},
        )
        assert retry_res.status_code == 202
        after_retry = client_owner.get(f"/api/v1/documents/{scanned_id}/status").json()
        assert len(after_retry["jobs"]) == 2

        # Pagination check
        list_res = client_owner.get(
            f"/api/v1/courses/{course_id}/documents?limit=2&offset=0"
        )
        assert list_res.status_code == 200
        assert list_res.json()["total"] == 5
        assert len(list_res.json()["items"]) == 2

        # Permission checks: Enrolled Peer can read/list, cannot upload/reprocess/delete
        assert (
            client_peer.get(f"/api/v1/courses/{course_id}/documents").status_code == 200
        )
        assert client_peer.get(f"/api/v1/documents/{pdf_doc_id}").status_code == 200
        assert (
            client_peer.post(
                f"/api/v1/courses/{course_id}/documents",
                headers={"X-CSRF-Token": csrf_peer},
                files={"file": ("hack.pdf", _make_text_pdf("x"), PDF_MIME)},
            ).status_code
            == 403
        )
        assert (
            client_peer.delete(
                f"/api/v1/documents/{pdf_doc_id}",
                headers={"X-CSRF-Token": csrf_peer},
            ).status_code
            == 403
        )

        # Outsider gets 403 on everything
        assert (
            client_outsider.get(f"/api/v1/courses/{course_id}/documents").status_code
            == 403
        )
        assert client_outsider.get(f"/api/v1/documents/{pdf_doc_id}").status_code == 403

        # Owner deletes PDF document -> storage & DB cascaded cleanly
        del_res = client_owner.delete(
            f"/api/v1/documents/{pdf_doc_id}",
            headers={"X-CSRF-Token": csrf_owner},
        )
        assert del_res.status_code == 204
        assert len(memory_storage.objects) == 4
        assert client_owner.get(f"/api/v1/documents/{pdf_doc_id}").status_code == 404

        with SessionLocal() as db:
            assert db.get(Document, uuid.UUID(pdf_doc_id)) is None
            assert (
                db.scalar(
                    select(ProcessingJob).where(
                        ProcessingJob.document_id == uuid.UUID(pdf_doc_id)
                    )
                )
                is None
            )
    finally:
        app.dependency_overrides.clear()
        with SessionLocal() as cleanup_db:
            for email in (owner_email, peer_email, outsider_email):
                user = cleanup_db.scalar(select(User).where(User.email == email))
                if user is not None:
                    cleanup_db.delete(user)
            cleanup_db.commit()
