import uuid

from fastapi import HTTPException, status
from sqlalchemy import exists, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.models.course import Course, Enrollment
from app.models.document import Document
from app.schemas.course import (
    CourseCreateRequest,
    CourseResponse,
    CourseUpdateRequest,
    EnrollmentResponse,
)
from app.services.storage_service import (
    ObjectStorageProvider,
    StorageError,
    StorageObjectNotFoundError,
)


def _build_course_response(
    course: Course,
    user_id: uuid.UUID,
    *,
    is_enrolled: bool,
    document_count: int,
    enrollment_count: int,
) -> CourseResponse:
    return CourseResponse(
        id=course.id,
        title=course.title,
        code=course.code,
        description=course.description,
        owner_id=course.owner_id,
        created_at=course.created_at,
        updated_at=course.updated_at,
        is_owner=(course.owner_id == user_id),
        is_enrolled=is_enrolled,
        document_count=document_count,
        enrollment_count=enrollment_count,
    )


def _get_course_metrics(
    db: Session,
    course_ids: list[uuid.UUID],
    user_id: uuid.UUID,
) -> tuple[dict[uuid.UUID, int], dict[uuid.UUID, int], set[uuid.UUID]]:
    """Batch-fetch document counts, enrollment counts, and user enrollment flags."""
    if not course_ids:
        return {}, {}, set()

    doc_rows = db.execute(
        select(Document.course_id, func.count(Document.id))
        .where(Document.course_id.in_(course_ids))
        .group_by(Document.course_id)
    ).all()
    doc_counts = {row[0]: int(row[1]) for row in doc_rows}

    enr_rows = db.execute(
        select(Enrollment.course_id, func.count(Enrollment.id))
        .where(Enrollment.course_id.in_(course_ids))
        .group_by(Enrollment.course_id)
    ).all()
    enr_counts = {row[0]: int(row[1]) for row in enr_rows}

    user_enrolled_rows = db.scalars(
        select(Enrollment.course_id).where(
            Enrollment.course_id.in_(course_ids),
            Enrollment.user_id == user_id,
        )
    ).all()
    enrolled_set = set(user_enrolled_rows)

    return doc_counts, enr_counts, enrolled_set


def create_course(
    db: Session,
    owner_id: uuid.UUID,
    payload: CourseCreateRequest,
) -> CourseResponse:
    """Create a course owned strictly by the authenticated user."""
    course = Course(
        title=payload.title,
        code=payload.code,
        description=payload.description,
        owner_id=owner_id,
    )
    db.add(course)
    db.commit()
    db.refresh(course)

    return _build_course_response(
        course,
        owner_id,
        is_enrolled=False,
        document_count=0,
        enrollment_count=0,
    )


def list_user_courses(db: Session, user_id: uuid.UUID) -> list[CourseResponse]:
    """List all courses owned by or enrolled in by the authenticated student."""
    is_enrolled_subquery = exists(
        select(Enrollment.id).where(
            Enrollment.course_id == Course.id,
            Enrollment.user_id == user_id,
        )
    )
    courses = db.scalars(
        select(Course)
        .where(or_(Course.owner_id == user_id, is_enrolled_subquery))
        .order_by(Course.created_at.desc())
    ).all()

    course_ids = [c.id for c in courses]
    doc_counts, enr_counts, enrolled_set = _get_course_metrics(db, course_ids, user_id)

    return [
        _build_course_response(
            course,
            user_id,
            is_enrolled=(course.id in enrolled_set),
            document_count=doc_counts.get(course.id, 0),
            enrollment_count=enr_counts.get(course.id, 0),
        )
        for course in courses
    ]


def get_course_for_user(
    db: Session,
    course_id: uuid.UUID,
    user_id: uuid.UUID,
) -> CourseResponse:
    """
    Fetch a single course if the authenticated user is the owner or an enrolled student.
    Raises 404 if the course does not exist, 403 if the user lacks permission.
    """
    course = db.get(Course, course_id)
    if course is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Course not found.",
        )

    doc_counts, enr_counts, enrolled_set = _get_course_metrics(db, [course.id], user_id)
    is_enrolled = course.id in enrolled_set
    is_owner = course.owner_id == user_id

    if not (is_owner or is_enrolled):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to access this course.",
        )

    return _build_course_response(
        course,
        user_id,
        is_enrolled=is_enrolled,
        document_count=doc_counts.get(course.id, 0),
        enrollment_count=enr_counts.get(course.id, 0),
    )


