from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.router import api_router
from app.core.config import settings
from app.schemas.health import ShallowHealthResponse

app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    description=(
        "EduMind AI Backend Service — Powering course intelligence, "
        "document-grounded RAG tutoring, and examination preparation."
    ),
    openapi_url=f"{settings.API_V1_STR}/openapi.json" if settings.DEBUG else None,
    docs_url="/docs" if settings.DEBUG else None,
    redoc_url="/redoc" if settings.DEBUG else None,
)

# Configure CORS for browser cookie-based authentication
if settings.CORS_ORIGINS:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "Authorization", "X-CSRF-Token"],
        expose_headers=["X-CSRF-Token"],
    )


@app.get(
    "/health",
    response_model=ShallowHealthResponse,
    tags=["Root Health"],
    summary="Shallow Root Health Check",
    description="Lightweight check for container orchestrators and load balancers.",
)
def root_health() -> ShallowHealthResponse:
    """Shallow process health check."""
    return ShallowHealthResponse(
        status="healthy",
        project=settings.PROJECT_NAME,
        version=settings.VERSION,
        environment=settings.ENVIRONMENT,
    )


# Mount versioned API routes
app.include_router(api_router, prefix=settings.API_V1_STR)
