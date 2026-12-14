import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.config import settings
from app.db.session import SessionLocal
from app.main import app
from app.models.user import User


@pytest.mark.integration
def test_end_to_end_auth_courses_and_enrollment_flow() -> None:
    """
    Full integration test against live Neon PostgreSQL:
    - Student registration, email normalization, duplicate rejection (409)
    - Login, HttpOnly cookie + CSRF enforcement, /auth/me, logout
    - Course CRUD with strict ownership enforcement
    - Student enrollment, duplicate enrollment rejection (409), permission checks
    """
    suffix = uuid.uuid4().hex[:8]
    raw_email_a = f"  StudentA_{suffix}@University.EDU  "
    norm_email_a = f"studenta_{suffix}@university.edu"
    email_b = f"studentb_{suffix}@university.edu"
    password = "AcademicPassword!2026"

    client_a = TestClient(app)
    client_b = TestClient(app)

    try:
        # 1. Register Student A
        reg_res = client_a.post(
            "/api/v1/auth/register",
            json={
                "email": raw_email_a,
                "full_name": "  Alice   Scholar  ",
                "password": password,
            },
        )
        assert reg_res.status_code == 201
        reg_data = reg_res.json()
        assert reg_data["user"]["email"] == norm_email_a
        assert reg_data["user"]["full_name"] == "Alice Scholar"
        assert "hashed_password" not in reg_data["user"]
        assert "password" not in reg_data["user"]
        csrf_a = reg_data["csrf_token"]
        assert settings.AUTH_COOKIE_NAME in client_a.cookies

        # 2. Prevent duplicate email registration (even with different casing)
        dup_res = client_a.post(
            "/api/v1/auth/register",
            json={
                "email": norm_email_a.upper(),
                "full_name": "Duplicate Alice",
                "password": password,
            },
        )
        assert dup_res.status_code == 409

        # 3. Verify /auth/me works with HttpOnly cookie
        me_res = client_a.get("/api/v1/auth/me")
        assert me_res.status_code == 200
        assert me_res.json()["email"] == norm_email_a

        # 4. Logout & verify cookie cleared
        logout_res = client_a.post(
            "/api/v1/auth/logout",
            headers={"X-CSRF-Token": csrf_a},
        )
        assert logout_res.status_code == 200
        assert client_a.get("/api/v1/auth/me").status_code == 401

        # 5. Login failure with wrong password, then success
        bad_login = client_a.post(
            "/api/v1/auth/login",
            json={"email": norm_email_a, "password": "WrongPassword!"},
        )
        assert bad_login.status_code == 401

        login_res = client_a.post(
            "/api/v1/auth/login",
            json={"email": raw_email_a, "password": password},
        )
        assert login_res.status_code == 200
        csrf_a = login_res.json()["csrf_token"]

        # 6. Create course (injecting bogus owner_id to verify server ignores it)
        spoofed_owner_id = str(uuid.uuid4())
        create_res = client_a.post(
            "/api/v1/courses",
            headers={"X-CSRF-Token": csrf_a},
            json={
                "title": "Introduction to Deep Learning",
                "code": "cs 480",
                "description": "Neural architectures and optimization.",
                "owner_id": spoofed_owner_id,
            },
        )
        assert create_res.status_code == 201
        course = create_res.json()
        course_id = course["id"]
        assert course["code"] == "CS 480"
        assert course["owner_id"] == reg_data["user"]["id"]
        assert course["owner_id"] != spoofed_owner_id
        assert course["is_owner"] is True

        # 7. List & Get course for Student A
        list_a = client_a.get("/api/v1/courses")
        assert list_a.status_code == 200
        assert any(c["id"] == course_id for c in list_a.json())

        get_a = client_a.get(f"/api/v1/courses/{course_id}")
        assert get_a.status_code == 200
        assert get_a.json()["title"] == "Introduction to Deep Learning"

        # 8. Update course by Student A
        patch_a = client_a.patch(
            f"/api/v1/courses/{course_id}",
            headers={"X-CSRF-Token": csrf_a},
            json={"title": "Advanced Deep Learning"},
        )
        assert patch_a.status_code == 200
        assert patch_a.json()["title"] == "Advanced Deep Learning"

        # 9. Register Student B and verify authorization isolation
        reg_b = client_b.post(
            "/api/v1/auth/register",
            json={
                "email": email_b,
                "full_name": "Bob Student",
                "password": password,
            },
        )
        assert reg_b.status_code == 201
        csrf_b = reg_b.json()["csrf_token"]

        # Student B cannot view, update, or delete Student A's unenrolled course
        assert client_b.get(f"/api/v1/courses/{course_id}").status_code == 403
        assert (
            client_b.patch(
                f"/api/v1/courses/{course_id}",
                headers={"X-CSRF-Token": csrf_b},
                json={"title": "Hacked"},
            ).status_code
            == 403
        )
        assert (
            client_b.delete(
                f"/api/v1/courses/{course_id}",
                headers={"X-CSRF-Token": csrf_b},
            ).status_code
            == 403
        )

        # 10. Student B enrolls in Student A's course
        enroll_res = client_b.post(
            "/api/v1/enrollments",
            headers={"X-CSRF-Token": csrf_b},
            json={"course_id": course_id},
        )
        assert enroll_res.status_code == 201
        assert enroll_res.json()["course_id"] == course_id

        # Prevent duplicate enrollment
        dup_enroll = client_b.post(
            "/api/v1/enrollments",
            headers={"X-CSRF-Token": csrf_b},
            json={"course_id": course_id},
        )
        assert dup_enroll.status_code == 409

        # Student B can now view the enrolled course and see it in /courses and /enrollments
        get_b = client_b.get(f"/api/v1/courses/{course_id}")
        assert get_b.status_code == 200
        assert get_b.json()["is_enrolled"] is True
        assert get_b.json()["is_owner"] is False

        list_b = client_b.get("/api/v1/courses")
        assert any(c["id"] == course_id for c in list_b.json())

        enr_list_b = client_b.get("/api/v1/enrollments")
        assert enr_list_b.status_code == 200
        assert any(e["course_id"] == course_id for e in enr_list_b.json())

        # Enrolled student still cannot update or delete owner's course
        assert (
            client_b.patch(
                f"/api/v1/courses/{course_id}",
                headers={"X-CSRF-Token": csrf_b},
                json={"title": "Still Forbidden"},
            ).status_code
            == 403
        )

        # 11. Owner deletes course
        del_a = client_a.delete(
            f"/api/v1/courses/{course_id}",
            headers={"X-CSRF-Token": csrf_a},
        )
        assert del_a.status_code == 204
        assert client_a.get(f"/api/v1/courses/{course_id}").status_code == 404

    finally:
        # Clean up test users (cascades to courses & enrollments)
        with SessionLocal() as db:
            for email in (norm_email_a, email_b):
                user = db.scalar(select(User).where(User.email == email))
                if user is not None:
                    db.delete(user)
            db.commit()
