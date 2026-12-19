import math
import uuid
from collections import defaultdict
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.assessment import (
    Assessment,
    AssessmentAttempt,
    AssessmentQuestion,
    AssessmentResponseItem,
)
from app.models.course import Course, Enrollment
from app.models.learning import Flashcard, FlashcardReviewLog
from app.models.ml import ConceptMasterySnapshot, ConceptMasteryState
from app.schemas.ml import (
    ConceptMasteryItem,
    ConceptTimelinePoint,
    KnowledgeTracingResponse,
    RecommendedDifficulty,
)

# Default 4-parameter Bayesian Knowledge Tracing (BKT) priors
DEFAULT_BKT_PRIOR = 0.30
DEFAULT_BKT_LEARN = 0.18
DEFAULT_BKT_GUESS = 0.20
DEFAULT_BKT_SLIP = 0.12

# Difficulty-adjusted guess/slip bounds (higher difficulty -> lower guess, slightly higher slip)
_DIFFICULTY_BKT_PARAMS: dict[str, tuple[float, float]] = {
    "easy": (0.28, 0.08),
    "medium": (0.20, 0.12),
    "hard": (0.12, 0.16),
    "mixed": (0.20, 0.12),
}

# FSRS rating (1..4) -> observation score (0..1) and smaller learn weight than full exams
_FSRS_RATING_MAP: dict[int, tuple[float, float]] = {
    1: (0.05, 0.10),  # Again — strong evidence of recall failure
    2: (0.55, 0.12),  # Hard
    3: (0.85, 0.14),  # Good
    4: (1.00, 0.16),  # Easy
}


def normalize_topic_key(topic: str) -> str:
    return " ".join(topic.strip().lower().split())[:255]


def recommended_difficulty_for_mastery(mastery_prob: float) -> RecommendedDifficulty:
    """Zone of Proximal Development (ZPD) difficulty calibration."""
    if mastery_prob < 0.45:
        return "easy"
    if mastery_prob < 0.78:
        return "medium"
    return "hard"


def bkt_update_step(
    prior: float,
    score_awarded: float,
    *,
    p_learn: float = DEFAULT_BKT_LEARN,
    p_guess: float = DEFAULT_BKT_GUESS,
    p_slip: float = DEFAULT_BKT_SLIP,
) -> float:
    """
    Continuous Bayesian Knowledge Tracing posterior update.
    Supports both binary objective answers (0.0/1.0) and partial-credit rubric scores.
    """
    p_l = max(0.01, min(0.99, float(prior)))
    obs = max(0.0, min(1.0, float(score_awarded)))
    p_g = max(0.01, min(0.49, float(p_guess)))
    p_s = max(0.01, min(0.49, float(p_slip)))
    p_t = max(0.01, min(0.60, float(p_learn)))

    # Posterior given correct observation
    num_correct = p_l * (1.0 - p_s)
    den_correct = num_correct + (1.0 - p_l) * p_g
    post_correct = num_correct / den_correct if den_correct > 0 else p_l

    # Posterior given incorrect observation
    num_wrong = p_l * p_s
    den_wrong = num_wrong + (1.0 - p_l) * (1.0 - p_g)
    post_wrong = num_wrong / den_wrong if den_wrong > 0 else p_l

    # Soft mixture for partial credit (exact BKT when obs is 0.0 or 1.0)
    posterior = obs * post_correct + (1.0 - obs) * post_wrong

    # Knowledge transition / learning step
    updated = posterior + (1.0 - posterior) * p_t
    return round(max(0.02, min(0.98, updated)), 4)


