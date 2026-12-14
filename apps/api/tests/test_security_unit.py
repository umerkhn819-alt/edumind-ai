import uuid
from datetime import timedelta

import jwt
import pytest

from app.core.config import settings
from app.core.security import (
    create_access_token,
    decode_access_token,
    generate_csrf_token,
    hash_password,
    normalize_email,
    verify_csrf_token,
    verify_password,
)


@pytest.mark.unit
def test_normalize_email() -> None:
    assert (
        normalize_email("  Student.Name@University.EDU ")
        == "student.name@university.edu"
    )


@pytest.mark.unit
def test_argon2_password_hashing() -> None:
    raw = "S3cureAcademicPass!"
    hashed = hash_password(raw)

    assert hashed != raw
    assert hashed.startswith("$argon2id$")
    assert verify_password(raw, hashed) is True
    assert verify_password("WrongPassword", hashed) is False
    assert verify_password(raw, "not-a-valid-hash") is False


@pytest.mark.unit
def test_jwt_create_and_decode_valid() -> None:
    uid = uuid.uuid4()
    token = create_access_token(subject=uid)
    payload = decode_access_token(token)

    assert payload is not None
    assert payload["sub"] == str(uid)
    assert payload["type"] == "access"
    assert "exp" in payload
    assert "iat" in payload
    assert "jti" in payload


@pytest.mark.unit
def test_jwt_rejects_expired_and_tampered_tokens() -> None:
    uid = uuid.uuid4()
    expired = create_access_token(subject=uid, expires_delta=timedelta(minutes=-5))
    assert decode_access_token(expired) is None

    valid = create_access_token(subject=uid)
    tampered = valid[:-4] + "xxxx"
    assert decode_access_token(tampered) is None

    wrong_type = jwt.encode(
        {"sub": str(uid), "iat": 1700000000, "exp": 9999999999, "type": "refresh"},
        settings.SECRET_KEY,
        algorithm=settings.ALGORITHM,
    )
    assert decode_access_token(wrong_type) is None


@pytest.mark.unit
def test_csrf_token_verification() -> None:
    token = generate_csrf_token()
    assert len(token) >= 32
    assert verify_csrf_token(token, token) is True
    assert verify_csrf_token(token, "wrong") is False
    assert verify_csrf_token(None, token) is False
    assert verify_csrf_token(token, None) is False
