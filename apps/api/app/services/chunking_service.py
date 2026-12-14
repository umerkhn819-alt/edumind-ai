from dataclasses import dataclass
from typing import Any

from app.services.parsers import ExtractedSegment, ParsedDocument


@dataclass(frozen=True)
class DocumentChunkPayload:
    """Structured chunk ready for persistence in DocumentChunk."""

    chunk_index: int
    text_content: str
    page_number: int | None
    metadata_json: dict[str, Any]


def _split_oversized_text(
    text: str,
    max_chars: int,
    overlap_chars: int,
) -> list[str]:
    """
    Split text larger than max_chars along paragraph, line, sentence, or word
    boundaries while preserving readable overlap between consecutive chunks.
    """
    if len(text) <= max_chars:
        return [text]

    pieces: list[str] = []
    start = 0
    text_len = len(text)
    safe_overlap = min(overlap_chars, max(0, max_chars // 3))

    while start < text_len:
        end = min(start + max_chars, text_len)
        if end < text_len:
            # Prefer clean break points in descending order of structural meaning
            window = text[start:end]
            break_pos = -1
            for sep in ("\n\n", "\n", ". ", "? ", "! ", " "):
                pos = window.rfind(sep)
                if pos >= max_chars // 3:
                    break_pos = start + pos + len(sep)
                    break
            if break_pos > start:
                end = break_pos

        chunk = text[start:end].strip()
        if chunk:
            pieces.append(chunk)

        if end >= text_len:
            break

        next_start = max(start + 1, end - safe_overlap)
        # Advance to the next word boundary when overlapping inside text
        if next_start > start and next_start < text_len and text[next_start - 1] not in {" ", "\n"}:
            space_idx = text.find(" ", next_start, end)
            if space_idx != -1:
                next_start = space_idx + 1
        start = next_start

    return pieces


def _make_chunk_payload(
    chunk_index: int,
    text: str,
    segment: ExtractedSegment,
) -> DocumentChunkPayload:
    metadata: dict[str, Any] = dict(segment.metadata)
    if segment.heading:
        metadata["heading"] = segment.heading
    metadata["char_count"] = len(text)
    return DocumentChunkPayload(
        chunk_index=chunk_index,
        text_content=text,
        page_number=segment.page_number,
        metadata_json=metadata,
    )


def chunk_parsed_document(
    parsed: ParsedDocument,
    *,
    max_chars: int = 1200,
    overlap_chars: int = 150,
) -> list[DocumentChunkPayload]:
    """
    Convert parsed structural segments into meaningful chunks.

    - Never merges content across different PDF pages, PPTX slides, or DOCX headings.
    - Splits oversized segments cleanly along natural paragraph/sentence boundaries.
    """
    if max_chars <= 0:
        raise ValueError("max_chars must be a positive integer.")

    chunks: list[DocumentChunkPayload] = []
    chunk_index = 0

    for segment in parsed.segments:
        cleaned = segment.text.strip()
        if not cleaned:
            continue

        for piece in _split_oversized_text(cleaned, max_chars, overlap_chars):
            chunks.append(_make_chunk_payload(chunk_index, piece, segment))
            chunk_index += 1

    return chunks
