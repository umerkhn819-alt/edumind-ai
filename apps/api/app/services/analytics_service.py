import uuid
from collections import defaultdict
from datetime import UTC, date, datetime, timedelta
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.assessment import (
    Assessment,
    AssessmentAttempt,
    AssessmentQuestion,
    AssessmentResponseItem,
)
from app.models.course import Course, Enrollment
from app.models.document import Document
from app.models.learning import Flashcard, FlashcardReviewLog, StudyTask
from app.models.tutor import TutorConversation, TutorMessage
from app.schemas.assessment import AssessmentAttemptSummary
from app.schemas.learning import (
    AnalyticsOverviewResponse,
    CourseProgressItem,
    DashboardOverviewResponse,
    LearningPathRecommendation,
    RecentTutorConversationItem,
    ScoreTrendPoint,
    StudyActivityDay,
    StudyTaskResponse,
    TopicDiagnosticItem,
)


def _compute_streak_days(active_dates: set[date], today: date) -> int:
    """Count consecutive UTC active days ending today or yesterday."""
    if today in active_dates:
        cursor = today
    elif (today - timedelta(days=1)) in active_dates:
        cursor = today - timedelta(days=1)
    else:
        return 0

    streak = 0
    while cursor in active_dates:
        streak += 1
        cursor -= timedelta(days=1)
    return streak


def _accessible_courses(db: Session, user_id: uuid.UUID) -> list[Course]:
    return list(
        db.scalars(
            select(Course)
            .outerjoin(Enrollment, Enrollment.course_id == Course.id)
            .where((Course.owner_id == user_id) | (Enrollment.user_id == user_id))
            .distinct()
            .order_by(Course.created_at.desc())
        ).all()
    )


