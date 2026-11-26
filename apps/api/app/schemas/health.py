from datetime import UTC, datetime
from typing import Literal

from pydantic import BaseModel, Field


class ShallowHealthResponse(BaseModel):
    """Payload for root /health check (container orchestrators)."""

    status: Literal["healthy"] = "healthy"
    project: str
    version: str
    environment: str


class DatabaseHealthInfo(BaseModel):
    """PostgreSQL connectivity status payload."""

    status: Literal["connected", "unavailable"]
    message: str


class DetailedHealthResponse(BaseModel):
    """Payload for /api/v1/health with live subsystem checks."""

    status: Literal["healthy", "degraded"]
    project: str
    version: str
    environment: str
    database: DatabaseHealthInfo
    timestamp: datetime = Field(default_factory=lambda: datetime.now(UTC))
