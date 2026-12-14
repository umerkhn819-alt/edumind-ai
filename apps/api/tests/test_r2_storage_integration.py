import io
import uuid

import pytest
from fastapi.testclient import TestClient
from pypdf import PdfWriter
from sqlalchemy import select

from app.db.session import SessionLocal
from app.main import app
from app.models.document import Document, DocumentChunk, ProcessingJob
from app.models.user import User
from app.services.ai_providers import GeminiEmbeddingProvider, get_embedding_provider
from app.services.file_validation import PDF_MIME
from app.services.storage_service import (
    StorageObjectNotFoundError,
    generate_storage_key,
    get_storage_provider,
)


def _build_pdf(pages: list[str]) -> bytes:
    objects: list[bytes] = []
    page_ids = [4 + i * 2 for i in range(len(pages))]
    kids = " ".join(f"{pid} 0 R" for pid in page_ids)
    objects.append(b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n")
    objects.append(
        f"2 0 obj\n<< /Type /Pages /Kids [{kids}] /Count {len(pages)} >>\nendobj\n".encode(
            "ascii"
        )
    )
    objects.append(
        b"3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n"
    )
    for idx, text in enumerate(pages):
        page_obj = 4 + idx * 2
        content_obj = page_obj + 1
        escaped = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
        stream = f"BT\n/F1 12 Tf\n72 720 Td\n({escaped}) Tj\nET\n".encode("latin-1")
        objects.append(
            (
                f"{page_obj} 0 obj\n"
                f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
                f"/Resources << /Font << /F1 3 0 R >> >> /Contents {content_obj} 0 R >>\n"
                f"endobj\n"
            ).encode("ascii")
        )
        objects.append(
            f"{content_obj} 0 obj\n<< /Length {len(stream)} >>\nstream\n".encode(
                "ascii"
            )
            + stream
            + b"endstream\nendobj\n"
        )

    buf = io.BytesIO()
    buf.write(b"%PDF-1.4\n")
    offsets = [0]
    for obj in objects:
        offsets.append(buf.tell())
        buf.write(obj)
    xref = buf.tell()
    buf.write(f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode("ascii"))
    for off in offsets[1:]:
        buf.write(f"{off:010d} 00000 n \n".encode("ascii"))
    buf.write(
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode(
            "ascii"
        )
    )
    return buf.getvalue()


def _build_scanned_pdf() -> bytes:
    writer = PdfWriter()
    writer.add_blank_page(width=612, height=792)
    buf = io.BytesIO()
    writer.write(buf)
    return buf.getvalue()


@pytest.mark.integration
def test_r2_live_upload_download_and_delete() -> None:
    """Verify real Cloudflare R2 put/get/delete roundtrip without any mock storage."""
    storage = get_storage_provider()
    assert storage.is_configured(), (
        "Cloudflare R2 credentials must be configured in apps/api/.env for this test."
    )
    disabled_embedder = GeminiEmbeddingProvider(
        api_key=None, model="gemini-embedding-001", dimensions=768
    )
    app.dependency_overrides[get_embedding_provider] = lambda: disabled_embedder

    test_key = generate_storage_key(
        course_id=uuid.uuid4(),
        document_id=uuid.uuid4(),
        filename="r2_roundtrip_probe.pdf",
    )
    payload = _build_pdf(["Cloudflare R2 integration probe"])

    try:
        storage.upload_bytes(test_key, payload, PDF_MIME)
        downloaded = storage.download_bytes(test_key)
        assert downloaded == payload

        storage.delete_object(test_key)
        with pytest.raises(StorageObjectNotFoundError):
            storage.download_bytes(test_key)
    finally:
        try:
            storage.delete_object(test_key)
        except StorageObjectNotFoundError:
            pass


@pytest.mark.integration
def test_r2_and_neon_end_to_end_document_lifecycle() -> None:
    """
    Verify real FastAPI + Neon PostgreSQL + Cloudflare R2 end-to-end document lifecycle:
    - Upload text PDF -> stored in R2, extracted & chunked in Neon
    - Upload scanned PDF -> stored in R2, marked FAILED with explicit OCR error
    - Delete documents -> deleted from both Cloudflare R2 and Neon PostgreSQL
    """
    storage = get_storage_provider()
    assert storage.is_configured(), (
        "Cloudflare R2 credentials must be configured in apps/api/.env for this test."
    )
    disabled_embedder = GeminiEmbeddingProvider(
        api_key=None, model="gemini-embedding-001", dimensions=768
    )
    app.dependency_overrides[get_embedding_provider] = lambda: disabled_embedder

    suffix = uuid.uuid4().hex[:8]
    email = f"r2_e2e_{suffix}@university.edu"
    password = "StrongR2Password!2026"
    client = TestClient(app)

    uploaded_keys: list[str] = []
    try:
        reg_res = client.post(
            "/api/v1/auth/register",
            json={"email": email, "full_name": "R2 Tester", "password": password},
        )
        assert reg_res.status_code == 201
        csrf = reg_res.json()["csrf_token"]

        course_res = client.post(
            "/api/v1/courses",
            headers={"X-CSRF-Token": csrf},
            json={"title": "Cloud Systems", "code": "CS 499"},
        )
        assert course_res.status_code == 201
        course_id = course_res.json()["id"]

        pdf_bytes = _build_pdf(
            [
                "Page one explains object storage consistency.",
                "Page two covers vector chunk indexing.",
            ]
        )
        upload_res = client.post(
            f"/api/v1/courses/{course_id}/documents",
            headers={"X-CSRF-Token": csrf},
            files={"file": ("cloud_notes.pdf", pdf_bytes, PDF_MIME)},
        )
        assert upload_res.status_code == 201
        doc_id = uuid.UUID(upload_res.json()["id"])

        with SessionLocal() as db:
            doc = db.get(Document, doc_id)
            assert doc is not None
            storage_key = doc.storage_key
            uploaded_keys.append(storage_key)
            assert doc.processing_status == "COMPLETED"
            assert doc.page_count == 2

            chunks = db.scalars(
                select(DocumentChunk)
                .where(DocumentChunk.document_id == doc_id)
                .order_by(DocumentChunk.chunk_index)
            ).all()
            assert len(chunks) == 2
            assert chunks[0].page_number == 1
            assert "object storage consistency" in chunks[0].text_content
            assert chunks[1].page_number == 2
            assert chunks[0].embedding is None

            job = db.scalar(
                select(ProcessingJob).where(ProcessingJob.document_id == doc_id)
            )
            assert job is not None
            assert job.status == "COMPLETED"

        # Verify actual R2 object matches uploaded bytes
        assert storage.download_bytes(storage_key) == pdf_bytes

        # Upload scanned PDF -> fails cleanly while staying consistent in DB & R2
        scanned_res = client.post(
            f"/api/v1/courses/{course_id}/documents",
            headers={"X-CSRF-Token": csrf},
            files={"file": ("scan.pdf", _build_scanned_pdf(), PDF_MIME)},
        )
        assert scanned_res.status_code == 201
        scanned_id = uuid.UUID(scanned_res.json()["id"])

        with SessionLocal() as db:
            scanned_doc = db.get(Document, scanned_id)
            assert scanned_doc is not None
            scanned_key = scanned_doc.storage_key
            uploaded_keys.append(scanned_key)
            assert scanned_doc.processing_status == "FAILED"

        status_res = client.get(f"/api/v1/documents/{scanned_id}/status")
        assert status_res.status_code == 200
        assert status_res.json()["processing_status"] == "FAILED"
        assert "OCR" in status_res.json()["latest_job"]["error_details"]

        # Delete both documents -> removed from R2 and Neon DB
        for target_id, target_key in (
            (doc_id, storage_key),
            (scanned_id, scanned_key),
        ):
            del_res = client.delete(
                f"/api/v1/documents/{target_id}",
                headers={"X-CSRF-Token": csrf},
            )
            assert del_res.status_code == 204
            with pytest.raises(StorageObjectNotFoundError):
                storage.download_bytes(target_key)
            with SessionLocal() as db:
                assert db.get(Document, target_id) is None
    finally:
        app.dependency_overrides.clear()
        for key in uploaded_keys:
            try:
                storage.delete_object(key)
            except StorageObjectNotFoundError:
                pass
        with SessionLocal() as cleanup_db:
            user = cleanup_db.scalar(select(User).where(User.email == email))
            if user is not None:
                cleanup_db.delete(user)
            cleanup_db.commit()
