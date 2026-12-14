from datetime import UTC, date, datetime, timedelta
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient
from fsrs import Card, Rating, Scheduler
from sqlalchemy import inspect

from app.models.assessment import (
    Assessment,
    AssessmentAttempt,
    AssessmentQuestion,
    AssessmentResponseItem,
)
from app.models.learning import Flashcard, FlashcardReviewLog, StudyPlan, StudyTask
from app.models.user import User
from app.services.ai_providers import AIProviderRateLimitError
from app.services.analytics_service import _compute_streak_days
from app.services.assessment_service import (
    _grade_objective_question,
    _grade_open_ended_question,
    _GradedShortAnswerPayload,
)


@pytest.mark.unit
def test_assessment_and_learning_model_metadata() -> None:
    user_cols = {c.key for c in inspect(User).columns}
    assert {
        "major",
        "academic_term",
        "preferred_tutor_mode",
        "daily_study_target_hours",
    }.issubset(user_cols)

    assert inspect(Assessment).tables[0].name == "assessments"
    assert inspect(AssessmentQuestion).tables[0].name == "assessment_questions"
    assert inspect(AssessmentAttempt).tables[0].name == "assessment_attempts"
    assert inspect(AssessmentResponseItem).tables[0].name == "assessment_responses"
    assert inspect(StudyPlan).tables[0].name == "study_plans"
    assert inspect(StudyTask).tables[0].name == "study_tasks"
    assert inspect(Flashcard).tables[0].name == "flashcards"
    assert inspect(FlashcardReviewLog).tables[0].name == "flashcard_review_logs"


@pytest.mark.unit
def test_objective_question_grading() -> None:
    mcq = AssessmentQuestion(
        question_index=0,
        question_type="mcq",
        topic="Consensus",
        difficulty="medium",
        prompt="Which role can append entries to followers?",
        options_json=["Candidate", "Leader", "Follower", "Learner"],
        correct_answer="Leader",
        explanation="Only the elected Raft leader handles client log replication.",
    )
    ok, score, method, conf, _fb = _grade_objective_question(mcq, "leader")
    assert ok is True
    assert score == 1.0
    assert method == "exact_match"
    assert conf == 1.0

    # Option letter match ("b" -> "Leader")
    ok_letter, score_letter, _, _, _ = _grade_objective_question(mcq, "b")
    assert ok_letter is True
    assert score_letter == 1.0

    wrong, score_w, _, _, fb_w = _grade_objective_question(mcq, "Follower")
    assert wrong is False
    assert score_w == 0.0
    assert "Leader" in fb_w

    blank, score_b, method_b, _, _ = _grade_objective_question(mcq, "   ")
    assert blank is False
    assert score_b == 0.0
    assert method_b == "unanswered"


@pytest.mark.unit
def test_open_ended_rubric_and_keyword_fallback_grading() -> None:
    q = AssessmentQuestion(
        question_index=1,
        question_type="short_answer",
        topic="Cache Memory",
        difficulty="medium",
        prompt="How does set-associative caching reduce conflict misses?",
        options_json=None,
        correct_answer="Each memory block can map to N candidate ways within a cache set instead of only one slot.",
        grading_rubric="Mention multiple candidate ways per set and reducing collisions compared to direct-mapped caches.",
        explanation="Allowing multiple ways per set reduces evictions from index collisions.",
    )

    # AI rubric path
    mock_llm = MagicMock()
    mock_llm.is_configured.return_value = True
    mock_llm.generate_structured.return_value = _GradedShortAnswerPayload(
        score_awarded=0.9,
        is_correct=True,
        confidence=0.92,
        feedback="Accurately explains multiple ways per set reducing index collisions.",
    )
    ok, score, method, conf, fb = _grade_open_ended_question(
        q, "It allows N candidate ways per cache set so colliding blocks coexist.", mock_llm
    )
    assert ok is True
    assert score == 0.9
    assert method == "ai_rubric"
    assert conf == 0.92
    assert "ways" in fb

    # Deterministic fallback on AI provider error
    mock_llm.generate_structured.side_effect = AIProviderRateLimitError("429 quota")
    ok_fb, score_fb, method_fb, conf_fb, _ = _grade_open_ended_question(
        q, "A memory block can map to multiple candidate ways inside a cache set.", mock_llm
    )
    assert isinstance(ok_fb, bool)
    assert method_fb == "keyword_fallback"
    assert conf_fb < 0.7
    assert score_fb > 0.0


@pytest.mark.unit
def test_fsrs_spaced_repetition_interval_progression() -> None:
    scheduler = Scheduler()
    now = datetime(2026, 12, 14, 12, 0, tzinfo=UTC)

    c_again, _ = scheduler.review_card(Card(), Rating.Again, now)
    c_hard, _ = scheduler.review_card(Card(), Rating.Hard, now)
    c_good, _ = scheduler.review_card(Card(), Rating.Good, now)
    c_easy, _ = scheduler.review_card(Card(), Rating.Easy, now)

    assert c_again.due <= c_hard.due <= c_good.due <= c_easy.due
    assert c_easy.due > now + timedelta(hours=12)
    assert c_good.stability is not None and c_good.stability > 0


@pytest.mark.unit
def test_study_streak_calculation() -> None:
    today = date(2026, 12, 14)
    assert _compute_streak_days(set(), today) == 0
    assert _compute_streak_days({today, today - timedelta(days=1), today - timedelta(days=2)}, today) == 3
    # Unbroken if studied yesterday and today hasn't started yet
    assert _compute_streak_days({today - timedelta(days=1), today - timedelta(days=2)}, today) == 2
    # Broken if last activity was 2 days ago
    assert _compute_streak_days({today - timedelta(days=2)}, today) == 0


@pytest.mark.unit
def test_new_protected_routes_require_authentication(client: TestClient) -> None:
    endpoints = [
        ("GET", "/api/v1/assessments"),
        ("POST", "/api/v1/assessments/generate"),
        ("GET", "/api/v1/planner"),
        ("POST", "/api/v1/planner/plans"),
        ("GET", "/api/v1/flashcards"),
        ("POST", "/api/v1/flashcards"),
        ("POST", "/api/v1/flashcards/generate"),
        ("GET", "/api/v1/analytics/overview"),
        ("GET", "/api/v1/analytics/dashboard"),
        ("PATCH", "/api/v1/auth/me"),
    ]
    for method, path in endpoints:
        resp = client.request(method, path)
        assert resp.status_code == 401, f"Expected 401 for {method} {path}, got {resp.status_code}"
