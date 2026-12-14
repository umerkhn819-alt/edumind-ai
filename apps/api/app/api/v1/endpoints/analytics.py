from fastapi import APIRouter, status

from app.api.deps import CurrentUser, DbSession
from app.schemas.learning import (
    AnalyticsOverviewResponse,
    DashboardOverviewResponse,
)
from app.services import analytics_service

router = APIRouter()


@router.get(
    "/overview",
    response_model=AnalyticsOverviewResponse,
    status_code=status.HTTP_200_OK,
    summary="Get Student Learning Analytics Overview",
)
def get_analytics_overview(
    db: DbSession,
    current_user: CurrentUser,
) -> AnalyticsOverviewResponse:
    """Compute course mastery, weak topics, score trends, and personalized paths."""
    return analytics_service.get_analytics_overview(db, user_id=current_user.id)


@router.get(
    "/dashboard",
    response_model=DashboardOverviewResponse,
    status_code=status.HTTP_200_OK,
    summary="Get Student Dashboard Overview",
)
def get_dashboard_overview(
    db: DbSession,
    current_user: CurrentUser,
) -> DashboardOverviewResponse:
    """Return live dashboard KPIs, tasks, due flashcards, assessments, and recommendations."""
    return analytics_service.get_dashboard_overview(db, user_id=current_user.id)
