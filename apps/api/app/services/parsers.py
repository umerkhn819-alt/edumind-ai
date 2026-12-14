import io
from dataclasses import dataclass, field
from typing import Any

import docx
from docx.document import Document as DocxDocument
from docx.oxml.table import CT_Tbl
from docx.oxml.text.paragraph import CT_P
from docx.table import Table
from docx.text.paragraph import Paragraph
from pptx import Presentation
from pptx.exc import PackageNotFoundError
from pypdf import PdfReader
from pypdf.errors import PdfReadError

from app.services.file_validation import DOCX_MIME, PDF_MIME, PPTX_MIME


class DocumentParseError(Exception):
    """Raised when a document cannot be parsed cleanly."""


class ScannedPdfError(DocumentParseError):
    """Raised when a PDF contains pages but no extractable text (OCR not enabled)."""


class EmptyDocumentError(DocumentParseError):
    """Raised when a document contains no extractable textual content."""


@dataclass(frozen=True)
class ExtractedSegment:
    """Structure-preserving extracted block prior to chunking."""

    text: str
    page_number: int | None = None
    heading: str | None = None
    metadata: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class ParsedDocument:
    """Normalized output of any format-specific document parser."""

    segments: list[ExtractedSegment]
    page_count: int | None
    source_format: str


def _clean_text(text: str) -> str:
    lines = [line.strip() for line in text.replace("\r\n", "\n").splitlines()]
    non_empty = [line for line in lines if line]
    return "\n".join(non_empty).strip()


def extract_pdf(data: bytes) -> ParsedDocument:
    """Extract page-by-page text from a PDF while detecting scanned/empty documents."""
    try:
        reader = PdfReader(io.BytesIO(data))
    except (PdfReadError, ValueError, OSError, KeyError) as exc:
        raise DocumentParseError("Malformed or unreadable PDF document.") from exc

    if reader.is_encrypted:
        try:
            decrypt_result = reader.decrypt("")
            if decrypt_result == 0:
                raise DocumentParseError(
                    "Password-protected PDFs cannot be processed."
                )
        except DocumentParseError:
            raise
        except Exception as exc:
            raise DocumentParseError(
                "Password-protected or encrypted PDF cannot be processed."
            ) from exc

    total_pages = len(reader.pages)
    if total_pages == 0:
        raise EmptyDocumentError("The PDF document contains zero pages.")

    segments: list[ExtractedSegment] = []
    for page_idx, page in enumerate(reader.pages, start=1):
        try:
            raw_text = page.extract_text() or ""
        except Exception as exc:
            raise DocumentParseError(
                f"Failed to extract text from PDF page {page_idx}."
            ) from exc

        cleaned = _clean_text(raw_text)
        if cleaned:
            segments.append(
                ExtractedSegment(
                    text=cleaned,
                    page_number=page_idx,
                    heading=f"Page {page_idx}",
                    metadata={"source_format": "pdf", "page_number": page_idx},
                )
            )

    if not segments:
        raise ScannedPdfError(
            "No extractable text found in PDF. This file appears to be scanned "
            "or image-only, and OCR processing is not currently enabled."
        )

    return ParsedDocument(
        segments=segments,
        page_count=total_pages,
        source_format="pdf",
    )


def _extract_pptx_table_text(table) -> str:
    rows: list[str] = []
    for row in table.rows:
        cells = [_clean_text(cell.text) for cell in row.cells]
        row_text = " | ".join(c for c in cells if c)
        if row_text:
            rows.append(row_text)
    return "\n".join(rows)


