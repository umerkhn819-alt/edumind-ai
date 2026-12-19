from unittest.mock import MagicMock

import numpy as np
import pytest
from fastapi.testclient import TestClient
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.preprocessing import StandardScaler
from sqlalchemy import inspect

from app.models.ml import (
    ConceptMasterySnapshot,
    ConceptMasteryState,
    MLModelSnapshot,
)
from app.services.knowledge_tracing_service import (
    bkt_update_step,
    compute_decayed_mastery,
    recommended_difficulty_for_mastery,
)
from app.services.ml_feature_service import (
    FEATURE_NAMES,
    compute_ewma,
    compute_velocity,
)
from app.services.performance_predictor_service import (
    _predict_personal_trajectory,
    _predict_with_json_snapshot,
)


@pytest.mark.unit
def test_ml_models_metadata_and_constraints() -> None:
    state_mapper = inspect(ConceptMasteryState)
    assert state_mapper.tables[0].name == "concept_mastery_states"
    assert {
        "user_id",
        "course_id",
        "topic_key",
        "mastery_probability",
        "evidence_count",
        "tutor_struggle_count",
    }.issubset({c.key for c in state_mapper.columns})

    assert inspect(ConceptMasterySnapshot).tables[0].name == "concept_mastery_snapshots"
    assert inspect(MLModelSnapshot).tables[0].name == "ml_model_snapshots"


@pytest.mark.unit
def test_bkt_update_direction_difficulty_and_partial_credit() -> None:
    prior = 0.40
    after_correct = bkt_update_step(prior, 1.0, p_guess=0.20, p_slip=0.12, p_learn=0.18)
    after_wrong = bkt_update_step(prior, 0.0, p_guess=0.20, p_slip=0.12, p_learn=0.18)
    after_partial = bkt_update_step(prior, 0.5, p_guess=0.20, p_slip=0.12, p_learn=0.18)

    assert after_correct > prior
    assert after_wrong < after_partial < after_correct
    assert 0.02 <= after_wrong <= 0.98
    assert 0.02 <= after_correct <= 0.98

    # Answering a hard question correctly yields a larger jump than guessing an easy one
    easy_jump = bkt_update_step(prior, 1.0, p_guess=0.28, p_slip=0.08, p_learn=0.18)
    hard_jump = bkt_update_step(prior, 1.0, p_guess=0.12, p_slip=0.16, p_learn=0.18)
    assert hard_jump > easy_jump

    # ZPD difficulty calibration
    assert recommended_difficulty_for_mastery(0.30) == "easy"
    assert recommended_difficulty_for_mastery(0.60) == "medium"
    assert recommended_difficulty_for_mastery(0.85) == "hard"


@pytest.mark.unit
def test_memory_forgetting_decay_and_evidence_stability() -> None:
    now_val = compute_decayed_mastery(0.85, days_elapsed=0.0, evidence_count=2)
    week_later_low = compute_decayed_mastery(0.85, days_elapsed=14.0, evidence_count=1)
    week_later_high = compute_decayed_mastery(0.85, days_elapsed=14.0, evidence_count=10)
    week_later_stable = compute_decayed_mastery(
        0.85, days_elapsed=14.0, evidence_count=2, stability_days=30.0
    )

    assert now_val == pytest.approx(0.85, abs=1e-4)
    assert week_later_low < now_val
    # More practice evidence and higher FSRS stability slow down forgetting
    assert week_later_high > week_later_low
    assert week_later_stable > week_later_low


@pytest.mark.unit
def test_ewma_and_velocity_math() -> None:
    rising = [0.50, 0.60, 0.70, 0.80, 0.90]
    falling = [0.90, 0.80, 0.70, 0.60, 0.50]

    assert compute_velocity(rising) == pytest.approx(0.10, abs=1e-3)
    assert compute_velocity(falling) == pytest.approx(-0.10, abs=1e-3)
    assert compute_velocity([0.75]) == 0.0
    assert compute_ewma(rising) > compute_ewma(falling)


