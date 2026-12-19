import uuid
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.db.session import SessionLocal
from app.main import app
from app.models.assessment import (
    Assessment,
    AssessmentAttempt,
    AssessmentQuestion,
    AssessmentResponseItem,
)
from app.models.ml import ConceptMasterySnapshot, ConceptMasteryState
from app.models.user import User


@pytest.mark.integration
def test_live_ml_bkt_prediction_simulation_and_isolation() -> None:
    """
    Live Neon PostgreSQL integration test for the Adaptive Learning ML Engine:
    - Cold-start safety (0 attempts -> insufficient_data, no fake prediction)
    - Real persisted assessments & flashcard reviews populate BKT states & snapshots
    - GET /api/v1/ml/overview returns prediction, trajectory, BKT timeline & adaptive path
    - POST /api/v1/ml/simulate computes real delta for improved study inputs
    - POST /api/v1/ml/retrain executes safely against live DB
    - Cross-user course filter isolation returns 403
    """
    suffix = uuid.uuid4().hex[:8]
    email_a = f"ml_student_{suffix}@university.edu"
    email_b = f"ml_other_{suffix}@university.edu"
    password = "StrongMlPassword!2026"

    client_a = TestClient(app)
    client_b = TestClient(app)

    try:
        reg_a = client_a.post(
            "/api/v1/auth/register",
            json={"email": email_a, "full_name": "Grace Hopper", "password": password},
        )
        assert reg_a.status_code == 201
        csrf_a = reg_a.json()["csrf_token"]
        user_a_id = uuid.UUID(reg_a.json()["user"]["id"])

        reg_b = client_b.post(
            "/api/v1/auth/register",
            json={"email": email_b, "full_name": "Outsider Student", "password": password},
        )
        assert reg_b.status_code == 201

        course_res = client_a.post(
            "/api/v1/courses",
            headers={"X-CSRF-Token": csrf_a},
            json={"title": "Compiler Design", "code": "CS 530"},
        )
        assert course_res.status_code == 201
        course_id = uuid.UUID(course_res.json()["id"])

        # 1. Cold-start state (0 graded attempts -> honest insufficient_data)
        cold = client_a.get("/api/v1/ml/overview")
        assert cold.status_code == 200
        cold_pred = cold.json()["prediction"]
        assert cold_pred["risk_level"] == "insufficient_data"
        assert cold_pred["predicted_score_percent"] is None

        # 2. Seed two chronological graded attempts directly in Neon for Student A
        base_ts = datetime.now(UTC) - timedelta(days=5)
        with SessionLocal() as db:
            assmt = Assessment(
                user_id=user_a_id,
                course_id=course_id,
                title="Parsing Midterm Practice",
                topic="Parsing",
                difficulty="medium",
                assessment_mode="practice",
                question_types_json=["mcq"],
                time_limit_minutes=15,
                question_count=2,
            )
            db.add(assmt)
            db.flush()

            q1 = AssessmentQuestion(
                assessment_id=assmt.id,
                question_index=0,
                question_type="mcq",
                topic="LR Parsing",
                difficulty="hard",
                prompt="What does LR(1) stand for?",
                options_json=["Left-to-right, Rightmost", "Left-to-left"],
                correct_answer="Left-to-right, Rightmost",
                explanation="Standard parser definition.",
            )
            q2 = AssessmentQuestion(
                assessment_id=assmt.id,
                question_index=1,
                question_type="mcq",
                topic="Lexical Analysis",
                difficulty="easy",
                prompt="Which automaton executes regex tokens?",
                options_json=["DFA", "Turing Machine"],
                correct_answer="DFA",
                explanation="DFAs run lexical scanning in linear time.",
            )
            db.add_all([q1, q2])
            db.flush()

            att1 = AssessmentAttempt(
                assessment_id=assmt.id,
                user_id=user_a_id,
                status="SUBMITTED",
                started_at=base_ts,
                submitted_at=base_ts + timedelta(minutes=8),
                duration_seconds=480,
                score_percent=50.0,
                points_earned=1.0,
                points_possible=2.0,
            )
            att2 = AssessmentAttempt(
                assessment_id=assmt.id,
                user_id=user_a_id,
                status="SUBMITTED",
                started_at=base_ts + timedelta(days=3),
                submitted_at=base_ts + timedelta(days=3, minutes=6),
                duration_seconds=360,
                score_percent=100.0,
                points_earned=2.0,
                points_possible=2.0,
            )
            db.add_all([att1, att2])
            db.flush()

            db.add_all(
                [
                    AssessmentResponseItem(
                        attempt_id=att1.id,
                        question_id=q1.id,
                        student_answer="Left-to-left",
                        is_correct=False,
                        score_awarded=0.0,
                        grading_method="exact_match",
                    ),
                    AssessmentResponseItem(
                        attempt_id=att1.id,
                        question_id=q2.id,
                        student_answer="DFA",
                        is_correct=True,
                        score_awarded=1.0,
                        grading_method="exact_match",
                    ),
                    AssessmentResponseItem(
                        attempt_id=att2.id,
                        question_id=q1.id,
                        student_answer="Left-to-right, Rightmost",
                        is_correct=True,
                        score_awarded=1.0,
                        grading_method="exact_match",
                    ),
                    AssessmentResponseItem(
                        attempt_id=att2.id,
                        question_id=q2.id,
                        student_answer="DFA",
                        is_correct=True,
                        score_awarded=1.0,
                        grading_method="exact_match",
                    ),
                ]
            )
            db.commit()

        # 3. GET /api/v1/ml/overview triggers idempotent BKT backfill & computes predictions
        ml_res = client_a.get("/api/v1/ml/overview")
        assert ml_res.status_code == 200
        body = ml_res.json()

        pred = body["prediction"]
        assert pred["predicted_score_percent"] is not None
        assert 0.0 <= pred["predicted_score_percent"] <= 100.0
        assert pred["lower_bound_percent"] <= pred["predicted_score_percent"] <= pred["upper_bound_percent"]
        assert len(pred["trajectory_series"]) >= 3  # 2 real + 1 ML forecast
        assert any(pt["is_forecast"] for pt in pred["trajectory_series"])

        kt = body["knowledge_tracing"]
        assert kt["tracked_topics_count"] == 2
        assert len(kt["timeline"]) == 4  # 2 attempts x 2 questions
        lr_item = next(c for c in kt["concepts"] if c["topic"] == "LR Parsing")
        lex_item = next(c for c in kt["concepts"] if c["topic"] == "Lexical Analysis")
        assert lex_item["mastery_probability"] > lr_item["mastery_probability"]

        assert len(body["adaptive_path"]) >= 1

        # Verify persisted DB rows exist
        with SessionLocal() as db:
            db_states = db.scalars(
                select(ConceptMasteryState).where(ConceptMasteryState.user_id == user_a_id)
            ).all()
            db_snaps = db.scalars(
                select(ConceptMasterySnapshot).where(ConceptMasterySnapshot.user_id == user_a_id)
            ).all()
            assert len(db_states) == 2
            assert len(db_snaps) == 4

        # 4. What-If simulation delta check
        sim_low = client_a.post(
            "/api/v1/ml/simulate",
            headers={"X-CSRF-Token": csrf_a},
            json={
                "course_id": str(course_id),
                "target_consistency_days_14d": 1,
                "target_task_completion_percent": 15.0,
                "target_flashcard_retention_percent": 30.0,
                "target_concept_mastery_percent": 30.0,
                "assessment_difficulty": "hard",
            },
        )
        sim_high = client_a.post(
            "/api/v1/ml/simulate",
            headers={"X-CSRF-Token": csrf_a},
            json={
                "course_id": str(course_id),
                "target_consistency_days_14d": 13,
                "target_task_completion_percent": 95.0,
                "target_flashcard_retention_percent": 95.0,
                "target_concept_mastery_percent": 92.0,
                "assessment_difficulty": "easy",
            },
        )
        assert sim_low.status_code == 200
        assert sim_high.status_code == 200
        assert sim_high.json()["simulated_score_percent"] > sim_low.json()["simulated_score_percent"]

        # 5. Retrain endpoint executes cleanly
        retrain_res = client_a.post("/api/v1/ml/retrain", headers={"X-CSRF-Token": csrf_a})
        assert retrain_res.status_code == 200
        assert "diagnostics" in retrain_res.json()

        # 6. Cross-user isolation
        assert client_b.get(f"/api/v1/ml/overview?course_id={course_id}").status_code == 403
        assert client_b.get(f"/api/v1/ml/knowledge-tracing?course_id={course_id}").status_code == 403
    finally:
        with SessionLocal() as cleanup_db:
            for em in (email_a, email_b):
                user = cleanup_db.scalar(select(User).where(User.email == em))
                if user is not None:
                    cleanup_db.delete(user)
            cleanup_db.commit()
