import uuid

from fastapi import APIRouter, Response, status

from app.api.deps import CurrentUser, DbSession, StorageProviderDep
from app.schemas.course import (
    CourseCreateRequest,
    CourseResponse,
    CourseUpdateRequest,
)
from app.services import course_service

router = APIRouter()


@router.post(
    "",
    response_model=CourseResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create Course",
)
def create_course(
    payload: CourseCreateRequest,
    db: DbSession,
    current_user: CurrentUser,
) -> CourseResponse:
    """Create a new academic course owned by the authenticated student."""
    return course_service.create_course(db, current_user.id, payload)


@router.get(
    "",
    response_model=list[CourseResponse],
    status_code=status.HTTP_200_OK,
    summary="List My Courses",
)
def list_courses(
    db: DbSession,
    current_user: CurrentUser,
) -> list[CourseResponse]:
    """List courses owned by or enrolled in by the authenticated student."""
    return course_service.list_user_courses(db, current_user.id)


@router.get(
    "/{course_id}",
    response_model=CourseResponse,
    status_code=status.HTTP_200_OK,
    summary="Get Course Details",
)
def get_course(
    course_id: uuid.UUID,
    db: DbSession,
    current_user: CurrentUser,
) -> CourseResponse:
    """Fetch course details if the authenticated student is the owner or enrolled."""
    return course_service.get_course_for_user(db, course_id, current_user.id)


@router.patch(
    "/{course_id}",
    response_model=CourseResponse,
    status_code=status.HTTP_200_OK,
    summary="Update Course",
)
def update_course(
    course_id: uuid.UUID,
    payload: CourseUpdateRequest,
    db: DbSession,
    current_user: CurrentUser,
) -> CourseResponse:
    """Partially update a course. Only permitted for the course owner."""
    return course_service.update_course(db, course_id, current_user.id, payload)


@router.delete(
    "/{course_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete Course",
)
def delete_course(
    course_id: uuid.UUID,
    db: DbSession,
    current_user: CurrentUser,
    storage_provider: StorageProviderDep,
) -> Response:
    """Delete a course and associated resources. Only permitted for the course owner."""
    course_service.delete_course(
        db,
        course_id,
        current_user.id,
        storage_provider=storage_provider,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
