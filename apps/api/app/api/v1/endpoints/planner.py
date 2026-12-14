import uuid

from fastapi import APIRouter, Response, status

from app.api.deps import CurrentUser, DbSession
from app.schemas.learning import (
    PlannerOverviewResponse,
    StudyPlanCreateRequest,
    StudyPlanResponse,
    StudyPlanUpdateRequest,
    StudyTaskCreateRequest,
    StudyTaskResponse,
    StudyTaskUpdateRequest,
)
from app.services import planner_service

router = APIRouter()


@router.get(
    "",
    response_model=PlannerOverviewResponse,
    status_code=status.HTTP_200_OK,
    summary="Get Study Planner Overview & Adaptive Recommendations",
)
def get_planner_overview(
    db: DbSession,
    current_user: CurrentUser,
) -> PlannerOverviewResponse:
    """List the student's study plans, tasks, and data-driven recommendations."""
    return planner_service.get_planner_overview(db, user_id=current_user.id)


@router.post(
    "/plans",
    response_model=StudyPlanResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create Study Plan",
)
def create_study_plan(
    payload: StudyPlanCreateRequest,
    db: DbSession,
    current_user: CurrentUser,
) -> StudyPlanResponse:
    """Create a study plan with daily/weekly targets."""
    return planner_service.create_study_plan(
        db,
        user_id=current_user.id,
        payload=payload,
    )


@router.patch(
    "/plans/{plan_id}",
    response_model=StudyPlanResponse,
    status_code=status.HTTP_200_OK,
    summary="Update Study Plan",
)
def update_study_plan(
    plan_id: uuid.UUID,
    payload: StudyPlanUpdateRequest,
    db: DbSession,
    current_user: CurrentUser,
) -> StudyPlanResponse:
    """Update study plan title, goals, target date, or active flag."""
    return planner_service.update_study_plan(
        db,
        plan_id=plan_id,
        user_id=current_user.id,
        payload=payload,
    )


@router.delete(
    "/plans/{plan_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete Study Plan",
)
def delete_study_plan(
    plan_id: uuid.UUID,
    db: DbSession,
    current_user: CurrentUser,
) -> Response:
    """Delete a study plan and all of its tasks."""
    planner_service.delete_study_plan(db, plan_id=plan_id, user_id=current_user.id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/plans/{plan_id}/tasks",
    response_model=StudyTaskResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create Study Task",
)
def create_study_task(
    plan_id: uuid.UUID,
    payload: StudyTaskCreateRequest,
    db: DbSession,
    current_user: CurrentUser,
) -> StudyTaskResponse:
    """Add a task to an existing study plan."""
    return planner_service.create_study_task(
        db,
        plan_id=plan_id,
        user_id=current_user.id,
        payload=payload,
    )


@router.patch(
    "/tasks/{task_id}",
    response_model=StudyTaskResponse,
    status_code=status.HTTP_200_OK,
    summary="Update Study Task",
)
def update_study_task(
    task_id: uuid.UUID,
    payload: StudyTaskUpdateRequest,
    db: DbSession,
    current_user: CurrentUser,
) -> StudyTaskResponse:
    """Update a study task's details or completion status."""
    return planner_service.update_study_task(
        db,
        task_id=task_id,
        user_id=current_user.id,
        payload=payload,
    )


@router.delete(
    "/tasks/{task_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete Study Task",
)
def delete_study_task(
    task_id: uuid.UUID,
    db: DbSession,
    current_user: CurrentUser,
) -> Response:
    """Delete a study task."""
    planner_service.delete_study_task(db, task_id=task_id, user_id=current_user.id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
