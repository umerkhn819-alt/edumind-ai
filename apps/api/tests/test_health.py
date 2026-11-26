from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from app.core.config import settings


@pytest.mark.unit
def test_root_shallow_health(client: TestClient) -> None:
    """Verify that root /health returns 200 with basic process metadata (Unit test)."""
    response = client.get("/health")
    assert response.status_code == 200

    data = response.json()
    assert data["status"] == "healthy"
    assert data["project"] == settings.PROJECT_NAME
    assert data["version"] == settings.VERSION
    assert data["environment"] == settings.ENVIRONMENT


@pytest.mark.unit
def test_api_v1_health_healthy_with_mocked_db(client: TestClient) -> None:
    """Verify that /api/v1/health returns 'healthy' when database is operational (Unit test)."""
    with patch(
        "app.api.v1.endpoints.health.check_database_connection",
        return_value=(True, "Database connection operational."),
    ):
        response = client.get("/api/v1/health")
        assert response.status_code == 200

        data = response.json()
        assert data["status"] == "healthy"
        assert data["database"]["status"] == "connected"
        assert data["database"]["message"] == "Database connection operational."


@pytest.mark.unit
def test_api_v1_health_reports_unavailable_db_honestly(client: TestClient) -> None:
    """
    Verify that /api/v1/health honestly reports 'degraded' when the database
    is offline or experiencing network failure, without raising a 500 error (Unit test).
    """
    with patch(
        "app.api.v1.endpoints.health.check_database_connection",
        return_value=(
            False,
            "Database unreachable: PostgreSQL is offline (OperationalError).",
        ),
    ):
        response = client.get("/api/v1/health")
        assert response.status_code == 200

        data = response.json()
        assert data["status"] == "degraded"
        assert data["database"]["status"] == "unavailable"
        assert "Database unreachable" in data["database"]["message"]
