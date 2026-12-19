import math
import uuid
from collections import defaultdict
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.assessment import (
    Assessment,
    AssessmentAttempt,
    AssessmentQuestion,
    AssessmentResponseItem,
)
from app.models.course import Course, Enrollment
from app.models.learning import Flashcard, FlashcardReviewLog, StudyTask
from app.models.tutor import TutorConversation, TutorMessage
from app.services.knowledge_tracing_service import (
    DEFAULT_BKT_PRIOR,
    bkt_update_step,
    compute_decayed_mastery,
    normalize_topic_key,
)

FEATURE_NAMES: list[str] = [
    "prior_avg_score",
    "prior_ewma_score",
    "score_velocity",
    "mean_concept_mastery",
    "flashcard_retention_ratio",
    "task_completion_rate",
    "study_consistency_14d",
    "tutor_engagement_norm",
    "difficulty_numeric",
]

FEATURE_LABELS: dict[str, str] = {
    "prior_avg_score": "Historical Score Average",
    "prior_ewma_score": "Recent Form (EWMA)",
    "score_velocity": "Score Momentum Trend",
    "mean_concept_mastery": "BKT Concept Mastery",
    "flashcard_retention_ratio": "FSRS Flashcard Retention",
    "task_completion_rate": "Study Plan Adherence",
    "study_consistency_14d": "14-Day Study Consistency",
    "tutor_engagement_norm": "AI Tutor Engagement",
    "difficulty_numeric": "Assessment Difficulty",
}

DIFFICULTY_TO_NUMERIC: dict[str, float] = {
    "easy": 0.25,
    "medium": 0.55,
    "hard": 0.85,
    "mixed": 0.60,
}


@dataclass(frozen=True)
class TrainingSample:
    user_id: uuid.UUID
    course_id: uuid.UUID
    submitted_at: datetime
    features: list[float]
    target_score: float
    target_pass: int


def compute_ewma(scores_norm: list[float], alpha: float = 0.45) -> float:
    """Exponentially weighted moving average over normalized scores (0..1)."""
    if not scores_norm:
        return 0.60
    ewma = scores_norm[0]
    for s in scores_norm[1:]:
        ewma = alpha * s + (1.0 - alpha) * ewma
    return max(0.0, min(1.0, ewma))


def compute_velocity(scores_norm: list[float]) -> float:
    """
    Linear slope over the last up to 5 normalized scores (0..1).
    Returns delta per attempt clamped to [-0.5, 0.5].
    """
    window = scores_norm[-5:]
    n = len(window)
    if n < 2:
        return 0.0
    xs = list(range(n))
    mean_x = sum(xs) / n
    mean_y = sum(window) / n
    num = sum((x - mean_x) * (y - mean_y) for x, y in zip(xs, window, strict=True))
    den = sum((x - mean_x) ** 2 for x in xs)
    if den == 0:
        return 0.0
    return max(-0.5, min(0.5, num / den))


def estimate_fsrs_retrievability(
    *,
    stability_days: float | None,
    last_reviewed_at: datetime | None,
    due_at: datetime | None,
    as_of: datetime,
) -> float:
    """Approximate current recall probability R in [0, 1] from FSRS card metadata."""
    if last_reviewed_at is None:
        return 0.45
    elapsed_days = max(0.0, (as_of - last_reviewed_at).total_seconds() / 86400.0)
    if stability_days is not None and stability_days > 0:
        # Simplified FSRS power-law retrievability approximation
        return max(0.05, min(1.0, (1.0 + elapsed_days / (9.0 * stability_days)) ** -1.0))
    if due_at is not None and due_at >= as_of:
        return 0.85
    return max(0.15, min(0.85, math.exp(-0.08 * elapsed_days)))


