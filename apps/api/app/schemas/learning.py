import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.assessment import AssessmentAttemptSummary

TaskPriority = Literal["low", "medium", "high"]
TaskStatus = Literal["PENDING", "IN_PROGRESS", "COMPLETED"]


class StudyPlanCreateRequest(BaseModel):
    """Create a study plan with optional course link and daily/weekly goals."""

    title: str = Field(..., min_length=2, max_length=255)
    course_id: uuid.UUID | None = None
    goal_summary: str | None = Field(default=None, max_length=2000)
    target_date: date | None = None
    daily_target_minutes: int = Field(default=60, ge=15, le=720)
    weekly_target_hours: float = Field(default=5.0, ge=1.0, le=80.0)

    @field_validator("title", mode="after")
    @classmethod
    def clean_title(cls, v: str) -> str:
        cleaned = " ".join(v.split())
        if len(cleaned) < 2:
            raise ValueError("Title must contain at least 2 characters.")
        return cleaned

    @field_validator("goal_summary", mode="after")
    @classmethod
    def clean_goal_summary(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = " ".join(v.split())
        return cleaned if cleaned else None


class StudyPlanUpdateRequest(BaseModel):
    """Partial update for a study plan."""

    title: str | None = Field(default=None, min_length=2, max_length=255)
    course_id: uuid.UUID | None = None
    goal_summary: str | None = Field(default=None, max_length=2000)
    target_date: date | None = None
    daily_target_minutes: int | None = Field(default=None, ge=15, le=720)
    weekly_target_hours: float | None = Field(default=None, ge=1.0, le=80.0)
    is_active: bool | None = None

    @field_validator("title", mode="after")
    @classmethod
    def clean_optional_title(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = " ".join(v.split())
        if len(cleaned) < 2:
            raise ValueError("Title must contain at least 2 characters.")
        return cleaned


class StudyTaskCreateRequest(BaseModel):
    """Create a task inside a study plan."""

    title: str = Field(..., min_length=2, max_length=255)
    description: str | None = Field(default=None, max_length=1500)
    topic: str | None = Field(default=None, max_length=255)
    course_id: uuid.UUID | None = None
    due_date: date | None = None
    estimated_minutes: int = Field(default=30, ge=5, le=480)
    priority: TaskPriority = "medium"

    @field_validator("title", mode="after")
    @classmethod
    def clean_task_title(cls, v: str) -> str:
        cleaned = " ".join(v.split())
        if len(cleaned) < 2:
            raise ValueError("Task title must contain at least 2 characters.")
        return cleaned


class StudyTaskUpdateRequest(BaseModel):
    """Partial update for a study task, including status transitions."""

    title: str | None = Field(default=None, min_length=2, max_length=255)
    description: str | None = Field(default=None, max_length=1500)
    topic: str | None = Field(default=None, max_length=255)
    due_date: date | None = None
    estimated_minutes: int | None = Field(default=None, ge=5, le=480)
    priority: TaskPriority | None = None
    status: TaskStatus | None = None


class StudyTaskResponse(BaseModel):
    """Serialized study task."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    plan_id: uuid.UUID
    course_id: uuid.UUID | None = None
    course_code: str | None = None
    title: str
    description: str | None = None
    topic: str | None = None
    due_date: date | None = None
    estimated_minutes: int
    priority: str
    status: str
    completed_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class StudyPlanResponse(BaseModel):
    """Study plan with nested tasks and computed progress."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    course_id: uuid.UUID | None = None
    course_code: str | None = None
    course_title: str | None = None
    title: str
    goal_summary: str | None = None
    target_date: date | None = None
    daily_target_minutes: int
    weekly_target_hours: float
    is_active: bool
    tasks_total: int = 0
    tasks_completed: int = 0
    tasks: list[StudyTaskResponse] = []
    created_at: datetime
    updated_at: datetime


class AdaptiveRecommendationItem(BaseModel):
    """Explainable recommendation generated from actual student study data."""

    priority: Literal["high", "medium", "low"]
    category: Literal["weak_topic", "flashcards", "overdue_task", "indexing", "exam"]
    title: str
    description: str
    course_id: uuid.UUID | None = None
    course_code: str | None = None
    action_href: str
    action_label: str
    suggested_task_title: str | None = None
    suggested_topic: str | None = None


class PlannerOverviewResponse(BaseModel):
    """All student study plans plus data-driven adaptive recommendations."""

    plans: list[StudyPlanResponse]
    recommendations: list[AdaptiveRecommendationItem]
    total_tasks: int
    completed_tasks: int
    overdue_tasks: int


class FlashcardCreateRequest(BaseModel):
    """Manually create a flashcard for a course."""

    course_id: uuid.UUID
    document_id: uuid.UUID | None = None
    topic: str = Field(..., min_length=1, max_length=255)
    front_question: str = Field(..., min_length=2, max_length=2000)
    back_answer: str = Field(..., min_length=1, max_length=4000)
    source_reference: str | None = Field(default=None, max_length=255)


class FlashcardUpdateRequest(BaseModel):
    """Update a flashcard's topic, prompt, answer, or source reference."""

    topic: str | None = Field(default=None, min_length=1, max_length=255)
    front_question: str | None = Field(default=None, min_length=2, max_length=2000)
    back_answer: str | None = Field(default=None, min_length=1, max_length=4000)
    source_reference: str | None = Field(default=None, max_length=255)


class FlashcardGenerateRequest(BaseModel):
    """AI-generate flashcards grounded in uploaded course material."""

    course_id: uuid.UUID
    document_ids: list[uuid.UUID] | None = None
    topic: str | None = Field(default=None, max_length=255)
    count: int = Field(default=5, ge=1, le=15)


class FlashcardReviewRequest(BaseModel):
    """Submit FSRS recall feedback rating (1=Again, 2=Hard, 3=Good, 4=Easy)."""

    rating: int = Field(..., ge=1, le=4)


class FlashcardResponse(BaseModel):
    """Serialized flashcard with FSRS scheduling metadata."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    course_id: uuid.UUID
    course_code: str | None = None
    document_id: uuid.UUID | None = None
    topic: str
    front_question: str
    back_answer: str
    source_reference: str | None = None
    due_at: datetime
    last_reviewed_at: datetime | None = None
    review_count: int
    is_due: bool
    stability: float | None = None
    difficulty: float | None = None
    state_label: str = "New"
    created_at: datetime
    updated_at: datetime


class FlashcardReviewResponse(BaseModel):
    """Result after recording an FSRS flashcard review."""

    flashcard: FlashcardResponse
    rating: int
    scheduled_due_at: datetime


class FlashcardListResponse(BaseModel):
    """List of flashcards and current queue summary."""

    items: list[FlashcardResponse]
    total: int
    due_count: int


class CourseProgressItem(BaseModel):
    """Live per-course engagement, document, assessment, flashcard, and task metrics."""

    course_id: uuid.UUID
    course_code: str
    title: str
    documents_count: int
    indexed_documents_count: int
    assessments_count: int
    attempts_count: int
    average_score_percent: float | None = None
    flashcards_total: int
    flashcards_due: int
    tasks_total: int
    tasks_completed: int
    mastery_percent: float


class ScoreTrendPoint(BaseModel):
    """Single submitted assessment attempt on the score-over-time curve."""

    attempt_id: uuid.UUID
    assessment_title: str
    course_code: str | None = None
    score_percent: float
    submitted_at: datetime


class TopicDiagnosticItem(BaseModel):
    """Explainable strong or weak topic detected from assessment accuracy + tutor queries."""

    topic: str
    course_id: uuid.UUID | None = None
    course_code: str | None = None
    questions_count: int
    accuracy_percent: float
    tutor_question_count: int = 0
    severity: Literal["high", "medium", "strong"]
    reason: str
    recommended_action: str


class LearningPathRecommendation(BaseModel):
    """Personalized learning path item grounded in real student history and materials."""

    priority: Literal["high", "medium", "low"]
    category: Literal["revision", "assessment", "flashcards", "tutor", "planner"]
    title: str
    description: str
    course_id: uuid.UUID | None = None
    course_code: str | None = None
    document_id: uuid.UUID | None = None
    page_hint: str | None = None
    action_href: str
    action_label: str


class StudyActivityDay(BaseModel):
    """Daily activity breakdown over the past 7 days."""

    date: date
    label: str
    assessments_submitted: int
    flashcard_reviews: int
    tasks_completed: int
    tutor_messages: int
    total_actions: int


class RecentTutorConversationItem(BaseModel):
    """Compact tutor conversation summary for dashboard activity widgets."""

    id: uuid.UUID
    course_id: uuid.UUID
    course_code: str | None = None
    title: str
    tutor_mode: str
    updated_at: datetime


class AnalyticsOverviewResponse(BaseModel):
    """Comprehensive student learning intelligence computed from PostgreSQL data."""

    overall_progress_percent: float
    study_streak_days: int
    total_attempts: int
    average_score_percent: float | None = None
    documents_indexed_count: int
    documents_total_count: int
    flashcards_total: int
    flashcards_due: int
    flashcard_reviews_7d: int
    tasks_completed_7d: int
    course_progress: list[CourseProgressItem]
    score_trend: list[ScoreTrendPoint]
    weak_topics: list[TopicDiagnosticItem]
    strong_topics: list[TopicDiagnosticItem]
    recommendations: list[LearningPathRecommendation]
    weekly_activity: list[StudyActivityDay]
    recent_attempts: list[AssessmentAttemptSummary]


class DashboardOverviewResponse(BaseModel):
    """Complete live student dashboard snapshot backed by real application state."""

    overall_progress_percent: float
    enrolled_courses_count: int
    documents_total_count: int
    documents_indexed_count: int
    study_streak_days: int
    due_flashcards_count: int
    pending_tasks_count: int
    completed_assessments_count: int
    average_score_percent: float | None = None
    course_progress: list[CourseProgressItem]
    weak_topics: list[TopicDiagnosticItem]
    strong_topics: list[TopicDiagnosticItem]
    recent_assessments: list[AssessmentAttemptSummary]
    upcoming_tasks: list[StudyTaskResponse]
    recommendations: list[LearningPathRecommendation]
    recent_conversations: list[RecentTutorConversationItem]
    weekly_activity: list[StudyActivityDay]
