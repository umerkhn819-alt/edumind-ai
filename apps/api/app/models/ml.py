import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import (
    UUID,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin


class ConceptMasteryState(Base, TimestampMixin):
    """Current Bayesian Knowledge Tracing (BKT) mastery state per student/course/topic."""

    __tablename__ = "concept_mastery_states"
    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "course_id",
            "topic_key",
            name="uq_concept_mastery_user_course_topic",
        ),
    )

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
    topic_key: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
        index=True,
    )
    topic: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
    )
    mastery_probability: Mapped[float] = mapped_column(
        Float,
        default=0.30,
        nullable=False,
    )
    bkt_prior: Mapped[float] = mapped_column(
        Float,
        default=0.30,
        nullable=False,
    )
    bkt_learn_rate: Mapped[float] = mapped_column(
        Float,
        default=0.18,
        nullable=False,
    )
    bkt_guess: Mapped[float] = mapped_column(
        Float,
        default=0.20,
        nullable=False,
    )
    bkt_slip: Mapped[float] = mapped_column(
        Float,
        default=0.12,
        nullable=False,
    )
    confidence_score: Mapped[float] = mapped_column(
        Float,
        default=0.20,
        nullable=False,
    )
    evidence_count: Mapped[int] = mapped_column(
        Integer,
        default=0,
        nullable=False,
    )
    correct_count: Mapped[int] = mapped_column(
        Integer,
        default=0,
        nullable=False,
    )
    tutor_struggle_count: Mapped[int] = mapped_column(
        Integer,
        default=0,
        nullable=False,
    )
    last_stability_days: Mapped[float | None] = mapped_column(
        Float,
        nullable=True,
    )
    last_practiced_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        nullable=False,
    )
    last_source_event: Mapped[str] = mapped_column(
        String(40),
        default="assessment",
        nullable=False,
    )


class ConceptMasterySnapshot(Base):
    """Append-only time-series mastery snapshot used to chart learning trajectories."""

    __tablename__ = "concept_mastery_snapshots"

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
    topic_key: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
        index=True,
    )
    topic: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
    )
    mastery_probability: Mapped[float] = mapped_column(
        Float,
        nullable=False,
    )
    decayed_mastery_probability: Mapped[float] = mapped_column(
        Float,
        nullable=False,
    )
    evidence_count: Mapped[int] = mapped_column(
        Integer,
        default=0,
        nullable=False,
    )
    source_event: Mapped[str] = mapped_column(
        String(40),
        nullable=False,
    )
    recorded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        nullable=False,
        index=True,
    )


class MLModelSnapshot(Base):
    """JSON-serialized scikit-learn linear model weights and validation diagnostics."""

    __tablename__ = "ml_model_snapshots"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    model_key: Mapped[str] = mapped_column(
        String(64),
        unique=True,
        nullable=False,
        index=True,
    )
    model_type: Mapped[str] = mapped_column(
        String(80),
        nullable=False,
    )
    training_samples: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )
    mae_score: Mapped[float | None] = mapped_column(
        Float,
        nullable=True,
    )
    rmse_score: Mapped[float | None] = mapped_column(
        Float,
        nullable=True,
    )
    r2_score: Mapped[float | None] = mapped_column(
        Float,
        nullable=True,
    )
    classification_accuracy: Mapped[float | None] = mapped_column(
        Float,
        nullable=True,
    )
    residual_std: Mapped[float | None] = mapped_column(
        Float,
        nullable=True,
    )
    feature_names_json: Mapped[list[str]] = mapped_column(
        JSONB,
        nullable=False,
    )
    feature_weights_json: Mapped[dict[str, float]] = mapped_column(
        JSONB,
        nullable=False,
    )
    scaler_stats_json: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
    )
    model_params_json: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
    )
    trained_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        nullable=False,
    )
