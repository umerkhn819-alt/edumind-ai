import io
import zipfile
from dataclasses import dataclass
from pathlib import PurePosixPath

from fastapi import HTTPException, status

PDF_MIME = "application/pdf"
DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
PPTX_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation"

_GENERIC_FALLBACK_MIMES = frozenset(
    {"", "application/octet-stream", "application/zip", "application/x-zip-compressed"}
)

_FORMAT_SPECS: dict[str, dict[str, object]] = {
    ".pdf": {
        "canonical_mime": PDF_MIME,
        "allowed_mimes": frozenset({PDF_MIME, "application/x-pdf", "application/octet-stream", ""}),
    },
    ".docx": {
        "canonical_mime": DOCX_MIME,
        "allowed_mimes": frozenset({DOCX_MIME} | _GENERIC_FALLBACK_MIMES),
    },
    ".pptx": {
        "canonical_mime": PPTX_MIME,
        "allowed_mimes": frozenset({PPTX_MIME} | _GENERIC_FALLBACK_MIMES),
    },
}


@dataclass(frozen=True)
class ValidatedUpload:
    """Validated file metadata derived from extension, MIME, and magic bytes."""

    sanitized_filename: str
    extension: str
    canonical_mime: str
    file_size_bytes: int


def sanitize_display_filename(raw_filename: str | None) -> str:
    """Strip directory components and control characters from an uploaded filename."""
    if not raw_filename:
        return ""
    base = PurePosixPath(raw_filename.replace("\\", "/")).name
    cleaned = "".join(ch for ch in base if ord(ch) >= 32 and ch not in '<>:"/\\|?*').strip()
    return cleaned[:255]


def _verify_pdf_signature(data: bytes) -> bool:
    return b"%PDF-" in data[:1024]


def _verify_ooxml_signature(data: bytes, required_member: str) -> bool:
    if not data.startswith((b"PK\x03\x04", b"PK\x05\x06", b"PK\x07\x08")):
        return False
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            names = set(archive.namelist())
            return required_member in names
    except (zipfile.BadZipFile, OSError, ValueError):
        return False


def validate_uploaded_file(
    *,
    filename: str | None,
    content_type: str | None,
    data: bytes,
    max_size_bytes: int,
) -> ValidatedUpload:
    """
    Validate file presence, size, extension, reported MIME type, and binary signature.

    Raises HTTPException with explicit client-safe messages on validation failure.
    """
    sanitized = sanitize_display_filename(filename)
    if not sanitized:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file must have a valid filename.",
        )

    ext = PurePosixPath(sanitized).suffix.lower()
    spec = _FORMAT_SPECS.get(ext)
    if spec is None:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Unsupported file type. Only PDF, PPTX, and DOCX files are supported.",
        )

    file_size = len(data)
    if file_size == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )

    if file_size > max_size_bytes:
        limit_mb = max_size_bytes / (1024 * 1024)
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=f"File exceeds the maximum upload size limit of {limit_mb:.1f} MB.",
        )

    normalized_mime = (content_type or "").split(";")[0].strip().lower()
    allowed_mimes: frozenset[str] = spec["allowed_mimes"]  # type: ignore[assignment]
    if normalized_mime not in allowed_mimes:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail=f"MIME type '{normalized_mime}' is not valid for {ext.upper()} files.",
        )

    if ext == ".pdf" and not _verify_pdf_signature(data):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid PDF file signature. The file does not appear to be a valid PDF.",
        )
    if ext == ".docx" and not _verify_ooxml_signature(data, "word/document.xml"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid DOCX file signature. The file does not appear to be a valid Word document.",
        )
    if ext == ".pptx" and not _verify_ooxml_signature(data, "ppt/presentation.xml"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid PPTX file signature. The file does not appear to be a valid PowerPoint presentation.",
        )

    canonical_mime: str = spec["canonical_mime"]  # type: ignore[assignment]
    return ValidatedUpload(
        sanitized_filename=sanitized,
        extension=ext,
        canonical_mime=canonical_mime,
        file_size_bytes=file_size,
    )
