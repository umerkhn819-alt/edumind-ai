import uuid
from typing import TYPE_CHECKING

from sqlalchemy import UUID, Boolean, Float, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin

if TYPE_CHECKING:
    from app.models.assessment import Assessment
    from app.models.course import Course, Enrollment
    from app.models.learning import Flashcard, StudyPlan
    from app.models.tutor import TutorConversation


class User(Base, TimestampMixin):
    """User account model for authentication, enrollment, and course ownership."""

    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    email: Mapped[str] = mapped_column(
        String(255),
        unique=True,
        index=True,
        nullable=False,
    )
    full_name: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
    )
    hashed_password: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        nullable=False,
    )
    major: Mapped[str | None] = mapped_column(
        String(255),
        nullable=True,
    )
    academic_term: Mapped[str | None] = mapped_column(
        String(100),
        nullable=True,
    )
    preferred_tutor_mode: Mapped[str] = mapped_column(
        String(32),
        default="detailed",
        server_default="detailed",
        nullable=False,
    )
    daily_study_target_hours: Mapped[float] = mapped_column(
        Float,
        default=2.0,
        server_default="2.0",
        nullable=False,
    )

    # Relationships
    owned_courses: Mapped[list["Course"]] = relationship(
        "Course",
        back_populates="owner",
        cascade="all, delete-orphan",
    )
    enrollments: Mapped[list["Enrollment"]] = relationship(
        "Enrollment",
        back_populates="user",
        cascade="all, delete-orphan",
    )
    tutor_conversations: Mapped[list["TutorConversation"]] = relationship(
        "TutorConversation",
        back_populates="user",
        cascade="all, delete-orphan",
    )
    assessments: Mapped[list["Assessment"]] = relationship(
        "Assessment",
        back_populates="user",
        cascade="all, delete-orphan",
    )
    study_plans: Mapped[list["StudyPlan"]] = relationship(
        "StudyPlan",
        back_populates="user",
        cascade="all, delete-orphan",
    )
    flashcards: Mapped[list["Flashcard"]] = relationship(
        "Flashcard",
        back_populates="user",
        cascade="all, delete-orphan",
    )

    def __repr__(self) -> str:
        return f"<User(id={self.id}, email={self.email}, full_name={self.full_name})>"
