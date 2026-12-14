import uuid

from fastapi import APIRouter, Response, status

from app.api.deps import CurrentUser, DbSession
from app.schemas.course import EnrollmentCreateRequest, EnrollmentResponse
from app.services import course_service

router = APIRouter()


@router.post(
    "",
    response_model=EnrollmentResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Enroll in Course",
)
def create_enrollment(
    payload: EnrollmentCreateRequest,
    db: DbSession,
    current_user: CurrentUser,
) -> EnrollmentResponse:
    """Enroll the authenticated student in a course (prevents duplicates)."""
    return course_service.enroll_user_in_course(db, current_user.id, payload.course_id)


@router.get(
    "",
    response_model=list[EnrollmentResponse],
    status_code=status.HTTP_200_OK,
    summary="List My Enrollments",
)
def list_enrollments(
    db: DbSession,
    current_user: CurrentUser,
) -> list[EnrollmentResponse]:
    """List all course enrollments for the authenticated student."""
    return course_service.list_user_enrollments(db, current_user.id)


@router.delete(
    "/{course_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Unenroll from Course",
)
def delete_enrollment(
    course_id: uuid.UUID,
    db: DbSession,
    current_user: CurrentUser,
) -> Response:
    """Remove the authenticated student's enrollment from a course."""
    course_service.unenroll_user_from_course(db, current_user.id, course_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