def compute_decayed_mastery(
    mastery_prob: float,
    *,
    days_elapsed: float,
    evidence_count: int,
    stability_days: float | None = None,
) -> float:
    """
    Exponential memory forgetting decay modulated by practice evidence and FSRS stability.
    More practiced or higher-stability concepts decay noticeably slower.
    """
    dt = max(0.0, float(days_elapsed))
    if stability_days is not None and stability_days > 0:
        # FSRS stability ~ days for retrievability to drop to ~90%; gentle blend with mastery
        half_life = max(4.0, stability_days * 3.0)
    else:
        # Practice strengthens retention half-life (from ~10 days up to ~60 days)
        half_life = min(60.0, 10.0 + evidence_count * 4.5)
    lam = math.log(2.0) / half_life
    decay_multiplier = math.exp(-lam * dt)
    # Retain a small floor above 0.02 so previously mastered concepts don't vanish overnight
    decayed = max(0.02, mastery_prob * (0.35 + 0.65 * decay_multiplier))
    return round(min(mastery_prob, decayed), 4)


def _compute_confidence(evidence_count: int, tutor_struggle_count: int) -> float:
    """Asymptotic confidence from observation count, slightly tempered by repeated struggles."""
    base = 1.0 - math.exp(-evidence_count / 3.5)
    penalty = min(0.18, tutor_struggle_count * 0.03)
    return round(max(0.10, min(0.96, base - penalty)), 3)


def _get_or_init_state(
    db: Session,
    *,
    user_id: uuid.UUID,
    course_id: uuid.UUID,
    topic: str,
    now: datetime,
) -> ConceptMasteryState:
    key = normalize_topic_key(topic)
    state = db.scalar(
        select(ConceptMasteryState).where(
            ConceptMasteryState.user_id == user_id,
            ConceptMasteryState.course_id == course_id,
            ConceptMasteryState.topic_key == key,
        )
    )
    if state is None:
        state = ConceptMasteryState(
            user_id=user_id,
            course_id=course_id,
            topic_key=key,
            topic=topic.strip()[:255],
            mastery_probability=DEFAULT_BKT_PRIOR,
            bkt_prior=DEFAULT_BKT_PRIOR,
            bkt_learn_rate=DEFAULT_BKT_LEARN,
            bkt_guess=DEFAULT_BKT_GUESS,
            bkt_slip=DEFAULT_BKT_SLIP,
            confidence_score=0.15,
            evidence_count=0,
            correct_count=0,
            tutor_struggle_count=0,
            last_practiced_at=now,
            last_source_event="init",
        )
        db.add(state)
        db.flush()
    return state


def update_mastery_from_assessment(
    db: Session,
    *,
    user_id: uuid.UUID,
    course_id: uuid.UUID,
    graded_items: list[tuple[AssessmentQuestion, AssessmentResponseItem]],
    recorded_at: datetime | None = None,
    commit: bool = True,
) -> list[ConceptMasteryState]:
    """Update BKT mastery states & append snapshots for each graded response item."""
    now = recorded_at or datetime.now(UTC)
    updated_states: list[ConceptMasteryState] = []

    for question, resp in graded_items:
        topic = (question.topic or "General").strip()
        if not topic:
            continue
        state = _get_or_init_state(
            db, user_id=user_id, course_id=course_id, topic=topic, now=now
        )
        p_guess, p_slip = _DIFFICULTY_BKT_PARAMS.get(
            (question.difficulty or "medium").lower(), (DEFAULT_BKT_GUESS, DEFAULT_BKT_SLIP)
        )
        # Apply gentle forgetting decay before incorporating new observation
        days_since = max(0.0, (now - state.last_practiced_at).total_seconds() / 86400.0)
        effective_prior = (
            compute_decayed_mastery(
                state.mastery_probability,
                days_elapsed=days_since,
                evidence_count=state.evidence_count,
                stability_days=state.last_stability_days,
            )
            if state.evidence_count > 0
            else state.mastery_probability
        )
        new_mastery = bkt_update_step(
            effective_prior,
            float(resp.score_awarded),
            p_learn=state.bkt_learn_rate,
            p_guess=p_guess,
            p_slip=p_slip,
        )
        state.mastery_probability = new_mastery
        state.bkt_guess = p_guess
        state.bkt_slip = p_slip
        state.evidence_count += 1
        if resp.is_correct:
            state.correct_count += 1
        state.confidence_score = _compute_confidence(
            state.evidence_count, state.tutor_struggle_count
        )
        state.last_practiced_at = now
        state.last_source_event = "assessment"

        db.add(
            ConceptMasterySnapshot(
                user_id=user_id,
                course_id=course_id,
                topic_key=state.topic_key,
                topic=state.topic,
                mastery_probability=new_mastery,
                decayed_mastery_probability=new_mastery,
                evidence_count=state.evidence_count,
                source_event="assessment",
                recorded_at=now,
            )
        )
        updated_states.append(state)

    if commit:
        db.commit()
    return updated_states


