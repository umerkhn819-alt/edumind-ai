import uuid
from datetime import UTC, datetime
from typing import TYPE_CHECKING, Any

from sqlalchemy import (
    UUID,
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin

if TYPE_CHECKING:
    from app.models.course import Course
    from app.models.user import User


class Assessment(Base, TimestampMixin):
    """Course-grounded assessment/exam configuration and metadata."""

    __tablename__ = "assessments"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    course_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("courses.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    title: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
    )
    topic: Mapped[str | None] = mapped_column(
        String(255),
        nullable=True,
    )
    difficulty: Mapped[str] = mapped_column(
        String(32),
        default="medium",
        nullable=False,
    )
    assessment_mode: Mapped[str] = mapped_column(
        String(32),
        default="practice",
        nullable=False,
    )
    question_types_json: Mapped[list[str]] = mapped_column(
        JSONB,
        nullable=False,
    )
    source_document_ids_json: Mapped[list[str] | None] = mapped_column(
        JSONB,
        nullable=True,
    )
    time_limit_minutes: Mapped[int | None] = mapped_column(
        Integer,
        nullable=True,
    )
    question_count: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )

    # Relationships
    user: Mapped["User"] = relationship(
        "User",
        back_populates="assessments",
    )
    course: Mapped["Course"] = relationship(
        "Course",
        back_populates="assessments",
    )
    questions: Mapped[list["AssessmentQuestion"]] = relationship(
        "AssessmentQuestion",
        back_populates="assessment",
        cascade="all, delete-orphan",
        order_by="AssessmentQuestion.question_index",
    )
    attempts: Mapped[list["AssessmentAttempt"]] = relationship(
        "AssessmentAttempt",
        back_populates="assessment",
        cascade="all, delete-orphan",
        order_by="AssessmentAttempt.started_at.desc()",
    )


class AssessmentQuestion(Base):
    """Individual generated question with explicit answer key, rubric, and citations."""

    __tablename__ = "assessment_questions"
    __table_args__ = (
        UniqueConstraint(
            "assessment_id",
            "question_index",
            name="uq_assessment_question_index",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    assessment_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("assessments.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    question_index: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )
    question_type: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
    )
    topic: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
    )
    difficulty: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
    )
    prompt: Mapped[str] = mapped_column(
        Text,
        nullable=False,
    )
    options_json: Mapped[list[str] | None] = mapped_column(
        JSONB,
        nullable=True,
    )
    correct_answer: Mapped[str] = mapped_column(
        Text,
        nullable=False,
    )
    grading_rubric: Mapped[str | None] = mapped_column(
        Text,
        nullable=True,
    )
    explanation: Mapped[str] = mapped_column(
        Text,
        nullable=False,
    )
    citations_json: Mapped[list[dict[str, Any]] | None] = mapped_column(
        JSONB,
        nullable=True,
    )

    # Relationships
    assessment: Mapped["Assessment"] = relationship(
        "Assessment",
        back_populates="questions",
    )


class AssessmentAttempt(Base):
    """Student attempt at an assessment with timing, drafts, and graded score."""

    __tablename__ = "assessment_attempts"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    assessment_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("assessments.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    status: Mapped[str] = mapped_column(
        String(32),
        default="IN_PROGRESS",
        nullable=False,
        index=True,
    )
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        nullable=False,
    )
    expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    submitted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    duration_seconds: Mapped[int | None] = mapped_column(
        Integer,
        nullable=True,
    )
    score_percent: Mapped[float | None] = mapped_column(
        Float,
        nullable=True,
    )
    points_earned: Mapped[float | None] = mapped_column(
        Float,
        nullable=True,
    )
    points_possible: Mapped[float | None] = mapped_column(
        Float,
        nullable=True,
    )
    topic_breakdown_json: Mapped[list[dict[str, Any]] | None] = mapped_column(
        JSONB,
        nullable=True,
    )
    draft_answers_json: Mapped[dict[str, Any] | None] = mapped_column(
        JSONB,
        nullable=True,
    )

    # Relationships
    assessment: Mapped["Assessment"] = relationship(
        "Assessment",
        back_populates="attempts",
    )
    responses: Mapped[list["AssessmentResponseItem"]] = relationship(
        "AssessmentResponseItem",
        back_populates="attempt",
        cascade="all, delete-orphan",
    )


class AssessmentResponseItem(Base):
    """Per-question graded student response belonging to an AssessmentAttempt."""

    __tablename__ = "assessment_responses"
    __table_args__ = (
        UniqueConstraint(
            "attempt_id",
            "question_id",
            name="uq_assessment_response_attempt_question",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    attempt_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("assessment_attempts.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    question_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("assessment_questions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    student_answer: Mapped[str | None] = mapped_column(
        Text,
        nullable=True,
    )
    flagged_for_review: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        nullable=False,
    )
    is_correct: Mapped[bool | None] = mapped_column(
        Boolean,
        nullable=True,
    )
    score_awarded: Mapped[float] = mapped_column(
        Float,
        default=0.0,
        nullable=False,
    )
    grading_method: Mapped[str] = mapped_column(
        String(32),
        default="exact_match",
        nullable=False,
    )
    grading_confidence: Mapped[float | None] = mapped_column(
        Float,
        nullable=True,
    )
    feedback: Mapped[str | None] = mapped_column(
        Text,
        nullable=True,
    )

    # Relationships
    attempt: Mapped["AssessmentAttempt"] = relationship(
        "AssessmentAttempt",
        back_populates="responses",
    )
    question: Mapped["AssessmentQuestion"] = relationship("AssessmentQuestion")
