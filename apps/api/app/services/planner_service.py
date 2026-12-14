import uuid
from collections import defaultdict
from datetime import UTC, date, datetime

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.models.assessment import (
    Assessment,
    AssessmentAttempt,
    AssessmentQuestion,
    AssessmentResponseItem,
)
from app.models.course import Course, Enrollment
from app.models.document import Document
from app.models.learning import Flashcard, StudyPlan, StudyTask
from app.schemas.learning import (
    AdaptiveRecommendationItem,
    PlannerOverviewResponse,
    StudyPlanCreateRequest,
    StudyPlanResponse,
    StudyPlanUpdateRequest,
    StudyTaskCreateRequest,
    StudyTaskResponse,
    StudyTaskUpdateRequest,
)
from app.services.document_service import _get_course_with_access


def _serialize_task(task: StudyTask, course_codes: dict[uuid.UUID, str]) -> StudyTaskResponse:
    return StudyTaskResponse(
        id=task.id,
        plan_id=task.plan_id,
        course_id=task.course_id,
        course_code=course_codes.get(task.course_id) if task.course_id else None,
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


def _serialize_plan(
    plan: StudyPlan,
    courses_map: dict[uuid.UUID, Course],
) -> StudyPlanResponse:
    course_codes = {cid: c.code for cid, c in courses_map.items()}
    tasks = [_serialize_task(t, course_codes) for t in plan.tasks]
    course = courses_map.get(plan.course_id) if plan.course_id else None
    completed = sum(1 for t in plan.tasks if t.status == "COMPLETED")
    return StudyPlanResponse(
        id=plan.id,
        course_id=plan.course_id,
        course_code=course.code if course else None,
        course_title=course.title if course else None,
        title=plan.title,
        goal_summary=plan.goal_summary,
        target_date=plan.target_date,
        daily_target_minutes=plan.daily_target_minutes,
        weekly_target_hours=plan.weekly_target_hours,
        is_active=plan.is_active,
        tasks_total=len(tasks),
        tasks_completed=completed,
        tasks=tasks,
        created_at=plan.created_at,
        updated_at=plan.updated_at,
    )


def _accessible_courses_map(db: Session, user_id: uuid.UUID) -> dict[uuid.UUID, Course]:
    rows = db.scalars(
        select(Course)
        .outerjoin(Enrollment, Enrollment.course_id == Course.id)
        .where((Course.owner_id == user_id) | (Enrollment.user_id == user_id))
        .distinct()
    ).all()
    return {course.id: course for course in rows}


def _get_owned_plan(db: Session, plan_id: uuid.UUID, user_id: uuid.UUID) -> StudyPlan:
    plan = db.scalar(
        select(StudyPlan)
        .options(selectinload(StudyPlan.tasks))
        .where(StudyPlan.id == plan_id)
    )
    if plan is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Study plan not found.",
        )
    if plan.user_id != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to access this study plan.",
        )
    return plan


def _get_owned_task(db: Session, task_id: uuid.UUID, user_id: uuid.UUID) -> StudyTask:
    task = db.scalar(select(StudyTask).where(StudyTask.id == task_id))
    if task is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Study task not found.",
        )
    if task.user_id != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to access this study task.",
        )
    return task