def _gather_learning_snapshot(db: Session, *, user_id: uuid.UUID) -> dict[str, Any]:
    now = datetime.now(UTC)
    today = now.date()
    seven_days_ago = now - timedelta(days=6)
    window_start_date = seven_days_ago.date()

    courses = _accessible_courses(db, user_id)
    course_ids = [c.id for c in courses]
    courses_map = {c.id: c for c in courses}

    # Documents per course
    doc_counts: dict[uuid.UUID, int] = defaultdict(int)
    indexed_doc_counts: dict[uuid.UUID, int] = defaultdict(int)
    if course_ids:
        doc_rows = db.execute(
            select(Document.course_id, Document.processing_status, func.count(Document.id))
            .where(Document.course_id.in_(course_ids))
            .group_by(Document.course_id, Document.processing_status)
        ).all()
        for cid, proc_status, cnt in doc_rows:
            doc_counts[cid] += cnt
            if proc_status == "COMPLETED":
                indexed_doc_counts[cid] += cnt

    # Assessments & submitted attempts
    assessments = list(
        db.scalars(select(Assessment).where(Assessment.user_id == user_id)).all()
    )
    assessment_map = {a.id: a for a in assessments}
    assessments_per_course: dict[uuid.UUID, int] = defaultdict(int)
    for a in assessments:
        assessments_per_course[a.course_id] += 1

    submitted_attempts = list(
        db.scalars(
            select(AssessmentAttempt)
            .where(
                AssessmentAttempt.user_id == user_id,
                AssessmentAttempt.status.in_(["SUBMITTED", "TIMED_OUT"]),
                AssessmentAttempt.submitted_at.is_not(None),
            )
            .order_by(AssessmentAttempt.submitted_at.asc())
        ).all()
    )

    attempts_per_course: dict[uuid.UUID, list[float]] = defaultdict(list)
    score_trend: list[ScoreTrendPoint] = []
    recent_attempts_desc: list[AssessmentAttemptSummary] = []

    for att in submitted_attempts:
        assmt = assessment_map.get(att.assessment_id)
        if assmt is None or att.score_percent is None or att.submitted_at is None:
            continue
        course = courses_map.get(assmt.course_id)
        attempts_per_course[assmt.course_id].append(att.score_percent)
        score_trend.append(
            ScoreTrendPoint(
                attempt_id=att.id,
                assessment_title=assmt.title,
                course_code=course.code if course else None,
                score_percent=round(att.score_percent, 1),
                submitted_at=att.submitted_at,
            )
        )

    for att in reversed(submitted_attempts[-8:]):
        assmt = assessment_map.get(att.assessment_id)
        if assmt is None:
            continue
        course = courses_map.get(assmt.course_id)
        recent_attempts_desc.append(
            AssessmentAttemptSummary(
                id=att.id,
                assessment_id=att.assessment_id,
                assessment_title=assmt.title,
                course_id=assmt.course_id,
                course_code=course.code if course else None,
                status=att.status,
                started_at=att.started_at,
                expires_at=att.expires_at,
                submitted_at=att.submitted_at,
                duration_seconds=att.duration_seconds,
                score_percent=att.score_percent,
                points_earned=att.points_earned,
                points_possible=att.points_possible,
            )
        )

    # Flashcards
    flashcards = list(
        db.scalars(select(Flashcard).where(Flashcard.user_id == user_id)).all()
    )
    flashcards_per_course: dict[uuid.UUID, int] = defaultdict(int)
    due_flashcards_per_course: dict[uuid.UUID, int] = defaultdict(int)
    for fc in flashcards:
        flashcards_per_course[fc.course_id] += 1
        if fc.due_at <= now:
            due_flashcards_per_course[fc.course_id] += 1

    flashcard_reviews = list(
        db.scalars(
            select(FlashcardReviewLog).where(FlashcardReviewLog.user_id == user_id)
        ).all()
    )

    # Study tasks
    tasks = list(
        db.scalars(
            select(StudyTask)
            .where(StudyTask.user_id == user_id)
            .order_by(StudyTask.due_date.asc().nulls_last(), StudyTask.created_at.desc())
        ).all()
    )
    tasks_per_course: dict[uuid.UUID, int] = defaultdict(int)
    completed_tasks_per_course: dict[uuid.UUID, int] = defaultdict(int)
    pending_tasks_count = 0
    upcoming_tasks: list[StudyTaskResponse] = []

    for task in tasks:
        if task.course_id:
            tasks_per_course[task.course_id] += 1
            if task.status == "COMPLETED":
                completed_tasks_per_course[task.course_id] += 1
        if task.status != "COMPLETED":
            pending_tasks_count += 1
            if len(upcoming_tasks) < 6:
                course = courses_map.get(task.course_id) if task.course_id else None
                upcoming_tasks.append(
                    StudyTaskResponse(
                        id=task.id,
                        plan_id=task.plan_id,
                        course_id=task.course_id,
                        course_code=course.code if course else None,
                        title=task.title,
                        description=task.description,
                        topic=task.topic,
                        due_date=task.due_date,
                        estimated_minutes=task.estimated_minutes,
                        priority=task.priority,
                        status=task.status,
                        completed_at=task.completed_at,
                        created_at=task.created_at,
                        updated_at=task.updated_at,
                    )
                )

    # Tutor conversations & messages
    conversations = list(
        db.scalars(
            select(TutorConversation)
            .where(TutorConversation.user_id == user_id)
            .order_by(TutorConversation.updated_at.desc())
        ).all()
    )
    conv_course_map = {c.id: c.course_id for c in conversations}
    user_tutor_messages = list(
        db.execute(
            select(TutorMessage, TutorConversation.course_id)
            .join(
                TutorConversation,
                TutorConversation.id == TutorMessage.conversation_id,
            )
            .where(
                TutorConversation.user_id == user_id,
                TutorMessage.role == "user",
            )
        ).all()
    )

    # Course progress calculation (explicit weighted evidence model)
    course_progress: list[CourseProgressItem] = []
    for course in courses:
        cid = course.id
        docs_total = doc_counts[cid]
        docs_idx = indexed_doc_counts[cid]
        scores = attempts_per_course[cid]
        avg_score = round(sum(scores) / len(scores), 1) if scores else None
        fc_total = flashcards_per_course[cid]
        fc_due = due_flashcards_per_course[cid]
        t_total = tasks_per_course[cid]
        t_comp = completed_tasks_per_course[cid]

        # Honest progress/mastery across completed dimensions
        weighted_parts: list[tuple[float, float]] = []
        if avg_score is not None:
            weighted_parts.append((avg_score, 0.55))
        if t_total > 0:
            weighted_parts.append(((t_comp / t_total) * 100.0, 0.25))
        if fc_total > 0:
            up_to_date = max(0, fc_total - fc_due) / fc_total
            weighted_parts.append((up_to_date * 100.0, 0.20))
        if docs_total > 0 and not weighted_parts:
            weighted_parts.append(((docs_idx / docs_total) * 35.0, 1.0))

        if weighted_parts:
            total_w = sum(w for _, w in weighted_parts)
            mastery = round(sum(val * w for val, w in weighted_parts) / total_w, 1)
        else:
            mastery = 0.0

        course_progress.append(
            CourseProgressItem(
                course_id=cid,
                course_code=course.code,
                title=course.title,
                documents_count=docs_total,
                indexed_documents_count=docs_idx,
                assessments_count=assessments_per_course[cid],
                attempts_count=len(scores),
                average_score_percent=avg_score,
                flashcards_total=fc_total,
                flashcards_due=fc_due,
                tasks_total=t_total,
                tasks_completed=t_comp,
                mastery_percent=mastery,
            )
        )

    # Weak & Strong Topic Detection
    response_rows = db.execute(
        select(
            Assessment.course_id,
            AssessmentQuestion.topic,
            AssessmentQuestion.citations_json,
            AssessmentResponseItem.score_awarded,
        )
        .join(
            AssessmentAttempt,
            AssessmentAttempt.id == AssessmentResponseItem.attempt_id,
        )
        .join(
            AssessmentQuestion,
            AssessmentQuestion.id == AssessmentResponseItem.question_id,
        )
        .join(Assessment, Assessment.id == AssessmentAttempt.assessment_id)
        .where(
            AssessmentAttempt.user_id == user_id,
            AssessmentAttempt.status.in_(["SUBMITTED", "TIMED_OUT"]),
        )
    ).all()

    topic_stats: dict[tuple[uuid.UUID, str], list[float]] = defaultdict(list)
    topic_citations: dict[tuple[uuid.UUID, str], dict[str, Any]] = {}

    for cid, topic, citations_json, score_awarded in response_rows:
        key = (cid, topic)
        topic_stats[key].append(float(score_awarded))
        if key not in topic_citations and citations_json:
            first = citations_json[0]
            if isinstance(first, dict):
                topic_citations[key] = first

    # Count tutor questions mentioning each topic in the same course
    tutor_mentions: dict[tuple[uuid.UUID, str], int] = defaultdict(int)
    for (cid, topic) in topic_stats:
        topic_lower = topic.lower()
        for msg, msg_cid in user_tutor_messages:
            if msg_cid == cid and len(topic_lower) >= 3 and topic_lower in msg.content.lower():
                tutor_mentions[(cid, topic)] += 1

    weak_topics: list[TopicDiagnosticItem] = []
    strong_topics: list[TopicDiagnosticItem] = []

    for (cid, topic), scores_list in topic_stats.items():
        acc = round((sum(scores_list) / len(scores_list)) * 100.0, 1)
        q_count = len(scores_list)
        tutor_q = tutor_mentions[(cid, topic)]
        course = courses_map.get(cid)
        c_code = course.code if course else None

        reason = f"{acc:.0f}% accuracy across {q_count} graded question{'s' if q_count != 1 else ''}"
        if tutor_q > 0:
            reason += f" and {tutor_q} related Study Assistant question{'s' if tutor_q != 1 else ''}"

        if acc < 70.0:
            severity = "high" if (acc < 50.0 or tutor_q >= 2) else "medium"
            weak_topics.append(
                TopicDiagnosticItem(
                    topic=topic,
                    course_id=cid,
                    course_code=c_code,
                    questions_count=q_count,
                    accuracy_percent=acc,
                    tutor_question_count=tutor_q,
                    severity=severity,
                    reason=reason,
                    recommended_action=f"Review source material and retake a focused quiz on '{topic}'.",
                )
            )
        elif acc >= 75.0:
            strong_topics.append(
                TopicDiagnosticItem(
                    topic=topic,
                    course_id=cid,
                    course_code=c_code,
                    questions_count=q_count,
                    accuracy_percent=acc,
                    tutor_question_count=tutor_q,
                    severity="strong",
                    reason=reason,
                    recommended_action="Keep it fresh with periodic smart reviews.",
                )
            )

    weak_topics.sort(key=lambda t: (t.accuracy_percent, -t.questions_count))
    strong_topics.sort(key=lambda t: (-t.accuracy_percent, -t.questions_count))

    # Personalized Learning Path Recommendations
    recommendations: list[LearningPathRecommendation] = []
    for wt in weak_topics[:3]:
        cite = topic_citations.get((wt.course_id, wt.topic)) if wt.course_id else None
        page_hint = None
        doc_uuid: uuid.UUID | None = None
        if cite:
            fname = cite.get("filename")
            pg = cite.get("page_number")
            sl = cite.get("slide_number")
            loc = f"Page {pg}" if pg else f"Slide {sl}" if sl else None
            if fname and loc:
                page_hint = f"{fname} ({loc})"
            elif fname:
                page_hint = str(fname)
            if cite.get("document_id"):
                try:
                    doc_uuid = uuid.UUID(str(cite["document_id"]))
                except ValueError:
                    doc_uuid = None

        recommendations.append(
            LearningPathRecommendation(
                priority="high" if wt.severity == "high" else "medium",
                category="revision",
                title=f"Revisit '{wt.topic}' ({wt.course_code or 'Course'})",
                description=(
                    f"{wt.reason}. "
                    + (f"Review {page_hint} first." if page_hint else "Ask the Study Assistant for a clear explanation.")
                ),
                course_id=wt.course_id,
                course_code=wt.course_code,
                document_id=doc_uuid,
                page_hint=page_hint,
                action_href=f"/tutor?course_id={wt.course_id}" if wt.course_id else "/tutor",
                action_label="Ask Study Assistant",
            )
        )

    total_due_fc = sum(due_flashcards_per_course.values())
    if total_due_fc > 0:
        recommendations.append(
            LearningPathRecommendation(
                priority="high" if total_due_fc >= 5 else "medium",
                category="flashcards",
                title=f"Complete {total_due_fc} due flashcard review{'s' if total_due_fc != 1 else ''}",
                description="Reviewing due cards on schedule helps keep concepts fresh before your next exam.",
                action_href="/flashcards?due_only=true",
                action_label="Review Flashcards",
            )
        )

    if pending_tasks_count > 0:
        first_task = upcoming_tasks[0]
        recommendations.append(
            LearningPathRecommendation(
                priority="medium",
                category="planner",
                title=f"Next planned task: {first_task.title}",
                description=(
                    f"Estimated {first_task.estimated_minutes} min"
                    + (f" · Due {first_task.due_date.isoformat()}" if first_task.due_date else "")
                ),
                course_id=first_task.course_id,
                course_code=first_task.course_code,
                action_href="/planner",
                action_label="Open Study Planner",
            )
        )

    for cp in course_progress:
        if cp.indexed_documents_count > 0 and cp.attempts_count == 0:
            recommendations.append(
                LearningPathRecommendation(
                    priority="low",
                    category="assessment",
                    title=f"Take a diagnostic quiz in {cp.course_code}",
                    description=(
                        f"{cp.indexed_documents_count} course material"
                        f"{'s are' if cp.indexed_documents_count != 1 else ' is'} ready for a practice quiz."
                    ),
                    course_id=cp.course_id,
                    course_code=cp.course_code,
                    action_href=f"/exams?course_id={cp.course_id}",
                    action_label="Create Assessment",
                )
            )
            break

    # Weekly Activity & Study Streak
    daily_counts: dict[date, dict[str, int]] = defaultdict(
        lambda: {
            "assessments_submitted": 0,
            "flashcard_reviews": 0,
            "tasks_completed": 0,
            "tutor_messages": 0,
        }
    )
    active_dates: set[date] = set()

    for att in submitted_attempts:
        if att.submitted_at:
            d = att.submitted_at.astimezone(UTC).date()
            active_dates.add(d)
            if window_start_date <= d <= today:
                daily_counts[d]["assessments_submitted"] += 1

    flashcard_reviews_7d = 0
    for log in flashcard_reviews:
        d = log.reviewed_at.astimezone(UTC).date()
        active_dates.add(d)
        if window_start_date <= d <= today:
            daily_counts[d]["flashcard_reviews"] += 1
            flashcard_reviews_7d += 1

    tasks_completed_7d = 0
    for task in tasks:
        if task.completed_at:
            d = task.completed_at.astimezone(UTC).date()
            active_dates.add(d)
            if window_start_date <= d <= today:
                daily_counts[d]["tasks_completed"] += 1
                tasks_completed_7d += 1

    for msg, _cid in user_tutor_messages:
        d = msg.created_at.astimezone(UTC).date()
        active_dates.add(d)
        if window_start_date <= d <= today:
            daily_counts[d]["tutor_messages"] += 1

    weekly_activity: list[StudyActivityDay] = []
    for offset_day in range(6, -1, -1):
        d = today - timedelta(days=offset_day)
        c = daily_counts[d]
        total_actions = (
            c["assessments_submitted"]
            + c["flashcard_reviews"]
            + c["tasks_completed"]
            + c["tutor_messages"]
        )
        weekly_activity.append(
            StudyActivityDay(
                date=d,
                label=d.strftime("%a"),
                assessments_submitted=c["assessments_submitted"],
                flashcard_reviews=c["flashcard_reviews"],
                tasks_completed=c["tasks_completed"],
                tutor_messages=c["tutor_messages"],
                total_actions=total_actions,
            )
        )

    study_streak_days = _compute_streak_days(active_dates, today)
    all_scores = [pt.score_percent for pt in score_trend]
    avg_score_overall = (
        round(sum(all_scores) / len(all_scores), 1) if all_scores else None
    )
    overall_progress = (
        round(sum(cp.mastery_percent for cp in course_progress) / len(course_progress), 1)
        if course_progress
        else 0.0
    )

    recent_conversations = [
        RecentTutorConversationItem(
            id=conv.id,
            course_id=conv.course_id,
            course_code=courses_map[conv.course_id].code
            if conv.course_id in courses_map
            else None,
            title=conv.title,
            tutor_mode=conv.tutor_mode,
            updated_at=conv.updated_at,
        )
        for conv in conversations[:5]
    ]

    return {
        "overall_progress_percent": overall_progress,
        "enrolled_courses_count": len(courses),
        "documents_total_count": sum(doc_counts.values()),
        "documents_indexed_count": sum(indexed_doc_counts.values()),
        "study_streak_days": study_streak_days,
        "due_flashcards_count": total_due_fc,
        "flashcards_total": len(flashcards),
        "pending_tasks_count": pending_tasks_count,
        "completed_assessments_count": len(score_trend),
        "average_score_percent": avg_score_overall,
        "flashcard_reviews_7d": flashcard_reviews_7d,
        "tasks_completed_7d": tasks_completed_7d,
        "course_progress": course_progress,
        "score_trend": score_trend,
        "weak_topics": weak_topics[:8],
        "strong_topics": strong_topics[:8],
        "recommendations": recommendations[:6],
        "weekly_activity": weekly_activity,
        "recent_attempts": recent_attempts_desc[:5],
        "upcoming_tasks": upcoming_tasks,
        "recent_conversations": recent_conversations,
        "conv_course_map": conv_course_map,
    }