def update_mastery_from_flashcard(
    db: Session,
    *,
    user_id: uuid.UUID,
    course_id: uuid.UUID,
    topic: str,
    rating: int,
    stability_days: float | None = None,
    recorded_at: datetime | None = None,
    commit: bool = True,
) -> ConceptMasteryState:
    """Update BKT state and record snapshot following an FSRS flashcard review."""
    now = recorded_at or datetime.now(UTC)
    obs, learn_rate = _FSRS_RATING_MAP.get(rating, (0.75, 0.14))
    state = _get_or_init_state(
        db, user_id=user_id, course_id=course_id, topic=topic, now=now
    )
    days_since = max(0.0, (now - state.last_practiced_at).total_seconds() / 86400.0)
    effective_prior = (
        compute_decayed_mastery(
            state.mastery_probability,
            days_elapsed=days_since,
            evidence_count=state.evidence_count,
            stability_days=state.last_stability_days,
        )
        if state.evidence_count > 0
        else state.mastery_probability
    )
    # Use a softer update step on flashcards than full exams
    bkt_next = bkt_update_step(
        effective_prior,
        obs,
        p_learn=learn_rate,
        p_guess=0.22,
        p_slip=0.10,
    )
    blended = round(0.55 * effective_prior + 0.45 * bkt_next, 4)

    state.mastery_probability = max(0.02, min(0.98, blended))
    state.evidence_count += 1
    if rating >= 3:
        state.correct_count += 1
    if stability_days is not None and stability_days > 0:
        state.last_stability_days = round(float(stability_days), 2)
    state.confidence_score = _compute_confidence(
        state.evidence_count, state.tutor_struggle_count
    )
    state.last_practiced_at = now
    state.last_source_event = "flashcard_review"

    db.add(
        ConceptMasterySnapshot(
            user_id=user_id,
            course_id=course_id,
            topic_key=state.topic_key,
            topic=state.topic,
            mastery_probability=state.mastery_probability,
            decayed_mastery_probability=state.mastery_probability,
            evidence_count=state.evidence_count,
            source_event="flashcard_review",
            recorded_at=now,
        )
    )
    if commit:
        db.commit()
    return state


def record_tutor_struggle_signal(
    db: Session,
    *,
    user_id: uuid.UUID,
    course_id: uuid.UUID,
    query_text: str,
    recorded_at: datetime | None = None,
) -> list[ConceptMasteryState]:
    """
    When a student asks the AI Tutor about a tracked concept, record a mild struggle/uncertainty
    signal without erasing verified assessment evidence.
    """
    lowered = query_text.lower()
    if len(lowered.strip()) < 4:
        return []
    _ = recorded_at or datetime.now(UTC)
    states = list(
        db.scalars(
            select(ConceptMasteryState).where(
                ConceptMasteryState.user_id == user_id,
                ConceptMasteryState.course_id == course_id,
            )
        ).all()
    )
    matched: list[ConceptMasteryState] = []
    for state in states:
        if len(state.topic_key) >= 3 and state.topic_key in lowered:
            state.tutor_struggle_count += 1
            state.confidence_score = _compute_confidence(
                state.evidence_count, state.tutor_struggle_count
            )
            matched.append(state)
    if matched:
        db.commit()
    return matched


