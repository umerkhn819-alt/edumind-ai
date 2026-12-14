import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator


class CourseCreateRequest(BaseModel):
    """Payload to create a new course owned by the authenticated student."""

    title: str = Field(..., min_length=2, max_length=255)
    code: str = Field(..., min_length=2, max_length=50)
    description: str | None = Field(default=None, max_length=5000)

    @field_validator("title", "code", mode="after")
    @classmethod
    def clean_required_text(cls, v: str) -> str:
        cleaned = " ".join(v.split())
        if len(cleaned) < 2:
            raise ValueError("Field must contain at least 2 non-whitespace characters.")
        return cleaned

    @field_validator("code", mode="after")
    @classmethod
    def normalize_course_code(cls, v: str) -> str:
        return v.upper()

    @field_validator("description", mode="after")
    @classmethod
    def clean_description(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        return cleaned if cleaned else None


class CourseUpdateRequest(BaseModel):
    """Payload to partially update a course (owner only)."""

    title: str | None = Field(default=None, min_length=2, max_length=255)
    code: str | None = Field(default=None, min_length=2, max_length=50)
    description: str | None = Field(default=None, max_length=5000)

    @field_validator("title", "code", mode="after")
    @classmethod
    def clean_optional_text(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = " ".join(v.split())
        if len(cleaned) < 2:
            raise ValueError("Field must contain at least 2 non-whitespace characters.")
        return cleaned

    @field_validator("code", mode="after")
    @classmethod
    def normalize_course_code(cls, v: str | None) -> str | None:
        return v.upper() if v is not None else None

    @field_validator("description", mode="after")
    @classmethod
    def clean_description(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        return cleaned if cleaned else None


class CourseResponse(BaseModel):
    """Course details returned by API."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    code: str
    description: str | None
    owner_id: uuid.UUID
    created_at: datetime
    updated_at: datetime
    is_owner: bool = False
    is_enrolled: bool = False
    document_count: int = 0
    enrollment_count: int = 0


class EnrollmentCreateRequest(BaseModel):
    """Payload to enroll the authenticated student in a course."""

    course_id: uuid.UUID


class EnrollmentResponse(BaseModel):
    """Enrollment record with associated course summary."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID
    course_id: uuid.UUID
    enrolled_at: datetime
    course: CourseResponse | None = None