def get_analytics_overview(
    db: Session,
    *,
    user_id: uuid.UUID,
) -> AnalyticsOverviewResponse:
    snap = _gather_learning_snapshot(db, user_id=user_id)
    return AnalyticsOverviewResponse(
        overall_progress_percent=snap["overall_progress_percent"],
        study_streak_days=snap["study_streak_days"],
        total_attempts=snap["completed_assessments_count"],
        average_score_percent=snap["average_score_percent"],
        documents_indexed_count=snap["documents_indexed_count"],
        documents_total_count=snap["documents_total_count"],
        flashcards_total=snap["flashcards_total"],
        flashcards_due=snap["due_flashcards_count"],
        flashcard_reviews_7d=snap["flashcard_reviews_7d"],
        tasks_completed_7d=snap["tasks_completed_7d"],
        course_progress=snap["course_progress"],
        score_trend=snap["score_trend"],
        weak_topics=snap["weak_topics"],
        strong_topics=snap["strong_topics"],
        recommendations=snap["recommendations"],
        weekly_activity=snap["weekly_activity"],
        recent_attempts=snap["recent_attempts"],
    )


def get_dashboard_overview(
    db: Session,
    *,
    user_id: uuid.UUID,
) -> DashboardOverviewResponse:
    snap = _gather_learning_snapshot(db, user_id=user_id)
    return DashboardOverviewResponse(
        overall_progress_percent=snap["overall_progress_percent"],
        enrolled_courses_count=snap["enrolled_courses_count"],
        documents_total_count=snap["documents_total_count"],
        documents_indexed_count=snap["documents_indexed_count"],
        study_streak_days=snap["study_streak_days"],
        due_flashcards_count=snap["due_flashcards_count"],
        pending_tasks_count=snap["pending_tasks_count"],
        completed_assessments_count=snap["completed_assessments_count"],
        average_score_percent=snap["average_score_percent"],
        course_progress=snap["course_progress"],
        weak_topics=snap["weak_topics"],
        strong_topics=snap["strong_topics"],
        recent_assessments=snap["recent_attempts"],
        upcoming_tasks=snap["upcoming_tasks"],
        recommendations=snap["recommendations"],
        recent_conversations=snap["recent_conversations"],
        weekly_activity=snap["weekly_activity"],
    )
