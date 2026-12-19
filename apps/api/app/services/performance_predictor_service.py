import math
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import numpy as np
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.metrics import (
    accuracy_score,
    mean_absolute_error,
    mean_squared_error,
    r2_score,
)
from sklearn.model_selection import TimeSeriesSplit
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.ml import MLModelSnapshot
from app.schemas.ml import (
    CoursePredictionItem,
    FeatureAttributionItem,
    MLModelDiagnostics,
    PerformancePredictionResponse,
    RetrainResponse,
    RiskLevel,
    ScoreTrajectoryPoint,
    WhatIfSimulationRequest,
    WhatIfSimulationResponse,
)
from app.services.knowledge_tracing_service import (
    get_course_mastery_averages,
    recommended_difficulty_for_mastery,
)
from app.services.ml_feature_service import (
    DIFFICULTY_TO_NUMERIC,
    FEATURE_LABELS,
    FEATURE_NAMES,
    build_training_dataset,
    extract_live_features_for_user,
    list_accessible_courses,
)

GLOBAL_MODEL_KEY = "global_performance_ridge_v1"
MIN_SAMPLES_FOR_GLOBAL_ML = 12

# Interpretable domain weights used strictly for the Online Personal Trajectory mode (1..11 samples)
# and cold-start sensitivity simulator before enough cross-student rows accumulate for Ridge fitting.
_PERSONAL_PRIOR_WEIGHTS: dict[str, float] = {
    "prior_avg_score": 22.0,
    "prior_ewma_score": 28.0,
    "score_velocity": 18.0,
    "mean_concept_mastery": 18.0,
    "flashcard_retention_ratio": 10.0,
    "task_completion_rate": 8.0,
    "study_consistency_14d": 6.0,
    "tutor_engagement_norm": 4.0,
    "difficulty_numeric": -12.0,
}

_REFERENCE_BASELINE: dict[str, float] = {
    "prior_avg_score": 0.65,
    "prior_ewma_score": 0.65,
    "score_velocity": 0.0,
    "mean_concept_mastery": 0.55,
    "flashcard_retention_ratio": 0.65,
    "task_completion_rate": 0.60,
    "study_consistency_14d": 0.40,
    "tutor_engagement_norm": 0.35,
    "difficulty_numeric": 0.55,
}


def _classify_risk(predicted_score: float | None, pass_prob: float | None) -> RiskLevel:
    if predicted_score is None or pass_prob is None:
        return "insufficient_data"
    if predicted_score >= 75.0 and pass_prob >= 65.0:
        return "on_track"
    if predicted_score >= 60.0 and pass_prob >= 40.0:
        return "borderline"
    return "at_risk"


def _sigmoid(z: float) -> float:
    clamped = max(-20.0, min(20.0, z))
    return 1.0 / (1.0 + math.exp(-clamped))


def _format_feature_display(name: str, val: float) -> str:
    if name == "score_velocity":
        sign = "+" if val >= 0 else ""
        return f"{sign}{val * 100.0:.1f} pts/quiz"
    if name == "study_consistency_14d":
        return f"{round(val * 14)}/14 days"
    if name == "difficulty_numeric":
        if val <= 0.35:
            return "Easy"
        if val <= 0.65:
            return "Medium"
        return "Hard"
    return f"{val * 100.0:.0f}%"


