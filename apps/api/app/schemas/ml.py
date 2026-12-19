import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

ModelMode = Literal[
    "cold_start",
    "personal_trajectory",
    "sklearn_hybrid",
]
RiskLevel = Literal["on_track", "borderline", "at_risk", "insufficient_data"]
RecommendedDifficulty = Literal["easy", "medium", "hard"]


class FeatureAttributionItem(BaseModel):
    """Linear SHAP-style contribution of one behavioral feature to the predicted score."""

    feature: str
    label: str
    current_value: float
    display_value: str
    impact_points: float
    direction: Literal["positive", "negative", "neutral"]


class MLModelDiagnostics(BaseModel):
    """Transparent provenance and cross-validation metrics for the active ML predictor."""

    model_mode: ModelMode
    model_name: str
    training_samples: int
    student_attempts_count: int
    min_samples_for_global_ml: int
    validation_mae: float | None = None
    validation_rmse: float | None = None
    validation_r2: float | None = None
    classification_accuracy: float | None = None
    trained_at: datetime | None = None
    status_note: str


class CoursePredictionItem(BaseModel):
    """Per-course predicted next-assessment score, interval, and pass probability."""

    course_id: uuid.UUID
    course_code: str
    course_title: str
    predicted_score_percent: float | None = None
    lower_bound_percent: float | None = None
    upper_bound_percent: float | None = None
    pass_probability_percent: float | None = None
    risk_level: RiskLevel
    mean_concept_mastery_percent: float
    attempts_count: int
    prior_avg_score_percent: float | None = None
    score_velocity: float = 0.0
    flashcard_retention_percent: float
    task_completion_percent: float
    recommended_difficulty: RecommendedDifficulty


class ScoreTrajectoryPoint(BaseModel):
    """Historical assessment score or ML-predicted future point for charting."""

    label: str
    timestamp: datetime
    course_code: str | None = None
    actual_score: float | None = None
    predicted_score: float | None = None
    lower_bound: float | None = None
    upper_bound: float | None = None
    is_forecast: bool = False


class PerformancePredictionResponse(BaseModel):
    """Overall & course-level performance predictions with explainable feature impacts."""

    predicted_score_percent: float | None = None
    lower_bound_percent: float | None = None
    upper_bound_percent: float | None = None
    pass_probability_percent: float | None = None
    risk_level: RiskLevel
    score_velocity: float = 0.0
    readiness_baseline_percent: float
    diagnostics: MLModelDiagnostics
    feature_attributions: list[FeatureAttributionItem]
    course_predictions: list[CoursePredictionItem]
    trajectory_series: list[ScoreTrajectoryPoint]


class ConceptMasteryItem(BaseModel):
    """Current Bayesian Knowledge Tracing state with exponential forgetting decay."""

    id: uuid.UUID | None = None
    course_id: uuid.UUID
    course_code: str
    topic: str
    mastery_probability: float
    decayed_mastery_probability: float
    mastery_percent: float
    decayed_mastery_percent: float
    decay_delta_percent: float
    confidence_score: float
    evidence_count: int
    correct_count: int
    tutor_struggle_count: int
    days_since_practiced: float
    last_practiced_at: datetime
    last_source_event: str
    recommended_difficulty: RecommendedDifficulty
    status: Literal["mastered", "developing", "at_risk", "decaying"]


class ConceptTimelinePoint(BaseModel):
    """Timestamped BKT mastery observation for interactive line charting."""

    topic: str
    course_id: uuid.UUID
    course_code: str
    mastery_percent: float
    decayed_mastery_percent: float
    evidence_count: int
    source_event: str
    recorded_at: datetime


class KnowledgeTracingResponse(BaseModel):
    """All tracked concept mastery states and chronological mastery history."""

    concepts: list[ConceptMasteryItem]
    timeline: list[ConceptTimelinePoint]
    tracked_topics_count: int
    average_mastery_percent: float
    decaying_topics_count: int


class AdaptivePathItem(BaseModel):
    """Expected-learning-gain ranked learning recommendation with ZPD difficulty."""

    rank: int
    urgency_score: float
    expected_gain_points: float
    priority: Literal["high", "medium", "low"]
    category: Literal["assessment", "flashcards", "revision", "planner"]
    title: str
    rationale: str
    course_id: uuid.UUID | None = None
    course_code: str | None = None
    topic: str | None = None
    recommended_difficulty: RecommendedDifficulty | None = None
    page_hint: str | None = None
    action_href: str
    action_label: str
    suggested_task_title: str | None = None


class WhatIfSimulationRequest(BaseModel):
    """Interactive student-controlled scenario parameters for What-If simulation."""

    course_id: uuid.UUID | None = None
    target_consistency_days_14d: int = Field(default=7, ge=0, le=14)
    target_task_completion_percent: float = Field(default=80.0, ge=0.0, le=100.0)
    target_flashcard_retention_percent: float = Field(default=85.0, ge=0.0, le=100.0)
    target_concept_mastery_percent: float = Field(default=75.0, ge=0.0, le=100.0)
    assessment_difficulty: Literal["easy", "medium", "hard", "mixed"] = "medium"


class WhatIfSimulationResponse(BaseModel):
    """Baseline vs simulated predicted score and pass probability delta."""

    baseline_score_percent: float | None = None
    simulated_score_percent: float
    delta_points: float
    baseline_pass_probability_percent: float | None = None
    simulated_pass_probability_percent: float
    model_mode: ModelMode
    feature_changes: list[FeatureAttributionItem]


class MLOverviewResponse(BaseModel):
    """Unified Adaptive Learning Intelligence snapshot powering /progress and /."""

    prediction: PerformancePredictionResponse
    knowledge_tracing: KnowledgeTracingResponse
    adaptive_path: list[AdaptivePathItem]
    generated_at: datetime


class RetrainResponse(BaseModel):
    """Summary returned after retraining the global scikit-learn models."""

    trained: bool
    message: str
    diagnostics: MLModelDiagnostics