@pytest.mark.unit
def test_json_serialized_sklearn_ridge_and_logistic_inference() -> None:
    rng = np.random.default_rng(42)
    n = 30
    X = rng.uniform(0.2, 0.95, size=(n, len(FEATURE_NAMES)))
    true_w = np.array([25.0, 30.0, 15.0, 20.0, 10.0, 8.0, 6.0, 4.0, -10.0])
    y_score = np.clip(20.0 + X @ true_w + rng.normal(0.0, 2.0, size=n), 0.0, 100.0)
    y_pass = (y_score >= 70.0).astype(int)

    scaler = StandardScaler().fit(X)
    Xs = scaler.transform(X)
    reg = Ridge(alpha=2.0).fit(Xs, y_score)
    clf = LogisticRegression(alpha=1.0, max_iter=500).fit(Xs, y_pass)

    fake_snap = MagicMock(spec=MLModelSnapshot)
    fake_snap.residual_std = 4.5
    fake_snap.scaler_stats_json = {
        "mean": scaler.mean_.tolist(),
        "scale": scaler.scale_.tolist(),
    }
    fake_snap.model_params_json = {
        "reg_coef": reg.coef_.tolist(),
        "reg_intercept": float(reg.intercept_),
        "clf_coef": clf.coef_[0].tolist(),
        "clf_intercept": float(clf.intercept_[0]),
    }

    strong_feats = {name: 0.90 for name in FEATURE_NAMES}
    strong_feats["score_velocity"] = 0.12
    strong_feats["difficulty_numeric"] = 0.35

    weak_feats = {name: 0.30 for name in FEATURE_NAMES}
    weak_feats["score_velocity"] = -0.10
    weak_feats["difficulty_numeric"] = 0.85

    s_score, s_pass, s_hw, s_attr = _predict_with_json_snapshot(fake_snap, strong_feats)
    w_score, w_pass, _, _ = _predict_with_json_snapshot(fake_snap, weak_feats)

    assert s_score > w_score + 20.0
    assert s_pass > w_pass
    assert 5.0 <= s_hw <= 22.0
    assert len(s_attr) == len(FEATURE_NAMES)
    # Sum of attributions + intercept equals raw prediction before clipping
    raw_sum = float(reg.intercept_) + sum(a.impact_points for a in s_attr)
    if 0.0 < raw_sum < 100.0:
        assert raw_sum == pytest.approx(s_score, abs=0.2)


@pytest.mark.unit
def test_personal_trajectory_monotonicity() -> None:
    low = {
        "prior_avg_score": 0.45,
        "prior_ewma_score": 0.42,
        "score_velocity": -0.08,
        "mean_concept_mastery": 0.35,
        "flashcard_retention_ratio": 0.40,
        "task_completion_rate": 0.30,
        "study_consistency_14d": 0.15,
        "tutor_engagement_norm": 0.20,
        "difficulty_numeric": 0.80,
    }
    high = {
        "prior_avg_score": 0.85,
        "prior_ewma_score": 0.88,
        "score_velocity": 0.10,
        "mean_concept_mastery": 0.85,
        "flashcard_retention_ratio": 0.90,
        "task_completion_rate": 0.95,
        "study_consistency_14d": 0.85,
        "tutor_engagement_norm": 0.75,
        "difficulty_numeric": 0.45,
    }
    p_low, prob_low, hw_low, _ = _predict_personal_trajectory(low, attempts_count=2)
    p_high, prob_high, hw_high, _ = _predict_personal_trajectory(high, attempts_count=8)

    assert p_high > p_low + 25.0
    assert prob_high > prob_low
    assert hw_high < hw_low  # More attempts tighten the uncertainty band


@pytest.mark.unit
def test_ml_endpoints_require_authentication(client: TestClient) -> None:
    routes = [
        ("GET", "/api/v1/ml/overview"),
        ("GET", "/api/v1/ml/predictions"),
        ("GET", "/api/v1/ml/knowledge-tracing"),
        ("POST", "/api/v1/ml/simulate"),
        ("POST", "/api/v1/ml/retrain"),
    ]
    for method, path in routes:
        resp = client.request(method, path)
        assert resp.status_code == 401, f"Expected 401 on {method} {path}, got {resp.status_code}"
