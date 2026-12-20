"""Authentication & Role-Based Access Control (RBAC) for VARGuard Smart Panel.

Provides:
- bcrypt password hashing & verification
- HS256 JWT access token creation & validation (configurable via JWT_EXPIRE_HOURS, default 720h / 30d)
- Strict FastAPI RBAC dependencies (`get_current_user`, `require_admin`, `require_super_admin`, `require_roles`)
- Optional constant-time `X-Hardware-Key` guard for `/api/v1/hardware/*` edge ingestion
"""

from __future__ import annotations

import hmac
from datetime import datetime, timedelta, timezone
from typing import Any, Callable

import bcrypt
import jwt
from fastapi import Depends, Header, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.database import get_db
from app.models import Engineer

ROLE_SUPER_ADMIN = "SUPER_ADMIN"
ROLE_ADMIN = "ADMIN"
ROLE_ENGINEER = "ENGINEER"
VALID_ROLES: tuple[str, ...] = (ROLE_SUPER_ADMIN, ROLE_ADMIN, ROLE_ENGINEER)

bearer_scheme = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    """Return a salted bcrypt hash for the given plaintext password."""
    salt = bcrypt.gensalt(rounds=12)
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")


def verify_password(plain_password: str, password_hash: str | None) -> bool:
    """Safely verify a plaintext password against a stored bcrypt hash."""
    if not plain_password or not password_hash:
        return False
    try:
        return bcrypt.checkpw(
            plain_password.encode("utf-8"),
            password_hash.encode("utf-8"),
        )
    except (ValueError, TypeError):
        return False


def create_access_token(user: Engineer) -> str:
    """Issue a signed HS256 JWT for the authenticated Engineer."""
    settings = get_settings()
    now = datetime.now(timezone.utc)
    exp = now + timedelta(hours=settings.jwt_expire_hours)
    payload: dict[str, Any] = {
        "sub": str(user.id),
        "biometric_id": user.biometric_id,
        "role": user.role,
        "team": user.team,
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
    }
    return jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> dict[str, Any]:
    """Decode and validate an HS256 JWT access token."""
    settings = get_settings()
    try:
        payload = jwt.decode(
            token,
            settings.jwt_secret_key,
            algorithms=[settings.jwt_algorithm],
            options={"require": ["sub", "exp"]},
        )
        return dict(payload)
    except jwt.ExpiredSignatureError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired. Please sign in again.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc
    except jwt.InvalidTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> Engineer:
    """Resolve and authenticate the current active user from Authorization: Bearer <token>."""
    if credentials is None or credentials.scheme.lower() != "bearer" or not credentials.credentials.strip():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Provide Authorization: Bearer <token>.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    payload = decode_access_token(credentials.credentials.strip())
    raw_sub = payload.get("sub")
    try:
        user_id = int(str(raw_sub))
    except (TypeError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication subject.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    user = await db.get(Engineer, user_id)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authenticated account no longer exists.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account is inactive. Contact an administrator.",
        )

    return user


def require_roles(*allowed_roles: str) -> Callable[..., Any]:
    """Dependency factory enforcing that the authenticated user holds one of `allowed_roles`."""
    allowed_set = set(allowed_roles)

    async def _role_guard(current_user: Engineer = Depends(get_current_user)) -> Engineer:
        if current_user.role not in allowed_set:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Insufficient permissions for this action.",
            )
        return current_user

    return _role_guard


require_admin = require_roles(ROLE_ADMIN, ROLE_SUPER_ADMIN)
require_super_admin = require_roles(ROLE_SUPER_ADMIN)


def _verify_key(provided: str | None, expected: str, header_name: str) -> None:
    """Enforce constant-time HMAC comparison whenever an API key is configured."""
    expected_clean = expected.strip()
    if not expected_clean:
        # Optional enforcement: when unset in local lab/dev env, allow seamlessly
        return

    if not provided or not hmac.compare_digest(provided.strip(), expected_clean):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Missing or invalid {header_name} authentication header.",
        )


async def require_hardware_key(
    x_hardware_key: str | None = Header(default=None, alias="X-Hardware-Key"),
) -> None:
    """Guard for /api/v1/hardware/* edge ingestion endpoints."""
    settings = get_settings()
    _verify_key(x_hardware_key, settings.hardware_api_key, "X-Hardware-Key")