def extract_pptx(data: bytes) -> ParsedDocument:
    """Extract slide-by-slide text, slide titles, tables, and notes from a PPTX file."""
    try:
        presentation = Presentation(io.BytesIO(data))
    except (PackageNotFoundError, KeyError, ValueError, OSError) as exc:
        raise DocumentParseError(
            "Malformed or unreadable PowerPoint (.pptx) presentation."
        ) from exc

    slides = list(presentation.slides)
    if not slides:
        raise EmptyDocumentError("The PowerPoint presentation contains no slides.")

    segments: list[ExtractedSegment] = []
    for slide_idx, slide in enumerate(slides, start=1):
        title_text: str | None = None
        if slide.shapes.title is not None and slide.shapes.title.has_text_frame:
            candidate = _clean_text(slide.shapes.title.text_frame.text)
            if candidate:
                title_text = candidate

        body_parts: list[str] = []
        if title_text:
            body_parts.append(title_text)

        for shape in slide.shapes:
            if shape == slide.shapes.title:
                continue
            if shape.has_text_frame:
                shape_text = _clean_text(shape.text_frame.text)
                if shape_text:
                    body_parts.append(shape_text)
            elif shape.has_table:
                table_text = _extract_pptx_table_text(shape.table)
                if table_text:
                    body_parts.append(table_text)

        if slide.has_notes_slide and slide.notes_slide.notes_text_frame is not None:
            notes_text = _clean_text(slide.notes_slide.notes_text_frame.text)
            if notes_text:
                body_parts.append(f"Speaker Notes: {notes_text}")

        combined = "\n".join(body_parts).strip()
        if combined:
            segments.append(
                ExtractedSegment(
                    text=combined,
                    page_number=slide_idx,
                    heading=title_text or f"Slide {slide_idx}",
                    metadata={
                        "source_format": "pptx",
                        "slide_number": slide_idx,
                    },
                )
            )

    if not segments:
        raise EmptyDocumentError(
            "No extractable text found in the PowerPoint presentation."
        )

    return ParsedDocument(
        segments=segments,
        page_count=len(slides),
        source_format="pptx",
    )


def _iter_docx_blocks(doc: DocxDocument):
    body = doc.element.body
    for child in body.iterchildren():
        if isinstance(child, CT_P):
            yield Paragraph(child, doc)
        elif isinstance(child, CT_Tbl):
            yield Table(child, doc)


def _is_heading_paragraph(paragraph: Paragraph) -> bool:
    style_name = (paragraph.style.name if paragraph.style else "") or ""
    lowered = style_name.lower()
    return lowered.startswith("heading") or lowered in {"title", "subtitle"}


def extract_docx(data: bytes) -> ParsedDocument:
    """Extract paragraphs, headings, and tables from a DOCX file preserving hierarchy."""
    try:
        document = docx.Document(io.BytesIO(data))
    except (PackageNotFoundError, KeyError, ValueError, OSError) as exc:
        raise DocumentParseError("Malformed or unreadable Word (.docx) document.") from exc

    segments: list[ExtractedSegment] = []
    current_heading: str | None = None
    current_lines: list[str] = []
    section_idx = 0

    def flush_section() -> None:
        nonlocal section_idx
        combined = "\n".join(current_lines).strip()
        if combined:
            section_idx += 1
            segments.append(
                ExtractedSegment(
                    text=combined,
                    page_number=None,
                    heading=current_heading,
                    metadata={
                        "source_format": "docx",
                        "section_index": section_idx,
                    },
                )
            )
        current_lines.clear()

    for block in _iter_docx_blocks(document):
        if isinstance(block, Paragraph):
            text = _clean_text(block.text)
            if not text:
                continue
            if _is_heading_paragraph(block):
                flush_section()
                current_heading = text
                current_lines.append(text)
            else:
                current_lines.append(text)
        elif isinstance(block, Table):
            table_rows: list[str] = []
            for row in block.rows:
                cells = [_clean_text(cell.text) for cell in row.cells]
                row_text = " | ".join(c for c in cells if c)
                if row_text:
                    table_rows.append(row_text)
            if table_rows:
                current_lines.append("\n".join(table_rows))

    flush_section()

    if not segments:
        raise EmptyDocumentError("The Word document contains no extractable text.")

    return ParsedDocument(
        segments=segments,
        page_count=None,
        source_format="docx",
    )


def parse_document_bytes(data: bytes, mime_type: str) -> ParsedDocument:
    """Dispatch document extraction to the appropriate format-specific parser."""
    normalized = mime_type.strip().lower()
    if normalized == PDF_MIME:
        return extract_pdf(data)
    if normalized == PPTX_MIME:
        return extract_pptx(data)
    if normalized == DOCX_MIME:
        return extract_docx(data)
    raise DocumentParseError(f"Unsupported document MIME type: {mime_type}")