def _predict_with_json_snapshot(
    snapshot: MLModelSnapshot, feature_dict: dict[str, float]
) -> tuple[float, float, float, list[FeatureAttributionItem]]:
    """
    Pure NumPy inference using JSON-stored StandardScaler + Ridge + LogisticRegression
    parameters (avoids pickle deserialization security risks entirely).
    """
    scaler_mean = snapshot.scaler_stats_json.get("mean", [])
    scaler_scale = snapshot.scaler_stats_json.get("scale", [])
    reg_coef = snapshot.model_params_json.get("reg_coef", [])
    reg_intercept = float(snapshot.model_params_json.get("reg_intercept", 65.0))
    clf_coef = snapshot.model_params_json.get("clf_coef", [])
    clf_intercept = float(snapshot.model_params_json.get("clf_intercept", 0.0))

    raw_vec = [float(feature_dict[name]) for name in FEATURE_NAMES]
    standardized = [
        (raw_vec[i] - float(scaler_mean[i])) / (float(scaler_scale[i]) or 1.0)
        for i in range(len(FEATURE_NAMES))
    ]

    pred_score = reg_intercept + sum(
        float(reg_coef[i]) * standardized[i] for i in range(len(FEATURE_NAMES))
    )
    pred_score = max(0.0, min(100.0, pred_score))

    if clf_coef and len(clf_coef) == len(FEATURE_NAMES):
        logit = clf_intercept + sum(
            float(clf_coef[i]) * standardized[i] for i in range(len(FEATURE_NAMES))
        )
        pass_prob = _sigmoid(logit) * 100.0
    else:
        pass_prob = _sigmoid((pred_score - 70.0) / 8.0) * 100.0

    half_width = max(5.0, min(22.0, float(snapshot.residual_std or 10.0) * 1.65))

    attributions: list[FeatureAttributionItem] = []
    for i, name in enumerate(FEATURE_NAMES):
        contrib = round(float(reg_coef[i]) * standardized[i], 2)
        direction = (
            "positive"
            if contrib > 0.25
            else "negative"
            if contrib < -0.25
            else "neutral"
        )
        attributions.append(
            FeatureAttributionItem(
                feature=name,
                label=FEATURE_LABELS[name],
                current_value=raw_vec[i],
                display_value=_format_feature_display(name, raw_vec[i]),
                impact_points=contrib,
                direction=direction,
            )
        )
    attributions.sort(key=lambda a: abs(a.impact_points), reverse=True)
    return round(pred_score, 1), round(pass_prob, 1), round(half_width, 1), attributions


def _predict_personal_trajectory(
    feature_dict: dict[str, float],
    attempts_count: int,
) -> tuple[float, float, float, list[FeatureAttributionItem]]:
    """
    Regularized online linear trajectory model used when global cross-student ML
    does not yet have >= 12 historical samples. Strictly deterministic and explainable.
    """
    base = 65.0
    pred = base
    attributions: list[FeatureAttributionItem] = []

    for name in FEATURE_NAMES:
        val = float(feature_dict[name])
        ref = _REFERENCE_BASELINE[name]
        weight = _PERSONAL_PRIOR_WEIGHTS[name]
        delta = (val - ref) * weight
        pred += delta
        contrib = round(delta, 2)
        direction = (
            "positive"
            if contrib > 0.25
            else "negative"
            if contrib < -0.25
            else "neutral"
        )
        attributions.append(
            FeatureAttributionItem(
                feature=name,
                label=FEATURE_LABELS[name],
                current_value=val,
                display_value=_format_feature_display(name, val),
                impact_points=contrib,
                direction=direction,
            )
        )

    pred = max(0.0, min(100.0, pred))
    # Pass probability via calibrated logistic around 70% threshold
    pass_prob = _sigmoid((pred - 70.0) / 9.5) * 100.0
    # Confidence band narrows as the student completes more attempts
    half_width = max(7.5, 18.0 - attempts_count * 1.1)
    attributions.sort(key=lambda a: abs(a.impact_points), reverse=True)
    return round(pred, 1), round(pass_prob, 1), round(half_width, 1), attributions


