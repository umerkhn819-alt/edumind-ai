# Import all models here so Alembic can discover their metadata through Base.metadata
import pgvector.sqlalchemy  # noqa: F401 - Register vector type with SQLAlchemy / Alembic

from app.models.base import Base, TimestampMixin
from app.models.course import Course, Enrollment
from app.models.document import Document, DocumentChunk, ProcessingJob
from app.models.user import User

__all__ = [
    "Base",
    "Course",
    "Document",
    "DocumentChunk",
    "Enrollment",
    "ProcessingJob",
    "TimestampMixin",
    "User",
]
