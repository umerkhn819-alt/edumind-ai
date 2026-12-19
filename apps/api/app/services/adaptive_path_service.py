import uuid
from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.document import Document
from app.models.learning import Flashcard, StudyTask
from app.schemas.ml import (
    AdaptivePathItem,
    ConceptMasteryItem,
    PerformancePredictionResponse,
)
from app.services.ml_feature_service import list_accessible_courses


def build_adaptive_learning_path(
    db: Session,
    *,
    user_id: uuid.UUID,
    concepts: list[ConceptMasteryItem],
    prediction: PerformancePredictionResponse,
    limit: int = 8,
) -> list[AdaptivePathItem]:
    """
    Rank concrete study actions by Expected Mastery Gain & Urgency Score:
        urgency = 0.45 * mastery_gap + 0.30 * decay_risk + 0.25 * course_score_risk
    Calibrates quiz difficulty automatically using Zone of Proximal Development (ZPD).
    """
    now = datetime.now(UTC)
    today = now.date()
    candidates: list[AdaptivePathItem] = []

    course_risk_map: dict[uuid.UUID, float] = {}
    for cp in prediction.course_predictions:
        if cp.predicted_score_percent is None:
            course_risk_map[cp.course_id] = 0.40
        else:
            course_risk_map[cp.course_id] = max(
                0.0, min(1.0, (85.0 - cp.predicted_score_percent) / 50.0)
            )

    # 1. Concept mastery gap & forgetting decay actions
    for c in concepts:
        mastery_gap = max(0.0, 1.0 - c.decayed_mastery_probability)
        decay_risk = max(0.0, min(1.0, c.decay_delta_percent / 20.0))
        course_risk = course_risk_map.get(c.course_id, 0.35)

        struggle_bonus = min(0.15, c.tutor_struggle_count * 0.04)
        urgency = round(
            min(
                1.0,
                0.45 * mastery_gap + 0.30 * decay_risk + 0.25 * course_risk + struggle_bonus,
            ),
            3,
        )
        expected_gain = round(max(1.5, mastery_gap * 14.0 + decay_risk * 6.0), 1)
        priority = "high" if urgency >= 0.58 else "medium" if urgency >= 0.36 else "low"

        if c.status == "decaying":
            cat = "revision"
            title = f"Refresh decaying concept: {c.topic}"
            rationale = (
                f"Mastery decayed from {c.mastery_percent:.0f}% to "
                f"{c.decayed_mastery_percent:.0f}% over {c.days_since_practiced:.0f} days. "
                f"A {c.recommended_difficulty}-difficulty review restores retention."
            )
            href = f"/exams?course_id={c.course_id}"
            label = f"Practice ({c.recommended_difficulty.title()})"
        elif c.decayed_mastery_probability < 0.55:
            cat = "revision"
            title = f"Strengthen weak concept: {c.topic}"
            rationale = (
                f"BKT mastery is {c.decayed_mastery_percent:.0f}% "
                f"({c.correct_count}/{c.evidence_count} correct"
                + (
                    f", {c.tutor_struggle_count} related tutor queries"
                    if c.tutor_struggle_count > 0
                    else ""
                )
                + f"). Recommended ZPD quiz difficulty: {c.recommended_difficulty}."
            )
            href = f"/tutor?course_id={c.course_id}"
            label = "Review with AI Tutor"
        else:
            cat = "assessment"
            title = f"Level up mastery in {c.topic}"
            rationale = (
                f"Current BKT mastery is {c.decayed_mastery_percent:.0f}%. "
                f"Challenge yourself with {c.recommended_difficulty} scenario questions."
            )
            href = f"/exams?course_id={c.course_id}"
            label = "Take Targeted Quiz"

        candidates.append(
            AdaptivePathItem(
                rank=0,
                urgency_score=urgency,
                expected_gain_points=expected_gain,
                priority=priority,  # type: ignore[arg-type]
                category=cat,  # type: ignore[arg-type]
                title=title,
                rationale=rationale,
                course_id=c.course_id,
                course_code=c.course_code,
                topic=c.topic,
                recommended_difficulty=c.recommended_difficulty,
                action_href=href,
                action_label=label,
                suggested_task_title=f"Revise {c.topic} ({c.recommended_difficulty})",
            )
        )

    # 2. Due FSRS Flashcards burst
    due_rows = db.execute(
        select(Flashcard.course_id, func.count(Flashcard.id))
        .where(Flashcard.user_id == user_id, Flashcard.due_at <= now)
        .group_by(Flashcard.course_id)
    ).all()
    courses_map = {c.id: c for c in list_accessible_courses(db, user_id)}
    for cid, cnt in due_rows:
        if cnt <= 0:
            continue
        course = courses_map.get(cid)
        c_code = course.code if course else "COURSE"
        urgency = round(min(0.95, 0.45 + min(cnt, 10) * 0.045), 3)
        candidates.append(
            AdaptivePathItem(
                rank=0,
                urgency_score=urgency,
                expected_gain_points=round(min(9.5, 2.5 + cnt * 0.6), 1),
                priority="high" if cnt >= 5 else "medium",
                category="flashcards",
                title=f"Clear {cnt} due FSRS flashcard{'s' if cnt != 1 else ''} in {c_code}",
                rationale=(
                    "Reviewing cards right before memory retrievability drops maximizes "
                    "long-term stability and boosts predicted exam readiness."
                ),
                course_id=cid,
                course_code=c_code,
                action_href=f"/flashcards?course_id={cid}&due_only=true",
                action_label="Start FSRS Review",
            )
        )

    # 3. Overdue Study Planner tasks
    overdue = list(
        db.scalars(
            select(StudyTask)
            .where(
                StudyTask.user_id == user_id,
                StudyTask.status != "COMPLETED",
                StudyTask.due_date.is_not(None),
                StudyTask.due_date < today,
            )
            .order_by(StudyTask.due_date.asc())
            .limit(2)
        ).all()
    )
    for task in overdue:
        course = courses_map.get(task.course_id) if task.course_id else None
        candidates.append(
            AdaptivePathItem(
                rank=0,
                urgency_score=0.72,
                expected_gain_points=4.5,
                priority="high",
                category="planner",
                title=f"Complete overdue task: {task.title}",
                rationale=(
                    f"Due on {task.due_date.isoformat() if task.due_date else ''}. "
                    "Improving study plan adherence increases your consistency feature score."
                ),
                course_id=task.course_id,
                course_code=course.code if course else None,
                topic=task.topic,
                action_href="/planner",
                action_label="Open Study Planner",
            )
        )

    # 4. Cold-start baseline diagnostic for courses with indexed docs but zero attempts
    for cp in prediction.course_predictions:
        if cp.attempts_count == 0:
            ready_docs = (
                db.scalar(
                    select(func.count(Document.id)).where(
                        Document.course_id == cp.course_id,
                        Document.processing_status == "COMPLETED",
                    )
                )
                or 0
            )
            if ready_docs > 0:
                candidates.append(
                    AdaptivePathItem(
                        rank=0,
                        urgency_score=0.68,
                        expected_gain_points=8.0,
                        priority="medium",
                        category="assessment",
                        title=f"Unlock ML predictions for {cp.course_code}",
                        rationale=(
                            f"{ready_docs} processed document{'s are' if ready_docs != 1 else ' is'} ready. "
                            "Take one diagnostic quiz to initialize Bayesian Knowledge Tracing."
                        ),
                        course_id=cp.course_id,
                        course_code=cp.course_code,
                        recommended_difficulty="medium",
                        action_href=f"/exams?course_id={cp.course_id}",
                        action_label="Take Diagnostic Quiz",
                        suggested_task_title=f"Take {cp.course_code} diagnostic assessment",
                    )
                )

    candidates.sort(key=lambda item: (item.urgency_score, item.expected_gain_points), reverse=True)
    ranked: list[AdaptivePathItem] = []
    for idx, item in enumerate(candidates[:limit], start=1):
        ranked.append(item.model_copy(update={"rank": idx}))
    return ranked
