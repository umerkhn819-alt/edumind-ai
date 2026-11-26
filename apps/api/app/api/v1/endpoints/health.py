from fastapi import APIRouter

from app.core.config import settings
from app.db.session import check_database_connection
from app.schemas.health import DatabaseHealthInfo, DetailedHealthResponse

router = APIRouter()


@router.get(
    "/health",
    response_model=DetailedHealthResponse,
    summary="Subsystem & Database Health Check",
    description=(
        "Checks application subsystems and live database connectivity. "
        "Reports unavailable database status honestly without raising errors."
    ),
)
def get_detailed_health() -> DetailedHealthResponse:
    db_connected, db_message = check_database_connection()

    return DetailedHealthResponse(
        status="healthy" if db_connected else "degraded",
        project=settings.PROJECT_NAME,
        version=settings.VERSION,
        environment=settings.ENVIRONMENT,
        database=DatabaseHealthInfo(
            status="connected" if db_connected else "unavailable",
            message=db_message,
        ),
    )