def _build_adaptive_recommendations(
    db: Session,
    *,
    user_id: uuid.UUID,
    courses_map: dict[uuid.UUID, Course],
    plans: list[StudyPlan],
) -> list[AdaptiveRecommendationItem]:
    recommendations: list[AdaptiveRecommendationItem] = []
    today = datetime.now(UTC).date()
    now = datetime.now(UTC)

    # 1. Overdue tasks
    for plan in plans:
        for task in plan.tasks:
            if task.status != "COMPLETED" and task.due_date and task.due_date < today:
                course = courses_map.get(task.course_id) if task.course_id else None
                recommendations.append(
                    AdaptiveRecommendationItem(
                        priority="high",
                        category="overdue_task",
                        title=f"Catch up on overdue task: {task.title}",
                        description=(
                            f"Was due on {task.due_date.isoformat()}. Complete it or adjust "
                            f"your schedule in '{plan.title}'."
                        ),
                        course_id=task.course_id,
                        course_code=course.code if course else None,
                        action_href="/planner",
                        action_label="Update Task",
                    )
                )
                break
        if len(recommendations) >= 2:
            break

    # 2. Due flashcards grouped by course
    due_rows = db.execute(
        select(Flashcard.course_id, func.count(Flashcard.id))
        .where(Flashcard.user_id == user_id, Flashcard.due_at <= now)
        .group_by(Flashcard.course_id)
    ).all()
    for cid, count in due_rows:
        if count > 0:
            course = courses_map.get(cid)
            code = course.code if course else "Course"
            recommendations.append(
                AdaptiveRecommendationItem(
                    priority="high" if count >= 5 else "medium",
                    category="flashcards",
                    title=f"Review {count} due flashcard{'s' if count != 1 else ''} in {code}",
                    description=(
                        "Spaced repetition intervals work best when cards are reviewed on time."
                    ),
                    course_id=cid,
                    course_code=course.code if course else None,
                    action_href=f"/flashcards?course_id={cid}&due_only=true",
                    action_label="Start Review",
                )
            )

    # 3. Weak assessment topics
    response_rows = db.execute(
        select(
            Assessment.course_id,
            AssessmentQuestion.topic,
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

    topic_scores: dict[tuple[uuid.UUID, str], list[float]] = defaultdict(list)
    for cid, topic, score_awarded in response_rows:
        topic_scores[(cid, topic)].append(float(score_awarded))

    weak_candidates: list[tuple[float, uuid.UUID, str, int]] = []
    for (cid, topic), scores in topic_scores.items():
        avg_acc = (sum(scores) / len(scores)) * 100.0
        if avg_acc < 70.0:
            weak_candidates.append((avg_acc, cid, topic, len(scores)))
    weak_candidates.sort(key=lambda item: item[0])

    for avg_acc, cid, topic, q_count in weak_candidates[:3]:
        course = courses_map.get(cid)
        code = course.code if course else "Course"
        recommendations.append(
            AdaptiveRecommendationItem(
                priority="high" if avg_acc < 50.0 else "medium",
                category="weak_topic",
                title=f"Reinforce '{topic}' ({code})",
                description=(
                    f"Accuracy is {avg_acc:.0f}% across {q_count} graded question"
                    f"{'s' if q_count != 1 else ''}. Review your notes and retake a targeted quiz."
                ),
                course_id=cid,
                course_code=course.code if course else None,
                action_href=f"/exams?course_id={cid}",
                action_label="Practice Topic",
                suggested_task_title=f"Revise {topic}",
                suggested_topic=topic,
            )
        )

    # 4. Courses with ready documents but no assessments yet
    for cid, course in courses_map.items():
        ready_docs = db.scalar(
            select(func.count(Document.id)).where(
                Document.course_id == cid,
                Document.processing_status == "COMPLETED",
            )
        ) or 0
        existing_assessments = db.scalar(
            select(func.count(Assessment.id)).where(
                Assessment.course_id == cid,
                Assessment.user_id == user_id,
            )
        ) or 0
        if ready_docs > 0 and existing_assessments == 0:
            recommendations.append(
                AdaptiveRecommendationItem(
                    priority="low",
                    category="exam",
                    title=f"Generate baseline quiz for {course.code}",
                    description=(
                        f"{ready_docs} document{'s are' if ready_docs != 1 else ' is'} processed. "
                        "Take a diagnostic quiz to establish topic mastery."
                    ),
                    course_id=cid,
                    course_code=course.code,
                    action_href=f"/exams?course_id={cid}",
                    action_label="Generate Quiz",
                    suggested_task_title=f"Take {course.code} baseline diagnostic",
                    suggested_topic=course.title,
                )
            )

    return recommendations[:6]


def get_planner_overview(db: Session, *, user_id: uuid.UUID) -> PlannerOverviewResponse:
    courses_map = _accessible_courses_map(db, user_id)
    plans = db.scalars(
        select(StudyPlan)
        .options(selectinload(StudyPlan.tasks))
        .where(StudyPlan.user_id == user_id)
        .order_by(
            StudyPlan.is_active.desc(),
            StudyPlan.target_date.asc().nulls_last(),
            StudyPlan.created_at.desc(),
        )
    ).all()

    today: date = datetime.now(UTC).date()
    total_tasks = 0
    completed_tasks = 0
    overdue_tasks = 0
    serialized_plans: list[StudyPlanResponse] = []

    for plan in plans:
        serialized = _serialize_plan(plan, courses_map)
        serialized_plans.append(serialized)
        for task in plan.tasks:
            total_tasks += 1
            if task.status == "COMPLETED":
                completed_tasks += 1
            elif task.due_date is not None and task.due_date < today:
                overdue_tasks += 1

    recommendations = _build_adaptive_recommendations(
        db,
        user_id=user_id,
        courses_map=courses_map,
        plans=list(plans),
    )

    return PlannerOverviewResponse(
        plans=serialized_plans,
        recommendations=recommendations,
        total_tasks=total_tasks,
        completed_tasks=completed_tasks,
        overdue_tasks=overdue_tasks,
    )


def create_study_plan(
    db: Session,
    *,
    user_id: uuid.UUID,
    payload: StudyPlanCreateRequest,
) -> StudyPlanResponse:
    if payload.course_id is not None:
        _get_course_with_access(db, payload.course_id, user_id)

    plan = StudyPlan(
        user_id=user_id,
        course_id=payload.course_id,
        title=payload.title,
        goal_summary=payload.goal_summary,
        target_date=payload.target_date,
        daily_target_minutes=payload.daily_target_minutes,
        weekly_target_hours=payload.weekly_target_hours,
        is_active=True,
    )
    db.add(plan)
    db.commit()
    db.refresh(plan)
    plan = _get_owned_plan(db, plan.id, user_id)
    courses_map = _accessible_courses_map(db, user_id)
    return _serialize_plan(plan, courses_map)


def update_study_plan(
    db: Session,
    *,
    plan_id: uuid.UUID,
    user_id: uuid.UUID,
    payload: StudyPlanUpdateRequest,
) -> StudyPlanResponse:
    plan = _get_owned_plan(db, plan_id, user_id)
    update_data = payload.model_dump(exclude_unset=True)
    if update_data.get("course_id") is not None:
        _get_course_with_access(db, update_data["course_id"], user_id)

    for field, value in update_data.items():
        setattr(plan, field, value)

    db.commit()
    plan = _get_owned_plan(db, plan_id, user_id)
    courses_map = _accessible_courses_map(db, user_id)
    return _serialize_plan(plan, courses_map)


def delete_study_plan(db: Session, *, plan_id: uuid.UUID, user_id: uuid.UUID) -> None:
    plan = _get_owned_plan(db, plan_id, user_id)
    db.delete(plan)
    db.commit()


def create_study_task(
    db: Session,
    *,
    plan_id: uuid.UUID,
    user_id: uuid.UUID,
    payload: StudyTaskCreateRequest,
) -> StudyTaskResponse:
    plan = _get_owned_plan(db, plan_id, user_id)
    course_id = payload.course_id if payload.course_id is not None else plan.course_id
    if course_id is not None:
        _get_course_with_access(db, course_id, user_id)

    task = StudyTask(
        plan_id=plan.id,
        user_id=user_id,
        course_id=course_id,
        title=payload.title,
        description=payload.description,
        topic=payload.topic,
        due_date=payload.due_date,
        estimated_minutes=payload.estimated_minutes,
        priority=payload.priority,
        status="PENDING",
    )
    db.add(task)
    db.commit()
    db.refresh(task)

    courses_map = _accessible_courses_map(db, user_id)
    course_codes = {cid: c.code for cid, c in courses_map.items()}
    return _serialize_task(task, course_codes)


def update_study_task(
    db: Session,
    *,
    task_id: uuid.UUID,
    user_id: uuid.UUID,
    payload: StudyTaskUpdateRequest,
) -> StudyTaskResponse:
    task = _get_owned_task(db, task_id, user_id)
    update_data = payload.model_dump(exclude_unset=True)

    new_status = update_data.get("status")
    if new_status is not None:
        if new_status == "COMPLETED" and task.completed_at is None:
            task.completed_at = datetime.now(UTC)
        elif new_status != "COMPLETED":
            task.completed_at = None

    for field, value in update_data.items():
        setattr(task, field, value)

    db.commit()
    db.refresh(task)
    courses_map = _accessible_courses_map(db, user_id)
    course_codes = {cid: c.code for cid, c in courses_map.items()}
    return _serialize_task(task, course_codes)


def delete_study_task(db: Session, *, task_id: uuid.UUID, user_id: uuid.UUID) -> None:
    task = _get_owned_task(db, task_id, user_id)
    db.delete(task)
    db.commit()
