import uuid
from typing import Annotated

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import decode_access_token, verify_csrf_token
from app.db.session import get_db
from app.models.user import User
from app.services.ai_providers import (
    EmbeddingProvider,
    LLMProvider,
    get_embedding_provider,
    get_llm_provider,
)
from app.services.auth_service import get_user_by_id
from app.services.storage_service import ObjectStorageProvider, get_storage_provider

_SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})
DbSession = Annotated[Session, Depends(get_db)]
StorageProviderDep = Annotated[ObjectStorageProvider, Depends(get_storage_provider)]
EmbeddingProviderDep = Annotated[EmbeddingProvider, Depends(get_embedding_provider)]
LLMProviderDep = Annotated[LLMProvider, Depends(get_llm_provider)]


def _extract_bearer_token(request: Request) -> str | None:
    auth_header = request.headers.get("Authorization")
    if not auth_header:
        return None
    scheme, _, token = auth_header.partition(" ")
    if scheme.lower() != "bearer" or not token:
        return None
    return token.strip()


def enforce_csrf_if_cookie_auth(request: Request) -> None:
    """
    Enforce double-submit CSRF token validation on state-changing requests
    that authenticate via cookies rather than an explicit Authorization Bearer header.
    """
    if request.method in _SAFE_METHODS:
        return

    if _extract_bearer_token(request) is not None:
        return

    cookie_token = request.cookies.get(settings.CSRF_COOKIE_NAME)
    header_token = request.headers.get("X-CSRF-Token")
    if not verify_csrf_token(cookie_token, header_token):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="CSRF verification failed.",
        )


def get_current_user(
    request: Request,
    db: DbSession,
) -> User:
    """
    Resolve and validate the currently authenticated active user from either:
    1. Authorization: Bearer <jwt> header (API clients / tests), or
    2. HttpOnly access cookie (browser clients), with CSRF protection on mutations.
    """
    bearer_token = _extract_bearer_token(request)
    cookie_token = request.cookies.get(settings.AUTH_COOKIE_NAME)

    if bearer_token is not None:
        token = bearer_token
    elif cookie_token is not None:
        enforce_csrf_if_cookie_auth(request)
        token = cookie_token
    else:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    payload = decode_access_token(token)
    if payload is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        user_id = uuid.UUID(str(payload["sub"]))
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token subject.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    user = get_user_by_id(db, user_id)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account not found.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is inactive.",
        )

    return user


CurrentUser = Annotated[User, Depends(get_current_user)]
