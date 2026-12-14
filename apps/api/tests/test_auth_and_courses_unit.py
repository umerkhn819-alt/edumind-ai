import uuid
from datetime import UTC, datetime
from unittest.mock import MagicMock, patch

import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.security import create_access_token, hash_password
from app.db.session import get_db
from app.main import app
from app.models.user import User


def _make_fake_user(
    *,
    email: str = "student@example.com",
    full_name: str = "Test Student",
    password: str = "StrongPass123",
    is_active: bool = True,
) -> User:
    now = datetime.now(UTC)
    return User(
        id=uuid.uuid4(),
        email=email,
        full_name=full_name,
        hashed_password=hash_password(password),
        is_active=is_active,
        created_at=now,
        updated_at=now,
    )


@pytest.mark.unit
def test_register_validation_errors(client: TestClient) -> None:
    # Weak / short password and invalid email
    response = client.post(
        "/api/v1/auth/register",
        json={"email": "not-an-email", "full_name": "A", "password": "short"},
    )
    assert response.status_code == 422


@pytest.mark.unit
def test_auth_me_requires_authentication(client: TestClient) -> None:
    response = client.get("/api/v1/auth/me")
    assert response.status_code == 401


@pytest.mark.unit
def test_auth_me_with_valid_bearer_token_and_never_returns_hash(
    client: TestClient,
) -> None:
    user = _make_fake_user()
    token = create_access_token(user.id)
    mock_db = MagicMock()

    app.dependency_overrides[get_db] = lambda: mock_db
    try:
        with patch("app.api.deps.get_user_by_id", return_value=user):
            response = client.get(
                "/api/v1/auth/me",
                headers={"Authorization": f"Bearer {token}"},
            )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    data = response.json()
    assert data["email"] == user.email
    assert data["full_name"] == user.full_name
    assert "hashed_password" not in data
    assert "password" not in data


@pytest.mark.unit
def test_cookie_mutation_requires_csrf_header(client: TestClient) -> None:
    user = _make_fake_user()
    token = create_access_token(user.id)
    mock_db = MagicMock()

    app.dependency_overrides[get_db] = lambda: mock_db
    try:
        with patch("app.api.deps.get_user_by_id", return_value=user):
            client.cookies.set(settings.AUTH_COOKIE_NAME, token)
            client.cookies.set(settings.CSRF_COOKIE_NAME, "valid-csrf-token")
            # Missing X-CSRF-Token header -> must be rejected with 403
            response = client.post(
                "/api/v1/courses",
                json={"title": "Algorithms", "code": "CS 301"},
            )
    finally:
        client.cookies.clear()
        app.dependency_overrides.clear()

    assert response.status_code == 403
    assert "CSRF" in response.json()["detail"]


@pytest.mark.unit
def test_courses_require_authentication(client: TestClient) -> None:
    assert client.get("/api/v1/courses").status_code == 401
    assert (
        client.post(
            "/api/v1/courses",
            json={"title": "Test", "code": "TST 101"},
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/api/v1/enrollments",
            json={"course_id": str(uuid.uuid4())},
        ).status_code
        == 401
    )
