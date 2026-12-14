import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.core.security import normalize_email


class UserRegisterRequest(BaseModel):
    """Payload for student registration."""

    email: EmailStr
    full_name: str = Field(..., min_length=2, max_length=255)
    password: str = Field(..., min_length=8, max_length=128)

    @field_validator("email", mode="after")
    @classmethod
    def normalize_user_email(cls, v: EmailStr) -> str:
        return normalize_email(str(v))

    @field_validator("full_name", mode="after")
    @classmethod
    def clean_full_name(cls, v: str) -> str:
        cleaned = " ".join(v.split())
        if len(cleaned) < 2:
            raise ValueError(
                "Full name must contain at least 2 non-whitespace characters."
            )
        return cleaned

    @field_validator("password", mode="after")
    @classmethod
    def validate_password_not_blank(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Password cannot be blank or whitespace only.")
        return v


class UserLoginRequest(BaseModel):
    """Payload for student login."""

    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)

    @field_validator("email", mode="after")
    @classmethod
    def normalize_user_email(cls, v: EmailStr) -> str:
        return normalize_email(str(v))


class UserPublic(BaseModel):
    """Public user profile returned by API (never includes password hash)."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: str
    full_name: str
    is_active: bool
    major: str | None = None
    academic_term: str | None = None
    preferred_tutor_mode: str = "detailed"
    daily_study_target_hours: float = 2.0
    created_at: datetime
    updated_at: datetime

    @field_validator("preferred_tutor_mode", mode="before")
    @classmethod
    def default_tutor_mode(cls, v: object) -> str:
        return str(v) if v is not None else "detailed"

    @field_validator("daily_study_target_hours", mode="before")
    @classmethod
    def default_study_hours(cls, v: object) -> float:
        return float(v) if v is not None else 2.0


class UserPreferencesUpdateRequest(BaseModel):
    """Update authenticated student's profile and study preferences."""

    full_name: str | None = Field(default=None, min_length=2, max_length=255)
    major: str | None = Field(default=None, max_length=255)
    academic_term: str | None = Field(default=None, max_length=100)
    preferred_tutor_mode: Literal["socratic", "detailed", "exam"] | None = None
    daily_study_target_hours: float | None = Field(default=None, ge=0.5, le=16.0)

    @field_validator("full_name", mode="after")
    @classmethod
    def clean_optional_name(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = " ".join(v.split())
        if len(cleaned) < 2:
            raise ValueError(
                "Full name must contain at least 2 non-whitespace characters."
            )
        return cleaned

    @field_validator("major", "academic_term", mode="after")
    @classmethod
    def clean_optional_meta(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = " ".join(v.split())
        return cleaned if cleaned else None


class AuthResponse(BaseModel):
    """Authentication response after registration or login (JWT delivered via HttpOnly cookie)."""

    user: UserPublic
    token_type: Literal["cookie"] = "cookie"
    csrf_token: str


class MessageResponse(BaseModel):
    """Generic status message response."""

    message: str