def backfill_user_knowledge_states(db: Session, *, user_id: uuid.UUID) -> int:
    """
    Idempotent replay of historical submitted assessments & flashcard reviews into
    ConceptMasteryState / ConceptMasterySnapshot when a student has no states yet.
    """
    existing = db.scalar(
        select(ConceptMasteryState.id)
        .where(ConceptMasteryState.user_id == user_id)
        .limit(1)
    )
    if existing is not None:
        return 0

    events: list[tuple[datetime, str, object]] = []

    # 1. Historical graded assessment responses
    assmt_rows = db.execute(
        select(
            AssessmentAttempt.submitted_at,
            Assessment.course_id,
            AssessmentQuestion,
            AssessmentResponseItem,
        )
        .join(Assessment, Assessment.id == AssessmentAttempt.assessment_id)
        .join(
            AssessmentResponseItem,
            AssessmentResponseItem.attempt_id == AssessmentAttempt.id,
        )
        .join(
            AssessmentQuestion,
            AssessmentQuestion.id == AssessmentResponseItem.question_id,
        )
        .where(
            AssessmentAttempt.user_id == user_id,
            AssessmentAttempt.status.in_(["SUBMITTED", "TIMED_OUT"]),
            AssessmentAttempt.submitted_at.is_not(None),
        )
    ).all()

    for sub_at, course_id, question, resp in assmt_rows:
        if sub_at is not None:
            events.append((sub_at, "assessment", (course_id, question, resp)))

    # 2. Historical flashcard review logs
    fc_rows = db.execute(
        select(
            FlashcardReviewLog.reviewed_at,
            Flashcard.course_id,
            Flashcard.topic,
            FlashcardReviewLog.rating,
            Flashcard.fsrs_state_json,
        )
        .join(Flashcard, Flashcard.id == FlashcardReviewLog.flashcard_id)
        .where(FlashcardReviewLog.user_id == user_id)
    ).all()

    for rev_at, course_id, topic, rating, fsrs_state in fc_rows:
        stab = (
            float(fsrs_state["stability"])
            if isinstance(fsrs_state, dict) and fsrs_state.get("stability") is not None
            else None
        )
        events.append((rev_at, "flashcard", (course_id, topic, int(rating), stab)))

    if not events:
        return 0

    events.sort(key=lambda item: item[0])
    replayed = 0
    for ts, kind, payload in events:
        if kind == "assessment":
            course_id, question, resp = payload  # type: ignore[misc]
            update_mastery_from_assessment(
                db,
                user_id=user_id,
                course_id=course_id,
                graded_items=[(question, resp)],
                recorded_at=ts,
                commit=False,
            )
        else:
            course_id, topic, rating, stab = payload  # type: ignore[misc]
            update_mastery_from_flashcard(
                db,
                user_id=user_id,
                course_id=course_id,
                topic=topic,
                rating=rating,
                stability_days=stab,
                recorded_at=ts,
                commit=False,
            )
        replayed += 1

    db.commit()
    return replayed


def _classify_concept_status(
    mastery_prob: float, decayed_prob: float, evidence_count: int
) -> str:
    if mastery_prob - decayed_prob >= 0.08 and decayed_prob < 0.72:
        return "decaying"
    if decayed_prob >= 0.75 and evidence_count >= 1:
        return "mastered"
    if decayed_prob < 0.50:
        return "at_risk"
    return "developing"


