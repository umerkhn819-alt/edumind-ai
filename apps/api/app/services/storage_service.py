import logging
import re
import uuid
from pathlib import PurePosixPath
from typing import Protocol

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

from app.core.config import settings

logger = logging.getLogger(__name__)

_SAFE_KEY_CHARS = re.compile(r"[^A-Za-z0-9._-]+")


class StorageError(Exception):
    """Base exception for object storage errors without leaking credentials."""


class StorageConfigurationError(StorageError):
    """Raised when required cloud object storage credentials are not configured."""


class StorageOperationError(StorageError):
    """Raised when an upload, download, or delete call against cloud storage fails."""


class StorageObjectNotFoundError(StorageError):
    """Raised when the requested object key does not exist in cloud storage."""


class ObjectStorageProvider(Protocol):
    """Provider-independent interface for cloud object storage operations."""

    def is_configured(self) -> bool:
        """Return True if all required credentials and bucket configuration exist."""
        ...

    def upload_bytes(self, key: str, data: bytes, content_type: str) -> None:
        """Persist raw document bytes under the server-generated storage key."""
        ...

    def download_bytes(self, key: str) -> bytes:
        """Retrieve raw document bytes from object storage."""
        ...

    def delete_object(self, key: str) -> None:
        """Delete an object from storage; succeeds or raises StorageObjectNotFoundError."""
        ...


def sanitize_key_filename(filename: str) -> str:
    """Produce a safe basename for object keys with no traversal or special characters."""
    base = PurePosixPath(filename.replace("\\", "/")).name
    cleaned = _SAFE_KEY_CHARS.sub("_", base).strip("._")
    if not cleaned:
        return "document"
    return cleaned[:120]


def generate_storage_key(
    course_id: uuid.UUID,
    document_id: uuid.UUID,
    filename: str,
) -> str:
    """Generate a unique, deterministic-prefix server-side object storage key."""
    safe_name = sanitize_key_filename(filename)
    unique_prefix = uuid.uuid4().hex[:12]
    return f"courses/{course_id}/documents/{document_id}/{unique_prefix}_{safe_name}"


class CloudflareR2StorageProvider:
    """Cloudflare R2 storage adapter built on boto3's S3-compatible client."""

    def __init__(
        self,
        *,
        endpoint_url: str | None,
        access_key_id: str | None,
        secret_access_key: str | None,
        bucket_name: str | None,
    ) -> None:
        self._endpoint_url = endpoint_url
        self._access_key_id = access_key_id
        self._secret_access_key = secret_access_key
        self._bucket_name = bucket_name
        self._client = None

    def is_configured(self) -> bool:
        return bool(
            self._endpoint_url
            and self._access_key_id
            and self._secret_access_key
            and self._bucket_name
        )

    def _get_client(self):
        if not self.is_configured():
            raise StorageConfigurationError(
                "Cloud object storage (Cloudflare R2) is not configured. "
                "Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and R2_BUCKET_NAME."
            )
        if self._client is None:
            self._client = boto3.client(
                "s3",
                endpoint_url=self._endpoint_url,
                aws_access_key_id=self._access_key_id,
                aws_secret_access_key=self._secret_access_key,
                region_name="auto",
                config=Config(
                    signature_version="s3v4",
                    connect_timeout=10,
                    read_timeout=30,
                    retries={"max_attempts": 2, "mode": "standard"},
                ),
            )
        return self._client

    def upload_bytes(self, key: str, data: bytes, content_type: str) -> None:
        client = self._get_client()
        try:
            client.put_object(
                Bucket=self._bucket_name,
                Key=key,
                Body=data,
                ContentType=content_type,
            )
        except (ClientError, BotoCoreError) as exc:
            logger.warning("Cloud storage upload failed for key=%s (%s)", key, exc.__class__.__name__)
            raise StorageOperationError(
                "Failed to upload document to cloud object storage."
            ) from exc

    def download_bytes(self, key: str) -> bytes:
        client = self._get_client()
        try:
            response = client.get_object(Bucket=self._bucket_name, Key=key)
            body = response["Body"]
            return body.read()
        except ClientError as exc:
            error_code = str(exc.response.get("Error", {}).get("Code", ""))
            if error_code in {"NoSuchKey", "404"}:
                raise StorageObjectNotFoundError(
                    "Document binary was not found in cloud object storage."
                ) from exc
            logger.warning("Cloud storage download failed for key=%s (%s)", key, error_code)
            raise StorageOperationError(
                "Failed to retrieve document from cloud object storage."
            ) from exc
        except BotoCoreError as exc:
            logger.warning("Cloud storage download error for key=%s (%s)", key, exc.__class__.__name__)
            raise StorageOperationError(
                "Failed to retrieve document from cloud object storage."
            ) from exc

    def delete_object(self, key: str) -> None:
        client = self._get_client()
        try:
            client.delete_object(Bucket=self._bucket_name, Key=key)
        except ClientError as exc:
            error_code = str(exc.response.get("Error", {}).get("Code", ""))
            if error_code in {"NoSuchKey", "404"}:
                raise StorageObjectNotFoundError(
                    "Document object already absent from cloud storage."
                ) from exc
            logger.warning("Cloud storage delete failed for key=%s (%s)", key, error_code)
            raise StorageOperationError(
                "Failed to delete document from cloud object storage."
            ) from exc
        except BotoCoreError as exc:
            logger.warning("Cloud storage delete error for key=%s (%s)", key, exc.__class__.__name__)
            raise StorageOperationError(
                "Failed to delete document from cloud object storage."
            ) from exc


def get_storage_provider() -> ObjectStorageProvider:
    """FastAPI dependency returning the configured cloud object storage provider."""
    return CloudflareR2StorageProvider(
        endpoint_url=settings.effective_r2_endpoint_url,
        access_key_id=settings.R2_ACCESS_KEY_ID,
        secret_access_key=settings.R2_SECRET_ACCESS_KEY,
        bucket_name=settings.R2_BUCKET_NAME,
    )
