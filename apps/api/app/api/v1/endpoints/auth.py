from fastapi import APIRouter, Request, Response, status

from app.api.deps import CurrentUser, DbSession, enforce_csrf_if_cookie_auth
from app.core.config import settings
from app.core.security import create_access_token, generate_csrf_token
from app.schemas.auth import (
    AuthResponse,
    MessageResponse,
    UserLoginRequest,
    UserPreferencesUpdateRequest,
    UserPublic,
    UserRegisterRequest,
)
from app.services import auth_service

router = APIRouter()


def _set_auth_cookies(
    response: Response,
    access_token: str,
    csrf_token: str,
) -> None:
    max_age = settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60
    response.set_cookie(
        key=settings.AUTH_COOKIE_NAME,
        value=access_token,
        httponly=True,
        secure=settings.effective_cookie_secure,
        samesite=settings.COOKIE_SAMESITE,
        max_age=max_age,
        path="/",
    )
    response.set_cookie(
        key=settings.CSRF_COOKIE_NAME,
        value=csrf_token,
        httponly=False,
        secure=settings.effective_cookie_secure,
        samesite=settings.COOKIE_SAMESITE,
        max_age=max_age,
        path="/",
    )
    response.headers["X-CSRF-Token"] = csrf_token


def _clear_auth_cookies(response: Response) -> None:
    response.delete_cookie(
        key=settings.AUTH_COOKIE_NAME,
        path="/",
        secure=settings.effective_cookie_secure,
        samesite=settings.COOKIE_SAMESITE,
    )
    response.delete_cookie(
        key=settings.CSRF_COOKIE_NAME,
        path="/",
        secure=settings.effective_cookie_secure,
        samesite=settings.COOKIE_SAMESITE,
    )


@router.post(
    "/register",
    response_model=AuthResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register Student Account",
)
def register(
    payload: UserRegisterRequest,
    response: Response,
    db: DbSession,
) -> AuthResponse:
    """Register a new student, hash password with Argon2, and issue session cookies."""
    user = auth_service.register_user(db, payload)
    access_token = create_access_token(subject=user.id)
    csrf_token = generate_csrf_token()
    _set_auth_cookies(response, access_token, csrf_token)

    return AuthResponse(
        user=UserPublic.model_validate(user),
        csrf_token=csrf_token,
    )


@router.post(
    "/login",
    response_model=AuthResponse,
    status_code=status.HTTP_200_OK,
    summary="Student Login",
)
def login(
    payload: UserLoginRequest,
    response: Response,
    db: DbSession,
) -> AuthResponse:
    """Authenticate student credentials and set HttpOnly JWT + CSRF cookies."""
    user = auth_service.authenticate_user(db, payload)
    access_token = create_access_token(subject=user.id)
    csrf_token = generate_csrf_token()
    _set_auth_cookies(response, access_token, csrf_token)

    return AuthResponse(
        user=UserPublic.model_validate(user),
        csrf_token=csrf_token,
    )


@router.post(
    "/logout",
    response_model=MessageResponse,
    status_code=status.HTTP_200_OK,
    summary="Student Logout",
)
def logout(
    request: Request,
    response: Response,
) -> MessageResponse:
    """Clear authentication and CSRF cookies. Enforces CSRF if cookie-authenticated."""
    if request.cookies.get(settings.AUTH_COOKIE_NAME) is not None:
        enforce_csrf_if_cookie_auth(request)

    _clear_auth_cookies(response)
    return MessageResponse(message="Successfully logged out.")


@router.get(
    "/me",
    response_model=UserPublic,
    status_code=status.HTTP_200_OK,
    summary="Get Current Authenticated User",
)
def read_current_user(
    request: Request,
    response: Response,
    current_user: CurrentUser,
) -> UserPublic:
    """Return the authenticated student profile and ensure a CSRF token is present."""
    csrf_token = request.cookies.get(settings.CSRF_COOKIE_NAME)
    if not csrf_token:
        csrf_token = generate_csrf_token()
        response.set_cookie(
            key=settings.CSRF_COOKIE_NAME,
            value=csrf_token,
            httponly=False,
            secure=settings.effective_cookie_secure,
            samesite=settings.COOKIE_SAMESITE,
            max_age=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
            path="/",
        )
    response.headers["X-CSRF-Token"] = csrf_token
    return UserPublic.model_validate(current_user)


@router.patch(
    "/me",
    response_model=UserPublic,
    status_code=status.HTTP_200_OK,
    summary="Update Current User Profile & Preferences",
)
def update_current_user(
    payload: UserPreferencesUpdateRequest,
    db: DbSession,
    current_user: CurrentUser,
) -> UserPublic:
    """Update academic profile and study preferences for the authenticated student."""
    updated = auth_service.update_user_preferences(db, current_user, payload)
    return UserPublic.model_validate(updated)