def update_course(
    db: Session,
    course_id: uuid.UUID,
    user_id: uuid.UUID,
    payload: CourseUpdateRequest,
) -> CourseResponse:
    """Update a course. Strictly restricted to the course owner."""
    course = db.get(Course, course_id)
    if course is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Course not found.",
        )

    if course.owner_id != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the course owner can modify this course.",
        )

    update_data = payload.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(course, field, value)

    db.commit()
    db.refresh(course)

    doc_counts, enr_counts, enrolled_set = _get_course_metrics(db, [course.id], user_id)
    return _build_course_response(
        course,
        user_id,
        is_enrolled=(course.id in enrolled_set),
        document_count=doc_counts.get(course.id, 0),
        enrollment_count=enr_counts.get(course.id, 0),
    )


def delete_course(
    db: Session,
    course_id: uuid.UUID,
    user_id: uuid.UUID,
    storage_provider: ObjectStorageProvider | None = None,
) -> None:
    """Delete a course and clean up child cloud storage objects (owner only)."""
    course = db.get(Course, course_id)
    if course is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Course not found.",
        )

    if course.owner_id != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the course owner can delete this course.",
        )

    storage_keys = list(
        db.scalars(
            select(Document.storage_key).where(Document.course_id == course.id)
        ).all()
    )

    db.delete(course)
    db.commit()

    if storage_provider is not None and storage_provider.is_configured():
        for key in storage_keys:
            try:
                storage_provider.delete_object(key)
            except (StorageObjectNotFoundError, StorageError):
                pass


def enroll_user_in_course(
    db: Session,
    user_id: uuid.UUID,
    course_id: uuid.UUID,
) -> EnrollmentResponse:
    """
    Enroll the authenticated student in an existing course.
    Prevents duplicate enrollments with 409 Conflict.
    """
    course = db.get(Course, course_id)
    if course is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Course not found.",
        )

    existing = db.scalar(
        select(Enrollment).where(
            Enrollment.user_id == user_id,
            Enrollment.course_id == course_id,
        )
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You are already enrolled in this course.",
        )

    enrollment = Enrollment(user_id=user_id, course_id=course_id)
    db.add(enrollment)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You are already enrolled in this course.",
        ) from exc

    db.refresh(enrollment)
    doc_counts, enr_counts, _ = _get_course_metrics(db, [course.id], user_id)

    return EnrollmentResponse(
        id=enrollment.id,
        user_id=enrollment.user_id,
        course_id=enrollment.course_id,
        enrolled_at=enrollment.enrolled_at,
        course=_build_course_response(
            course,
            user_id,
            is_enrolled=True,
            document_count=doc_counts.get(course.id, 0),
            enrollment_count=enr_counts.get(course.id, 1),
        ),
    )


def list_user_enrollments(
    db: Session,
    user_id: uuid.UUID,
) -> list[EnrollmentResponse]:
    """List all course enrollments for the authenticated student."""
    enrollments = db.scalars(
        select(Enrollment)
        .options(selectinload(Enrollment.course))
        .where(Enrollment.user_id == user_id)
        .order_by(Enrollment.enrolled_at.desc())
    ).all()

    course_ids = [e.course_id for e in enrollments if e.course is not None]
    doc_counts, enr_counts, _ = _get_course_metrics(db, course_ids, user_id)

    return [
        EnrollmentResponse(
            id=enrollment.id,
            user_id=enrollment.user_id,
            course_id=enrollment.course_id,
            enrolled_at=enrollment.enrolled_at,
            course=(
                _build_course_response(
                    enrollment.course,
                    user_id,
                    is_enrolled=True,
                    document_count=doc_counts.get(enrollment.course_id, 0),
                    enrollment_count=enr_counts.get(enrollment.course_id, 1),
                )
                if enrollment.course is not None
                else None
            ),
        )
        for enrollment in enrollments
    ]


def unenroll_user_from_course(
    db: Session,
    user_id: uuid.UUID,
    course_id: uuid.UUID,
) -> None:
    """Remove the authenticated student's enrollment from a course."""
    enrollment = db.scalar(
        select(Enrollment).where(
            Enrollment.user_id == user_id,
            Enrollment.course_id == course_id,
        )
    )
    if enrollment is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Enrollment not found.",
        )

    db.delete(enrollment)
    db.commit()