def extract_live_features_for_user(
    db: Session,
    *,
    user_id: uuid.UUID,
    course_id: uuid.UUID | None = None,
    difficulty: str = "medium",
    as_of: datetime | None = None,
    bkt_course_mastery_map: dict[uuid.UUID, float] | None = None,
) -> tuple[dict[str, float], int, list[tuple[datetime, float, str]]]:
    """
    Extract current point-in-time feature dictionary for a student (optionally scoped
    to one course). Also returns prior attempt count and chronological score history.
    """
    now = as_of or datetime.now(UTC)
    window_14d = now - timedelta(days=14)

    # 1. Submitted assessments (chronological)
    assmt_stmt = (
        select(AssessmentAttempt, Assessment.course_id, Course.code)
        .join(Assessment, Assessment.id == AssessmentAttempt.assessment_id)
        .join(Course, Course.id == Assessment.course_id)
        .where(
            AssessmentAttempt.user_id == user_id,
            AssessmentAttempt.status.in_(["SUBMITTED", "TIMED_OUT"]),
            AssessmentAttempt.submitted_at.is_not(None),
            AssessmentAttempt.score_percent.is_not(None),
        )
        .order_by(AssessmentAttempt.submitted_at.asc())
    )
    if course_id is not None:
        assmt_stmt = assmt_stmt.where(Assessment.course_id == course_id)
    att_rows = db.execute(assmt_stmt).all()

    history_tuples: list[tuple[datetime, float, str]] = [
        (att.submitted_at, float(att.score_percent), c_code)
        for att, _cid, c_code in att_rows
        if att.submitted_at is not None and att.score_percent is not None
    ]
    scores_norm = [score / 100.0 for _, score, _ in history_tuples]

    prior_avg = sum(scores_norm) / len(scores_norm) if scores_norm else 0.60
    prior_ewma = compute_ewma(scores_norm)
    velocity = compute_velocity(scores_norm)

    # 2. Concept mastery (decayed BKT average)
    if bkt_course_mastery_map:
        if course_id is not None:
            mean_mastery = bkt_course_mastery_map.get(course_id, prior_avg if scores_norm else DEFAULT_BKT_PRIOR)
        else:
            vals = list(bkt_course_mastery_map.values())
            mean_mastery = sum(vals) / len(vals) if vals else (prior_avg if scores_norm else DEFAULT_BKT_PRIOR)
    else:
        mean_mastery = prior_avg if scores_norm else DEFAULT_BKT_PRIOR

    # 3. Flashcard retention ratio
    fc_stmt = select(Flashcard).where(Flashcard.user_id == user_id)
    if course_id is not None:
        fc_stmt = fc_stmt.where(Flashcard.course_id == course_id)
    cards = list(db.scalars(fc_stmt).all())
    if cards:
        retrievabilities: list[float] = []
        for fc in cards:
            fsrs_state = fc.fsrs_state_json or {}
            stab = (
                float(fsrs_state["stability"])
                if isinstance(fsrs_state, dict) and fsrs_state.get("stability") is not None
                else None
            )
            retrievabilities.append(
                estimate_fsrs_retrievability(
                    stability_days=stab,
                    last_reviewed_at=fc.last_reviewed_at,
                    due_at=fc.due_at,
                    as_of=now,
                )
            )
        fc_retention = sum(retrievabilities) / len(retrievabilities)
    else:
        fc_retention = 0.55  # neutral baseline when no cards exist yet

    # 4. Study planner task completion rate
    task_stmt = select(StudyTask).where(StudyTask.user_id == user_id)
    if course_id is not None:
        task_stmt = task_stmt.where(StudyTask.course_id == course_id)
    tasks = list(db.scalars(task_stmt).all())
    if tasks:
        completed = sum(1 for t in tasks if t.status == "COMPLETED")
        task_rate = completed / len(tasks)
    else:
        task_rate = 0.50

    # 5. Tutor engagement (log-normalized count in recent 14 days)
    tutor_stmt = (
        select(TutorMessage.created_at)
        .join(TutorConversation, TutorConversation.id == TutorMessage.conversation_id)
        .where(
            TutorConversation.user_id == user_id,
            TutorMessage.role == "user",
            TutorMessage.created_at >= window_14d,
        )
    )
    if course_id is not None:
        tutor_stmt = tutor_stmt.where(TutorConversation.course_id == course_id)
    tutor_dates = list(db.scalars(tutor_stmt).all())
    tutor_eng = min(1.0, math.log1p(len(tutor_dates)) / math.log1p(15))

    # 6. 14-day study consistency (unique active days across exams, cards, tasks, tutor)
    active_days: set[str] = set()
    for ts, _, _ in history_tuples:
        if ts >= window_14d:
            active_days.add(ts.astimezone(UTC).date().isoformat())
    for t in tasks:
        if t.completed_at and t.completed_at >= window_14d:
            active_days.add(t.completed_at.astimezone(UTC).date().isoformat())
    rev_dates = db.scalars(
        select(FlashcardReviewLog.reviewed_at).where(
            FlashcardReviewLog.user_id == user_id,
            FlashcardReviewLog.reviewed_at >= window_14d,
        )
    ).all()
    for r_ts in rev_dates:
        active_days.add(r_ts.astimezone(UTC).date().isoformat())
    for t_ts in tutor_dates:
        active_days.add(t_ts.astimezone(UTC).date().isoformat())

    consistency_14d = min(1.0, len(active_days) / 14.0)
    diff_num = DIFFICULTY_TO_NUMERIC.get(difficulty.lower(), 0.55)

    feature_dict = {
        "prior_avg_score": round(prior_avg, 4),
        "prior_ewma_score": round(prior_ewma, 4),
        "score_velocity": round(velocity, 4),
        "mean_concept_mastery": round(mean_mastery, 4),
        "flashcard_retention_ratio": round(fc_retention, 4),
        "task_completion_rate": round(task_rate, 4),
        "study_consistency_14d": round(consistency_14d, 4),
        "tutor_engagement_norm": round(tutor_eng, 4),
        "difficulty_numeric": round(diff_num, 4),
    }
    return feature_dict, len(history_tuples), history_tuples


