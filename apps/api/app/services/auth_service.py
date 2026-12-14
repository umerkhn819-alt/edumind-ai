import uuid

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.security import (
    hash_password,
    normalize_email,
    password_needs_rehash,
    verify_dummy_password,
    verify_password,
)
from app.models.user import User
from app.schemas.auth import (
    UserLoginRequest,
    UserPreferencesUpdateRequest,
    UserRegisterRequest,
)


def get_user_by_email(db: Session, email: str) -> User | None:
    """Fetch a user by normalized email address."""
    normalized = normalize_email(email)
    return db.scalar(select(User).where(User.email == normalized))


def get_user_by_id(db: Session, user_id: uuid.UUID) -> User | None:
    """Fetch a user by UUID primary key."""
    return db.get(User, user_id)


def register_user(db: Session, payload: UserRegisterRequest) -> User:
    """
    Register a new student account with normalized email and Argon2 password hash.
    Raises 409 Conflict if the email is already registered.
    """
    normalized_email = normalize_email(str(payload.email))
    existing = get_user_by_email(db, normalized_email)
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    user = User(
        email=normalized_email,
        full_name=payload.full_name,
        hashed_password=hash_password(payload.password),
        is_active=True,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        ) from exc

    db.refresh(user)
    return user


def authenticate_user(db: Session, payload: UserLoginRequest) -> User:
    """
    Validate student credentials against stored Argon2 hash.
    Uses a dummy hash verification when the email does not exist to prevent timing enumeration.
    """
    normalized_email = normalize_email(str(payload.email))
    user = get_user_by_email(db, normalized_email)

    if user is None:
        verify_dummy_password(payload.password)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not verify_password(payload.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account has been deactivated.",
        )

    # Transparently upgrade password hash if Argon2 parameters have strengthened
    if password_needs_rehash(user.hashed_password):
        user.hashed_password = hash_password(payload.password)
        db.commit()
        db.refresh(user)

    return user


def update_user_preferences(
    db: Session,
    user: User,
    payload: UserPreferencesUpdateRequest,
) -> User:
    """Persist updated academic profile and study preferences for the user."""
    update_data = payload.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(user, field, value)
    db.commit()
    db.refresh(user)
    return user
