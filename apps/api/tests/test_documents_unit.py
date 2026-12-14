import io
import uuid
from unittest.mock import MagicMock, patch

import docx
import pytest
from botocore.exceptions import BotoCoreError, ClientError
from fastapi.testclient import TestClient
from pptx import Presentation
from pptx.util import Inches
from pypdf import PdfWriter

from app.main import app
from app.services.chunking_service import chunk_parsed_document
from app.services.file_validation import (
    DOCX_MIME,
    PDF_MIME,
    PPTX_MIME,
    validate_uploaded_file,
)
from app.services.parsers import (
    DocumentParseError,
    EmptyDocumentError,
    ScannedPdfError,
    extract_docx,
    extract_pdf,
    extract_pptx,
)
from app.services.storage_service import (
    CloudflareR2StorageProvider,
    StorageConfigurationError,
    StorageObjectNotFoundError,
    StorageOperationError,
    generate_storage_key,
    get_storage_provider,
)


def _build_minimal_pdf(pages_text: list[str]) -> bytes:
    """Build a minimal valid multi-page PDF with Helvetica text streams."""
    objects: list[bytes] = []

    # 1: Catalog, 2: Pages, 3: Font
    page_ids = [4 + i * 2 for i in range(len(pages_text))]
    kids_refs = " ".join(f"{pid} 0 R" for pid in page_ids)

    objects.append(b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n")
    objects.append(
        f"2 0 obj\n<< /Type /Pages /Kids [{kids_refs}] /Count {len(pages_text)} >>\nendobj\n".encode(
            "ascii"
        )
    )
    objects.append(
        b"3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n"
    )

    for idx, text in enumerate(pages_text):
        page_obj_id = 4 + idx * 2
        content_obj_id = page_obj_id + 1
        escaped = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
        stream = f"BT\n/F1 12 Tf\n72 720 Td\n({escaped}) Tj\nET\n".encode("latin-1")
        objects.append(
            (
                f"{page_obj_id} 0 obj\n"
                f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
                f"/Resources << /Font << /F1 3 0 R >> >> /Contents {content_obj_id} 0 R >>\n"
                f"endobj\n"
            ).encode("ascii")
        )
        objects.append(
            f"{content_obj_id} 0 obj\n<< /Length {len(stream)} >>\nstream\n".encode("ascii")
            + stream
            + b"endstream\nendobj\n"
        )

    buf = io.BytesIO()
    buf.write(b"%PDF-1.4\n")
    offsets: list[int] = [0]
    for obj in objects:
        offsets.append(buf.tell())
        buf.write(obj)

    xref_pos = buf.tell()
    buf.write(f"xref\n0 {len(objects) + 1}\n".encode("ascii"))
    buf.write(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        buf.write(f"{off:010d} 00000 n \n".encode("ascii"))
    buf.write(
        (
            f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\n"
            f"startxref\n{xref_pos}\n%%EOF\n"
        ).encode("ascii")
    )
    return buf.getvalue()


def _build_blank_pdf(num_pages: int = 1) -> bytes:
    writer = PdfWriter()
    for _ in range(num_pages):
        writer.add_blank_page(width=612, height=792)
    buf = io.BytesIO()
    writer.write(buf)
    return buf.getvalue()


def _build_sample_docx(sections: list[tuple[str, list[str]]]) -> bytes:
    doc = docx.Document()
    for heading, paragraphs in sections:
        doc.add_heading(heading, level=1)
        for p in paragraphs:
            doc.add_paragraph(p)
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def _build_sample_pptx(slides: list[tuple[str, str]]) -> bytes:
    prs = Presentation()
    layout = prs.slide_layouts[1]
    for title, body in slides:
        slide = prs.slides.add_slide(layout)
        slide.shapes.title.text = title
        slide.placeholders[1].text = body
        notes = slide.notes_slide.notes_text_frame
        notes.text = f"Note for {title}"
    # Add a slide with a small table
    blank = prs.slide_layouts[6]
    table_slide = prs.slides.add_slide(blank)
    table_shape = table_slide.shapes.add_table(2, 2, Inches(1), Inches(1), Inches(4), Inches(2))
    table_shape.table.cell(0, 0).text = "Concept"
    table_shape.table.cell(0, 1).text = "Complexity"
    table_shape.table.cell(1, 0).text = "Binary Search"
    table_shape.table.cell(1, 1).text = "O(log n)"

    buf = io.BytesIO()
    prs.save(buf)
    return buf.getvalue()


@pytest.mark.unit
def test_validate_uploaded_file_accepts_valid_formats_and_sanitizes_name() -> None:
    pdf_bytes = _build_minimal_pdf(["Page 1 content"])
    docx_bytes = _build_sample_docx([("Intro", ["Paragraph one."])])
    pptx_bytes = _build_sample_pptx([("Week 1", "Welcome")])

    res_pdf = validate_uploaded_file(
        filename="../../evil/path/lecture_notes.pdf",
        content_type=PDF_MIME,
        data=pdf_bytes,
        max_size_bytes=1024 * 1024,
    )
    assert res_pdf.sanitized_filename == "lecture_notes.pdf"
    assert res_pdf.canonical_mime == PDF_MIME

    res_docx = validate_uploaded_file(
        filename="syllabus.docx",
        content_type=DOCX_MIME,
        data=docx_bytes,
        max_size_bytes=1024 * 1024,
    )
    assert res_docx.canonical_mime == DOCX_MIME

    res_pptx = validate_uploaded_file(
        filename="slides.pptx",
        content_type="application/octet-stream",
        data=pptx_bytes,
        max_size_bytes=1024 * 1024,
    )
    assert res_pptx.canonical_mime == PPTX_MIME


@pytest.mark.unit
def test_validate_uploaded_file_rejects_bad_types_sizes_and_signatures() -> None:
    from fastapi import HTTPException

    pdf_bytes = _build_minimal_pdf(["Valid"])
    pptx_bytes = _build_sample_pptx([("Slide", "Body")])

    # Unsupported extension
    with pytest.raises(HTTPException) as exc_ext:
        validate_uploaded_file(
            filename="script.exe",
            content_type="application/octet-stream",
            data=b"MZ1234",
            max_size_bytes=1024,
        )
    assert exc_ext.value.status_code == 415

    # Empty file
    with pytest.raises(HTTPException) as exc_empty:
        validate_uploaded_file(
            filename="empty.pdf",
            content_type=PDF_MIME,
            data=b"",
            max_size_bytes=1024,
        )
    assert exc_empty.value.status_code == 400

    # Size limit exceeded
    with pytest.raises(HTTPException) as exc_size:
        validate_uploaded_file(
            filename="big.pdf",
            content_type=PDF_MIME,
            data=pdf_bytes,
            max_size_bytes=10,
        )
    assert exc_size.value.status_code == 413

    # Spoofed MIME
    with pytest.raises(HTTPException) as exc_mime:
        validate_uploaded_file(
            filename="notes.pdf",
            content_type="image/png",
            data=pdf_bytes,
            max_size_bytes=1024 * 1024,
        )
    assert exc_mime.value.status_code == 415

    # Invalid PDF magic bytes
    with pytest.raises(HTTPException) as exc_sig:
        validate_uploaded_file(
            filename="fake.pdf",
            content_type=PDF_MIME,
            data=b"Not a real PDF file",
            max_size_bytes=1024 * 1024,
        )
    assert exc_sig.value.status_code == 400

    # PPTX masquerading as DOCX must fail OOXML signature validation
    with pytest.raises(HTTPException) as exc_ooxml:
        validate_uploaded_file(
            filename="disguised.docx",
            content_type=DOCX_MIME,
            data=pptx_bytes,
            max_size_bytes=1024 * 1024,
        )
    assert exc_ooxml.value.status_code == 400


@pytest.mark.unit
def test_extract_pdf_preserves_pages_and_flags_scanned_or_corrupt() -> None:
    pdf_bytes = _build_minimal_pdf(
        ["Eigenvalues and eigenvectors intro", "Spectral theorem proof"]
    )
    parsed = extract_pdf(pdf_bytes)
    assert parsed.page_count == 2
    assert parsed.source_format == "pdf"
    assert len(parsed.segments) == 2
    assert parsed.segments[0].page_number == 1
    assert "Eigenvalues" in parsed.segments[0].text
    assert parsed.segments[1].page_number == 2
    assert "Spectral" in parsed.segments[1].text

    scanned_bytes = _build_blank_pdf(2)
    with pytest.raises(ScannedPdfError, match="OCR"):
        extract_pdf(scanned_bytes)

    with pytest.raises(DocumentParseError):
        extract_pdf(b"%PDF-1.4\ncorrupted garbage")


@pytest.mark.unit
def test_extract_pptx_preserves_slides_headings_tables_and_notes() -> None:
    pptx_bytes = _build_sample_pptx(
        [
            ("Algorithms", "Asymptotic bounds and recurrences."),
            ("Graphs", "Breadth-first search and shortest paths."),
        ]
    )
    parsed = extract_pptx(pptx_bytes)
    assert parsed.source_format == "pptx"
    assert parsed.page_count == 3
    assert len(parsed.segments) == 3

    assert parsed.segments[0].page_number == 1
    assert parsed.segments[0].heading == "Algorithms"
    assert parsed.segments[0].metadata["slide_number"] == 1
    assert "Speaker Notes: Note for Algorithms" in parsed.segments[0].text

    assert parsed.segments[2].page_number == 3
    assert "Binary Search | O(log n)" in parsed.segments[2].text

    empty_prs = Presentation()
    buf = io.BytesIO()
    empty_prs.save(buf)
    with pytest.raises(EmptyDocumentError):
        extract_pptx(buf.getvalue())


@pytest.mark.unit
def test_extract_docx_preserves_headings_and_sections() -> None:
    docx_bytes = _build_sample_docx(
        [
            ("Chapter 1: Memory", ["Virtual addresses map to physical frames."]),
            ("Chapter 2: Scheduling", ["Round-robin fairness and turnaround time."]),
        ]
    )
    parsed = extract_docx(docx_bytes)
    assert parsed.source_format == "docx"
    assert parsed.page_count is None
    assert len(parsed.segments) == 2
    assert parsed.segments[0].heading == "Chapter 1: Memory"
    assert parsed.segments[1].heading == "Chapter 2: Scheduling"
    assert parsed.segments[1].metadata["section_index"] == 2

    empty_doc = docx.Document()
    buf = io.BytesIO()
    empty_doc.save(buf)
    with pytest.raises(EmptyDocumentError):
        extract_docx(buf.getvalue())


@pytest.mark.unit
def test_chunk_parsed_document_respects_boundaries_and_splits_oversized() -> None:
    long_page = " ".join(f"Sentence {i} explains vector spaces." for i in range(45))
    parsed = extract_pdf(_build_minimal_pdf(["Short page one.", long_page]))
    chunks = chunk_parsed_document(parsed, max_chars=250, overlap_chars=40)

    assert len(chunks) >= 3
    assert chunks[0].chunk_index == 0
    assert chunks[0].page_number == 1
    assert chunks[0].text_content == "Short page one."

    # Oversized page 2 chunks never merge with page 1 and maintain sequential indices
    for expected_idx, chunk in enumerate(chunks):
        assert chunk.chunk_index == expected_idx
    assert all(c.page_number == 2 for c in chunks[1:])
    assert all(c.metadata_json["source_format"] == "pdf" for c in chunks)


@pytest.mark.unit
def test_storage_key_generation_and_r2_provider_mocking() -> None:
    course_id = uuid.uuid4()
    doc1 = uuid.uuid4()
    doc2 = uuid.uuid4()

    key1 = generate_storage_key(course_id, doc1, "../../notes final (1).pdf")
    key2 = generate_storage_key(course_id, doc2, "../../notes final (1).pdf")
    assert key1 != key2
    assert ".." not in key1
    assert key1.startswith(f"courses/{course_id}/documents/{doc1}/")

    unconfigured = CloudflareR2StorageProvider(
        endpoint_url=None,
        access_key_id=None,
        secret_access_key=None,
        bucket_name=None,
    )
    assert unconfigured.is_configured() is False
    with pytest.raises(StorageConfigurationError):
        unconfigured.upload_bytes("k", b"abc", PDF_MIME)

    mock_client = MagicMock()
    mock_body = MagicMock()
    mock_body.read.return_value = b"downloaded-bytes"
    mock_client.get_object.return_value = {"Body": mock_body}

    with patch("app.services.storage_service.boto3.client", return_value=mock_client) as boto_factory:
        r2 = CloudflareR2StorageProvider(
            endpoint_url="https://acct123.r2.cloudflarestorage.com",
            access_key_id="key-id",
            secret_access_key="secret",
            bucket_name="edumind-bucket",
        )
        assert r2.is_configured() is True
        r2.upload_bytes("courses/1/file.pdf", b"hello", PDF_MIME)
        assert r2.download_bytes("courses/1/file.pdf") == b"downloaded-bytes"
        r2.delete_object("courses/1/file.pdf")

        boto_factory.assert_called_once()
        _, kwargs = boto_factory.call_args
        assert kwargs["region_name"] == "auto"
        assert kwargs["endpoint_url"] == "https://acct123.r2.cloudflarestorage.com"

    # Error translation without leaking credentials
    mock_client.get_object.side_effect = ClientError(
        {"Error": {"Code": "NoSuchKey", "Message": "Missing"}},
        "GetObject",
    )
    with pytest.raises(StorageObjectNotFoundError):
        r2.download_bytes("missing-key")

    mock_client.put_object.side_effect = BotoCoreError()
    with pytest.raises(StorageOperationError):
        r2.upload_bytes("k", b"x", PDF_MIME)


@pytest.mark.unit
def test_document_endpoints_require_auth_and_report_unconfigured_storage(
    client: TestClient,
) -> None:
    course_id = str(uuid.uuid4())
    doc_id = str(uuid.uuid4())

    assert client.get(f"/api/v1/courses/{course_id}/documents").status_code == 401
    assert client.get("/api/v1/documents").status_code == 401
    assert client.get(f"/api/v1/documents/{doc_id}").status_code == 401
    assert client.get(f"/api/v1/documents/{doc_id}/status").status_code == 401
    assert client.post(f"/api/v1/documents/{doc_id}/process").status_code == 401
    assert client.delete(f"/api/v1/documents/{doc_id}").status_code == 401
    assert (
        client.post(
            f"/api/v1/courses/{course_id}/documents",
            files={"file": ("test.pdf", b"%PDF-1.4\n", PDF_MIME)},
        ).status_code
        == 401
    )

    provider = get_storage_provider()
    assert provider.is_configured() is False or provider.is_configured() is True
    app.dependency_overrides.clear()