def build_training_dataset(db: Session) -> list[TrainingSample]:
    """
    Construct a strictly leak-free chronological dataset across all real submitted
    attempts in PostgreSQL. For each attempt at time T, features are computed ONLY
    from events that occurred strictly before T.
    """
    attempts = list(
        db.execute(
            select(
                AssessmentAttempt.id,
                AssessmentAttempt.user_id,
                AssessmentAttempt.submitted_at,
                AssessmentAttempt.score_percent,
                Assessment.course_id,
                Assessment.difficulty,
            )
            .join(Assessment, Assessment.id == AssessmentAttempt.assessment_id)
            .where(
                AssessmentAttempt.status.in_(["SUBMITTED", "TIMED_OUT"]),
                AssessmentAttempt.submitted_at.is_not(None),
                AssessmentAttempt.score_percent.is_not(None),
            )
            .order_by(AssessmentAttempt.submitted_at.asc())
        ).all()
    )
    if not attempts:
        return []

    # Preload responses, flashcards, reviews, tasks, tutor prompts grouped by user_id
    user_ids = list({row[1] for row in attempts})

    resp_rows = db.execute(
        select(
            AssessmentAttempt.id,
            AssessmentQuestion.topic,
            AssessmentResponseItem.score_awarded,
        )
        .join(
            AssessmentResponseItem,
            AssessmentResponseItem.attempt_id == AssessmentAttempt.id,
        )
        .join(
            AssessmentQuestion,
            AssessmentQuestion.id == AssessmentResponseItem.question_id,
        )
        .where(AssessmentAttempt.user_id.in_(user_ids))
    ).all()
    resp_by_attempt: dict[uuid.UUID, list[tuple[str, float]]] = defaultdict(list)
    for att_id, topic, score_awarded in resp_rows:
        resp_by_attempt[att_id].append((topic, float(score_awarded)))

    tasks_by_user: dict[uuid.UUID, list[StudyTask]] = defaultdict(list)
    for t in db.scalars(select(StudyTask).where(StudyTask.user_id.in_(user_ids))).all():
        tasks_by_user[t.user_id].append(t)

    reviews_by_user: dict[uuid.UUID, list[tuple[datetime, uuid.UUID, int]]] = defaultdict(list)
    rev_rows = db.execute(
        select(
            FlashcardReviewLog.user_id,
            FlashcardReviewLog.reviewed_at,
            Flashcard.course_id,
            FlashcardReviewLog.rating,
        )
        .join(Flashcard, Flashcard.id == FlashcardReviewLog.flashcard_id)
        .where(FlashcardReviewLog.user_id.in_(user_ids))
    ).all()
    for uid, rev_at, cid, rating in rev_rows:
        reviews_by_user[uid].append((rev_at, cid, int(rating)))

    tutor_by_user: dict[uuid.UUID, list[tuple[datetime, uuid.UUID]]] = defaultdict(list)
    tutor_rows = db.execute(
        select(
            TutorConversation.user_id,
            TutorMessage.created_at,
            TutorConversation.course_id,
        )
        .join(TutorConversation, TutorConversation.id == TutorMessage.conversation_id)
        .where(
            TutorConversation.user_id.in_(user_ids),
            TutorMessage.role == "user",
        )
    ).all()
    for uid, msg_at, cid in tutor_rows:
        tutor_by_user[uid].append((msg_at, cid))

    # Incremental per-user state simulation (strictly causal)
    prior_scores: dict[tuple[uuid.UUID, uuid.UUID], list[float]] = defaultdict(list)
    bkt_states: dict[tuple[uuid.UUID, uuid.UUID], dict[str, tuple[float, int, datetime]]] = defaultdict(dict)
    samples: list[TrainingSample] = []

    for att_id, uid, sub_at, score_pct, cid, difficulty in attempts:
        if sub_at is None or score_pct is None:
            continue
        key = (uid, cid)
        hist = prior_scores[key]

        # Only use attempts with at least one prior signal OR include course context honestly
        if hist:
            prior_avg = sum(hist) / len(hist)
            prior_ewma = compute_ewma(hist)
            velocity = compute_velocity(hist)
        else:
            # Global baseline prior when predicting a student's very first attempt in a course
            prior_avg = 0.60
            prior_ewma = 0.60
            velocity = 0.0

        topic_map = bkt_states[key]
        if topic_map:
            decayed_vals = [
                compute_decayed_mastery(
                    prob,
                    days_elapsed=max(0.0, (sub_at - last_dt).total_seconds() / 86400.0),
                    evidence_count=ev_cnt,
                )
                for prob, ev_cnt, last_dt in topic_map.values()
            ]
            mean_mastery = sum(decayed_vals) / len(decayed_vals)
        else:
            mean_mastery = DEFAULT_BKT_PRIOR

        win_14d = sub_at - timedelta(days=14)
        user_tasks = [
            t for t in tasks_by_user[uid]
            if (t.course_id == cid or t.course_id is None) and t.created_at <= sub_at
        ]
        if user_tasks:
            done_before = sum(
                1 for t in user_tasks if t.completed_at is not None and t.completed_at <= sub_at
            )
            task_rate = done_before / len(user_tasks)
        else:
            task_rate = 0.50

        prior_revs = [
            (r_ts, r_val)
            for r_ts, r_cid, r_val in reviews_by_user[uid]
            if r_cid == cid and r_ts < sub_at
        ]
        if prior_revs:
            good_revs = sum(1 for _, val in prior_revs if val >= 3)
            fc_ret = 0.25 + 0.70 * (good_revs / len(prior_revs))
        else:
            fc_ret = 0.55

        prior_tutor = [
            t_ts for t_ts, t_cid in tutor_by_user[uid] if t_cid == cid and win_14d <= t_ts < sub_at
        ]
        tutor_eng = min(1.0, math.log1p(len(prior_tutor)) / math.log1p(15))

        active_days: set[str] = set()
        for t in user_tasks:
            if t.completed_at and win_14d <= t.completed_at < sub_at:
                active_days.add(t.completed_at.astimezone(UTC).date().isoformat())
        for r_ts, _ in prior_revs:
            if r_ts >= win_14d:
                active_days.add(r_ts.astimezone(UTC).date().isoformat())
        for t_ts in prior_tutor:
            active_days.add(t_ts.astimezone(UTC).date().isoformat())
        consistency = min(1.0, len(active_days) / 14.0)

        diff_num = DIFFICULTY_TO_NUMERIC.get((difficulty or "medium").lower(), 0.55)

        vec = [
            round(prior_avg, 4),
            round(prior_ewma, 4),
            round(velocity, 4),
            round(mean_mastery, 4),
            round(fc_ret, 4),
            round(task_rate, 4),
            round(consistency, 4),
            round(tutor_eng, 4),
            round(diff_num, 4),
        ]
        target = float(score_pct)
        samples.append(
            TrainingSample(
                user_id=uid,
                course_id=cid,
                submitted_at=sub_at,
                features=vec,
                target_score=target,
                target_pass=1 if target >= 70.0 else 0,
            )
        )

        # Advance causal state AFTER recording the sample
        hist.append(target / 100.0)
        for topic, q_score in resp_by_attempt.get(att_id, []):
            t_key = normalize_topic_key(topic or "General")
            prev_p, prev_n, _ = topic_map.get(t_key, (DEFAULT_BKT_PRIOR, 0, sub_at))
            updated_p = bkt_update_step(prev_p, q_score)
            topic_map[t_key] = (updated_p, prev_n + 1, sub_at)

    return samples


def list_accessible_courses(db: Session, user_id: uuid.UUID) -> list[Course]:
    return list(
        db.scalars(
            select(Course)
            .outerjoin(Enrollment, Enrollment.course_id == Course.id)
            .where((Course.owner_id == user_id) | (Enrollment.user_id == user_id))
            .distinct()
            .order_by(Course.created_at.desc())
        ).all()
    )
