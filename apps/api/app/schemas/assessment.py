import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.tutor import CitationSource

QuestionType = Literal["mcq", "true_false", "short_answer", "conceptual", "scenario"]
DifficultyLevel = Literal["easy", "medium", "hard", "mixed"]
AssessmentMode = Literal["practice", "timed_exam", "diagnostic"]
AttemptStatus = Literal["IN_PROGRESS", "SUBMITTED", "TIMED_OUT"]


class AssessmentGenerateRequest(BaseModel):
    """Configuration for generating a course-grounded assessment."""

    course_id: uuid.UUID
    title: str | None = Field(default=None, max_length=255)
    document_ids: list[uuid.UUID] | None = None
    topic: str | None = Field(default=None, max_length=255)
    difficulty: DifficultyLevel = "medium"
    question_count: int = Field(default=5, ge=1, le=20)
    question_types: list[QuestionType] = Field(
        default_factory=lambda: ["mcq", "true_false", "short_answer"]
    )
    time_limit_minutes: int | None = Field(default=15, ge=1, le=180)
    assessment_mode: AssessmentMode = "practice"

    @field_validator("question_types", mode="after")
    @classmethod
    def ensure_non_empty_types(cls, v: list[QuestionType]) -> list[QuestionType]:
        deduped = list(dict.fromkeys(v))
        if not deduped:
            raise ValueError("Select at least one question type.")
        return deduped

    @field_validator("title", "topic", mode="after")
    @classmethod
    def clean_optional_text(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = " ".join(v.split())
        return cleaned if cleaned else None


class AssessmentQuestionStudentView(BaseModel):
    """Question view exposed before submission (never leaks answers or rubrics)."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    question_index: int
    question_type: QuestionType
    topic: str
    difficulty: str
    prompt: str
    options: list[str] | None = None


class AssessmentAttemptSummary(BaseModel):
    """Summary of an attempt for assessment history listings."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    assessment_id: uuid.UUID
    assessment_title: str | None = None
    course_id: uuid.UUID | None = None
    course_code: str | None = None
    status: AttemptStatus | str
    started_at: datetime
    expires_at: datetime | None = None
    submitted_at: datetime | None = None
    duration_seconds: int | None = None
    score_percent: float | None = None
    points_earned: float | None = None
    points_possible: float | None = None


class AssessmentSummaryResponse(BaseModel):
    """Course-scoped assessment card summary."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    course_id: uuid.UUID
    course_code: str | None = None
    course_title: str | None = None
    title: str
    topic: str | None = None
    difficulty: str
    assessment_mode: str
    question_types: list[str]
    time_limit_minutes: int | None = None
    question_count: int
    attempts_count: int = 0
    latest_score_percent: float | None = None
    best_score_percent: float | None = None
    created_at: datetime


class AssessmentDetailResponse(AssessmentSummaryResponse):
    """Assessment metadata plus answer-free student questions and attempt history."""

    questions: list[AssessmentQuestionStudentView] = []
    attempts: list[AssessmentAttemptSummary] = []


class AssessmentListResponse(BaseModel):
    items: list[AssessmentSummaryResponse]
    total: int
    limit: int
    offset: int


class AttemptDraftSaveRequest(BaseModel):
    """Persist in-progress student answers & review flags across reloads."""

    answers: dict[str, str] = Field(default_factory=dict)
    flagged_question_ids: list[str] = Field(default_factory=list)


class AttemptSubmitRequest(BaseModel):
    """Submit an assessment attempt for objective and AI-assisted evaluation."""

    answers: dict[str, str] = Field(default_factory=dict)
    flagged_question_ids: list[str] = Field(default_factory=list)
    timed_out: bool = False


class AssessmentAttemptActiveResponse(BaseModel):
    """Active exam session view (never exposes answer keys or explanations)."""

    id: uuid.UUID
    assessment_id: uuid.UUID
    assessment_title: str
    course_id: uuid.UUID
    course_code: str | None = None
    assessment_mode: str
    time_limit_minutes: int | None = None
    status: AttemptStatus | str
    started_at: datetime
    expires_at: datetime | None = None
    draft_answers: dict[str, str] = Field(default_factory=dict)
    flagged_question_ids: list[str] = Field(default_factory=list)
    questions: list[AssessmentQuestionStudentView]


class TopicPerformanceItem(BaseModel):
    topic: str
    questions_count: int
    correct_count: int
    points_earned: float
    points_possible: float
    accuracy_percent: float


class AssessmentQuestionReviewView(BaseModel):
    """Post-submission graded review with answer key, explanation, and citations."""

    question_id: uuid.UUID
    question_index: int
    question_type: str
    topic: str
    difficulty: str
    prompt: str
    options: list[str] | None = None
    student_answer: str | None = None
    flagged_for_review: bool = False
    correct_answer: str
    explanation: str
    grading_rubric: str | None = None
    is_correct: bool | None = None
    score_awarded: float
    grading_method: str
    grading_confidence: float | None = None
    feedback: str | None = None
    citations: list[CitationSource] = []


class AssessmentAttemptDetailResponse(AssessmentAttemptSummary):
    """Complete post-submission attempt report with topic breakdown & question review."""

    topic_breakdown: list[TopicPerformanceItem] = []
    responses: list[AssessmentQuestionReviewView] = []