def train_or_refresh_models(db: Session) -> RetrainResponse:
    """
    Train scikit-learn Ridge regressor (next-exam score) and LogisticRegression
    classifier (pass >= 70%) on real causal PostgreSQL feature rows.
    Persists JSON-safe parameters + TimeSeriesSplit evaluation metrics.
    """
    samples = build_training_dataset(db)
    n_samples = len(samples)

    if n_samples < MIN_SAMPLES_FOR_GLOBAL_ML:
        diag = MLModelDiagnostics(
            model_mode="personal_trajectory" if n_samples > 0 else "cold_start",
            model_name="Online Personal Trajectory (Ridge Prior)",
            training_samples=n_samples,
            student_attempts_count=n_samples,
            min_samples_for_global_ml=MIN_SAMPLES_FOR_GLOBAL_ML,
            status_note=(
                f"Collected {n_samples}/{MIN_SAMPLES_FOR_GLOBAL_ML} real graded attempts "
                "required to fit cross-student scikit-learn Ridge & LogisticRegression models."
            ),
        )
        return RetrainResponse(
            trained=False,
            message=diag.status_note,
            diagnostics=diag,
        )

    X = np.array([s.features for s in samples], dtype=np.float64)
    y_score = np.array([s.target_score for s in samples], dtype=np.float64)
    y_pass = np.array([s.target_pass for s in samples], dtype=np.int64)

    n_splits = min(5, max(2, n_samples // 4))
    tscv = TimeSeriesSplit(n_splits=n_splits)

    oof_preds: list[float] = []
    oof_true: list[float] = []
    oof_pass_preds: list[int] = []
    oof_pass_true: list[int] = []

    for train_idx, test_idx in tscv.split(X):
        reg_pipe = Pipeline([("scaler", StandardScaler()), ("ridge", Ridge(alpha=2.0))])
        reg_pipe.fit(X[train_idx], y_score[train_idx])
        preds = np.clip(reg_pipe.predict(X[test_idx]), 0.0, 100.0)
        oof_preds.extend(preds.tolist())
        oof_true.extend(y_score[test_idx].tolist())

        if len(set(y_pass[train_idx].tolist())) >= 2:
            clf_pipe = Pipeline(
                [("scaler", StandardScaler()), ("clf", LogisticRegression(alpha=1.0, max_iter=500))]
            )
            clf_pipe.fit(X[train_idx], y_pass[train_idx])
            oof_pass_preds.extend(clf_pipe.predict(X[test_idx]).tolist())
            oof_pass_true.extend(y_pass[test_idx].tolist())

    mae = round(float(mean_absolute_error(oof_true, oof_preds)), 2) if oof_true else None
    rmse = (
        round(float(math.sqrt(mean_squared_error(oof_true, oof_preds))), 2)
        if oof_true
        else None
    )
    r2 = round(float(r2_score(oof_true, oof_preds)), 3) if len(oof_true) >= 4 else None
    clf_acc = (
        round(float(accuracy_score(oof_pass_true, oof_pass_preds)) * 100.0, 1)
        if oof_pass_true
        else None
    )
    residual_std = (
        float(np.std(np.array(oof_true) - np.array(oof_preds)))
        if len(oof_true) >= 3
        else 10.0
    )

    # Fit final production models on all real rows
    final_scaler = StandardScaler().fit(X)
    X_scaled = final_scaler.transform(X)

    final_reg = Ridge(alpha=2.0).fit(X_scaled, y_score)
    reg_coef = [round(float(c), 6) for c in final_reg.coef_.tolist()]
    reg_intercept = round(float(final_reg.intercept_), 6)

    clf_coef: list[float] = []
    clf_intercept = 0.0
    if len(set(y_pass.tolist())) >= 2:
        final_clf = LogisticRegression(alpha=1.0, max_iter=500).fit(X_scaled, y_pass)
        clf_coef = [round(float(c), 6) for c in final_clf.coef_[0].tolist()]
        clf_intercept = round(float(final_clf.intercept_[0]), 6)

    feature_weights = {
        FEATURE_NAMES[i]: reg_coef[i] for i in range(len(FEATURE_NAMES))
    }
    now = datetime.now(UTC)

    snapshot = db.scalar(
        select(MLModelSnapshot).where(MLModelSnapshot.model_key == GLOBAL_MODEL_KEY)
    )
    if snapshot is None:
        snapshot = MLModelSnapshot(
            model_key=GLOBAL_MODEL_KEY,
            model_type="sklearn_ridge_logistic_hybrid",
            training_samples=n_samples,
            mae_score=mae,
            rmse_score=rmse,
            r2_score=r2,
            classification_accuracy=clf_acc,
            residual_std=round(residual_std, 3),
            feature_names_json=FEATURE_NAMES,
            feature_weights_json=feature_weights,
            scaler_stats_json={
                "mean": [round(float(m), 6) for m in final_scaler.mean_.tolist()],
                "scale": [round(float(s), 6) for s in final_scaler.scale_.tolist()],
            },
            model_params_json={
                "reg_coef": reg_coef,
                "reg_intercept": reg_intercept,
                "clf_coef": clf_coef,
                "clf_intercept": clf_intercept,
            },
            trained_at=now,
        )
        db.add(snapshot)
    else:
        snapshot.training_samples = n_samples
        snapshot.mae_score = mae
        snapshot.rmse_score = rmse
        snapshot.r2_score = r2
        snapshot.classification_accuracy = clf_acc
        snapshot.residual_std = round(residual_std, 3)
        snapshot.feature_names_json = FEATURE_NAMES
        snapshot.feature_weights_json = feature_weights
        snapshot.scaler_stats_json = {
            "mean": [round(float(m), 6) for m in final_scaler.mean_.tolist()],
            "scale": [round(float(s), 6) for s in final_scaler.scale_.tolist()],
        }
        snapshot.model_params_json = {
            "reg_coef": reg_coef,
            "reg_intercept": reg_intercept,
            "clf_coef": clf_coef,
            "clf_intercept": clf_intercept,
        }
        snapshot.trained_at = now

    db.commit()

    diag = MLModelDiagnostics(
        model_mode="sklearn_hybrid",
        model_name="scikit-learn Ridge + LogisticRegression",
        training_samples=n_samples,
        student_attempts_count=n_samples,
        min_samples_for_global_ml=MIN_SAMPLES_FOR_GLOBAL_ML,
        validation_mae=mae,
        validation_rmse=rmse,
        validation_r2=r2,
        classification_accuracy=clf_acc,
        trained_at=now,
        status_note=(
            f"Trained on {n_samples} real assessment attempts using "
            f"{n_splits}-fold TimeSeriesSplit cross-validation."
        ),
    )
    return RetrainResponse(
        trained=True,
        message="Successfully trained global scikit-learn performance models.",
        diagnostics=diag,
    )


def _load_latest_global_model(db: Session) -> MLModelSnapshot | None:
    snap = db.scalar(
        select(MLModelSnapshot).where(MLModelSnapshot.model_key == GLOBAL_MODEL_KEY)
    )
    if snap and snap.training_samples >= MIN_SAMPLES_FOR_GLOBAL_ML:
        return snap
    return None


def predict_student_performance(
    db: Session,
    *,
    user_id: uuid.UUID,
    course_id: uuid.UUID | None = None,
) -> PerformancePredictionResponse:
    """Compute overall & per-course ML performance predictions, intervals, and trajectory."""
    now = datetime.now(UTC)
    courses = list_accessible_courses(db, user_id)
    bkt_course_map = get_course_mastery_averages(db, user_id=user_id)
    global_model = _load_latest_global_model(db)

    feats, attempts_count, history = extract_live_features_for_user(
        db,
        user_id=user_id,
        course_id=course_id,
        as_of=now,
        bkt_course_mastery_map=bkt_course_map,
    )

    readiness_baseline = round(
        (
            0.35 * feats["mean_concept_mastery"]
            + 0.25 * feats["flashcard_retention_ratio"]
            + 0.20 * feats["task_completion_rate"]
            + 0.20 * feats["study_consistency_14d"]
        )
        * 100.0,
        1,
    )

    if attempts_count == 0:
        pred_score = None
        low_b = None
        high_b = None
        pass_prob = None
        risk: RiskLevel = "insufficient_data"
        attributions: list[FeatureAttributionItem] = []
        diagnostics = MLModelDiagnostics(
            model_mode="cold_start",
            model_name="Cold-Start Readiness Baseline",
            training_samples=global_model.training_samples if global_model else 0,
            student_attempts_count=0,
            min_samples_for_global_ml=MIN_SAMPLES_FOR_GLOBAL_ML,
            validation_mae=global_model.mae_score if global_model else None,
            validation_rmse=global_model.rmse_score if global_model else None,
            validation_r2=global_model.r2_score if global_model else None,
            classification_accuracy=global_model.classification_accuracy if global_model else None,
            trained_at=global_model.trained_at if global_model else None,
            status_note=(
                "Complete at least one graded assessment to unlock ML score predictions. "
                "Showing readiness baseline from study plan, flashcard, and course activity."
            ),
        )
    elif global_model is not None:
        pred_score, pass_prob, half_w, attributions = _predict_with_json_snapshot(
            global_model, feats
        )
        low_b = round(max(0.0, pred_score - half_w), 1)
        high_b = round(min(100.0, pred_score + half_w), 1)
        risk = _classify_risk(pred_score, pass_prob)
        diagnostics = MLModelDiagnostics(
            model_mode="sklearn_hybrid",
            model_name="scikit-learn Ridge + LogisticRegression",
            training_samples=global_model.training_samples,
            student_attempts_count=attempts_count,
            min_samples_for_global_ml=MIN_SAMPLES_FOR_GLOBAL_ML,
            validation_mae=global_model.mae_score,
            validation_rmse=global_model.rmse_score,
            validation_r2=global_model.r2_score,
            classification_accuracy=global_model.classification_accuracy,
            trained_at=global_model.trained_at,
            status_note=(
                f"Active scikit-learn prediction trained on {global_model.training_samples} "
                "real assessment attempts (TimeSeriesSplit validated)."
            ),
        )
    else:
        pred_score, pass_prob, half_w, attributions = _predict_personal_trajectory(
            feats, attempts_count
        )
        low_b = round(max(0.0, pred_score - half_w), 1)
        high_b = round(min(100.0, pred_score + half_w), 1)
        risk = _classify_risk(pred_score, pass_prob)
        diagnostics = MLModelDiagnostics(
            model_mode="personal_trajectory",
            model_name="Online Personal Trajectory (Ridge Prior)",
            training_samples=attempts_count,
            student_attempts_count=attempts_count,
            min_samples_for_global_ml=MIN_SAMPLES_FOR_GLOBAL_ML,
            status_note=(
                f"Using personalized trajectory prior ({attempts_count} attempt"
                f"{'s' if attempts_count != 1 else ''}). Global scikit-learn model "
                f"activates automatically once {MIN_SAMPLES_FOR_GLOBAL_ML}+ real attempts exist."
            ),
        )

    # Per-course predictions
    course_predictions: list[CoursePredictionItem] = []
    for c in courses:
        if course_id is not None and c.id != course_id:
            continue
        c_feats, c_count, _c_hist = extract_live_features_for_user(
            db,
            user_id=user_id,
            course_id=c.id,
            as_of=now,
            bkt_course_mastery_map=bkt_course_map,
        )
        if c_count == 0:
            c_pred, c_low, c_high, c_pass = None, None, None, None
            c_risk: RiskLevel = "insufficient_data"
        elif global_model is not None:
            c_pred, c_pass, c_hw, _ = _predict_with_json_snapshot(global_model, c_feats)
            c_low = round(max(0.0, c_pred - c_hw), 1)
            c_high = round(min(100.0, c_pred + c_hw), 1)
            c_risk = _classify_risk(c_pred, c_pass)
        else:
            c_pred, c_pass, c_hw, _ = _predict_personal_trajectory(c_feats, c_count)
            c_low = round(max(0.0, c_pred - c_hw), 1)
            c_high = round(min(100.0, c_pred + c_hw), 1)
            c_risk = _classify_risk(c_pred, c_pass)

        course_predictions.append(
            CoursePredictionItem(
                course_id=c.id,
                course_code=c.code,
                course_title=c.title,
                predicted_score_percent=c_pred,
                lower_bound_percent=c_low,
                upper_bound_percent=c_high,
                pass_probability_percent=c_pass,
                risk_level=c_risk,
                mean_concept_mastery_percent=round(c_feats["mean_concept_mastery"] * 100.0, 1),
                attempts_count=c_count,
                prior_avg_score_percent=round(c_feats["prior_avg_score"] * 100.0, 1)
                if c_count > 0
                else None,
                score_velocity=round(c_feats["score_velocity"] * 100.0, 1),
                flashcard_retention_percent=round(
                    c_feats["flashcard_retention_ratio"] * 100.0, 1
                ),
                task_completion_percent=round(c_feats["task_completion_rate"] * 100.0, 1),
                recommended_difficulty=recommended_difficulty_for_mastery(
                    c_feats["mean_concept_mastery"]
                ),
            )
        )

    # Historical + forecast trajectory points for Recharts ComposedChart
    trajectory: list[ScoreTrajectoryPoint] = []
    for idx, (ts, score, c_code) in enumerate(history[-12:]):
        trajectory.append(
            ScoreTrajectoryPoint(
                label=f"#{idx + 1} {ts.strftime('%b %d')}",
                timestamp=ts,
                course_code=c_code,
                actual_score=round(score, 1),
                predicted_score=round(score, 1) if idx == len(history[-12:]) - 1 else None,
                is_forecast=False,
            )
        )

    if pred_score is not None and low_b is not None and high_b is not None:
        trajectory.append(
            ScoreTrajectoryPoint(
                label="Next (ML)",
                timestamp=now + timedelta(days=3),
                actual_score=None,
                predicted_score=pred_score,
                lower_bound=low_b,
                upper_bound=high_b,
                is_forecast=True,
            )
        )

    return PerformancePredictionResponse(
        predicted_score_percent=pred_score,
        lower_bound_percent=low_b,
        upper_bound_percent=high_b,
        pass_probability_percent=pass_prob,
        risk_level=risk,
        score_velocity=round(feats["score_velocity"] * 100.0, 1),
        readiness_baseline_percent=readiness_baseline,
        diagnostics=diagnostics,
        feature_attributions=attributions,
        course_predictions=course_predictions,
        trajectory_series=trajectory,
    )


def simulate_performance_change(
    db: Session,
    *,
    user_id: uuid.UUID,
    payload: WhatIfSimulationRequest,
) -> WhatIfSimulationResponse:
    """Recompute predicted score under hypothetical study habit & mastery improvements."""
    bkt_course_map = get_course_mastery_averages(db, user_id=user_id)
    global_model = _load_latest_global_model(db)

    base_feats, attempts_count, _ = extract_live_features_for_user(
        db,
        user_id=user_id,
        course_id=payload.course_id,
        difficulty=payload.assessment_difficulty,
        bkt_course_mastery_map=bkt_course_map,
    )

    sim_feats: dict[str, Any] = dict(base_feats)
    sim_feats["study_consistency_14d"] = payload.target_consistency_days_14d / 14.0
    sim_feats["task_completion_rate"] = payload.target_task_completion_percent / 100.0
    sim_feats["flashcard_retention_ratio"] = payload.target_flashcard_retention_percent / 100.0
    sim_feats["mean_concept_mastery"] = payload.target_concept_mastery_percent / 100.0
    sim_feats["difficulty_numeric"] = DIFFICULTY_TO_NUMERIC.get(
        payload.assessment_difficulty, 0.55
    )

    if global_model is not None:
        base_score, base_pass, _, _ = _predict_with_json_snapshot(global_model, base_feats)
        sim_score, sim_pass, _, sim_attr = _predict_with_json_snapshot(global_model, sim_feats)
        mode = "sklearn_hybrid"
    else:
        base_score, base_pass, _, _ = _predict_personal_trajectory(
            base_feats, max(1, attempts_count)
        )
        sim_score, sim_pass, _, sim_attr = _predict_personal_trajectory(
            sim_feats, max(1, attempts_count)
        )
        mode = "personal_trajectory" if attempts_count > 0 else "cold_start"

    reported_base = base_score if attempts_count > 0 else None
    reported_base_pass = base_pass if attempts_count > 0 else None
    delta = round(sim_score - base_score, 1)

    return WhatIfSimulationResponse(
        baseline_score_percent=reported_base,
        simulated_score_percent=sim_score,
        delta_points=delta,
        baseline_pass_probability_percent=reported_base_pass,
        simulated_pass_probability_percent=sim_pass,
        model_mode=mode,  # type: ignore[arg-type]
        feature_changes=sim_attr[:6],
    )
