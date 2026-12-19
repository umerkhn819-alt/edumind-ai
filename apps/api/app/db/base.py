# Import all models here so Alembic can discover their metadata through Base.metadata
import pgvector.sqlalchemy  # noqa: F401 - Register vector type with SQLAlchemy / Alembic

from app.models.assessment import (
    Assessment,
    AssessmentAttempt,
    AssessmentQuestion,
    AssessmentResponseItem,
)
from app.models.base import Base, TimestampMixin
from app.models.course import Course, Enrollment
from app.models.document import Document, DocumentChunk, ProcessingJob
from app.models.learning import (
    Flashcard,
    FlashcardReviewLog,
    StudyPlan,
    StudyTask,
)
from app.models.ml import (
    ConceptMasterySnapshot,
    ConceptMasteryState,
    MLModelSnapshot,
)
from app.models.tutor import TutorConversation, TutorMessage
from app.models.user import User

__all__ = [
    "Assessment",
    "AssessmentAttempt",
    "AssessmentQuestion",
    "AssessmentResponseItem",
    "Base",
    "ConceptMasterySnapshot",
    "ConceptMasteryState",
    "Course",
    "Document",
    "DocumentChunk",
    "Enrollment",
    "Flashcard",
    "FlashcardReviewLog",
    "MLModelSnapshot",
    "ProcessingJob",
    "StudyPlan",
    "StudyTask",
    "TimestampMixin",
    "TutorConversation",
    "TutorMessage",
    "User",
]
