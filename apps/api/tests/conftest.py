import pytest
from fastapi.testclient import TestClient

from app.main import app


@pytest.fixture
def client() -> TestClient:
    """Provides a TestClient for testing the FastAPI application."""
    return TestClient(app)