def get_concept_mastery_overview(
    db: Session,
    *,
    user_id: uuid.UUID,
    course_id: uuid.UUID | None = None,
    topic: str | None = None,
    auto_backfill: bool = True,
) -> KnowledgeTracingResponse:
    """Return current BKT concept mastery states (with live forgetting decay) & history."""
    if auto_backfill:
        backfill_user_knowledge_states(db, user_id=user_id)

    now = datetime.now(UTC)

    courses = list(
        db.scalars(
            select(Course)
            .outerjoin(Enrollment, Enrollment.course_id == Course.id)
            .where((Course.owner_id == user_id) | (Enrollment.user_id == user_id))
            .distinct()
        ).all()
    )
    course_codes = {c.id: c.code for c in courses}

    state_stmt = select(ConceptMasteryState).where(ConceptMasteryState.user_id == user_id)
    snap_stmt = select(ConceptMasterySnapshot).where(
        ConceptMasterySnapshot.user_id == user_id
    )
    if course_id is not None:
        state_stmt = state_stmt.where(ConceptMasteryState.course_id == course_id)
        snap_stmt = snap_stmt.where(ConceptMasterySnapshot.course_id == course_id)
    if topic:
        t_key = normalize_topic_key(topic)
        state_stmt = state_stmt.where(ConceptMasteryState.topic_key == t_key)
        snap_stmt = snap_stmt.where(ConceptMasterySnapshot.topic_key == t_key)

    states = list(db.scalars(state_stmt).all())
    snaps = list(
        db.scalars(
            snap_stmt.order_by(ConceptMasterySnapshot.recorded_at.asc()).limit(400)
        ).all()
    )

    concept_items: list[ConceptMasteryItem] = []
    decaying_count = 0
    for s in states:
        days_since = max(0.0, (now - s.last_practiced_at).total_seconds() / 86400.0)
        decayed = compute_decayed_mastery(
            s.mastery_probability,
            days_elapsed=days_since,
            evidence_count=s.evidence_count,
            stability_days=s.last_stability_days,
        )
        status_label = _classify_concept_status(
            s.mastery_probability, decayed, s.evidence_count
        )
        if status_label == "decaying":
            decaying_count += 1
        concept_items.append(
            ConceptMasteryItem(
                id=s.id,
                course_id=s.course_id,
                course_code=course_codes.get(s.course_id, "COURSE"),
                topic=s.topic,
                mastery_probability=s.mastery_probability,
                decayed_mastery_probability=decayed,
                mastery_percent=round(s.mastery_probability * 100.0, 1),
                decayed_mastery_percent=round(decayed * 100.0, 1),
                decay_delta_percent=round((s.mastery_probability - decayed) * 100.0, 1),
                confidence_score=s.confidence_score,
                evidence_count=s.evidence_count,
                correct_count=s.correct_count,
                tutor_struggle_count=s.tutor_struggle_count,
                days_since_practiced=round(days_since, 1),
                last_practiced_at=s.last_practiced_at,
                last_source_event=s.last_source_event,
                recommended_difficulty=recommended_difficulty_for_mastery(decayed),
                status=status_label,  # type: ignore[arg-type]
            )
        )

    concept_items.sort(key=lambda item: (item.decayed_mastery_probability, -item.evidence_count))

    timeline_points = [
        ConceptTimelinePoint(
            topic=sn.topic,
            course_id=sn.course_id,
            course_code=course_codes.get(sn.course_id, "COURSE"),
            mastery_percent=round(sn.mastery_probability * 100.0, 1),
            decayed_mastery_percent=round(sn.decayed_mastery_probability * 100.0, 1),
            evidence_count=sn.evidence_count,
            source_event=sn.source_event,
            recorded_at=sn.recorded_at,
        )
        for sn in snaps
    ]

    avg_mastery = (
        round(
            sum(c.decayed_mastery_percent for c in concept_items) / len(concept_items),
            1,
        )
        if concept_items
        else 0.0
    )

    return KnowledgeTracingResponse(
        concepts=concept_items,
        timeline=timeline_points,
        tracked_topics_count=len(concept_items),
        average_mastery_percent=avg_mastery,
        decaying_topics_count=decaying_count,
    )


def get_course_mastery_averages(
    db: Session, *, user_id: uuid.UUID
) -> dict[uuid.UUID, float]:
    """Helper returning decayed mean mastery probability (0..1) per course."""
    now = datetime.now(UTC)
    rows = list(
        db.scalars(
            select(ConceptMasteryState).where(ConceptMasteryState.user_id == user_id)
        ).all()
    )
    grouped: dict[uuid.UUID, list[float]] = defaultdict(list)
    for s in rows:
        days_since = max(0.0, (now - s.last_practiced_at).total_seconds() / 86400.0)
        decayed = compute_decayed_mastery(
            s.mastery_probability,
            days_elapsed=days_since,
            evidence_count=s.evidence_count,
            stability_days=s.last_stability_days,
        )
        grouped[s.course_id].append(decayed)
    return {cid: sum(vals) / len(vals) for cid, vals in grouped.items() if vals}
