"""Authentication & Self-Service Profile endpoints (Unified Login, JWT Me, Password & Profile)."""

from __future__ import annotations

from collections import OrderedDict, deque
import ipaddress
import math
import threading
import time
from typing import Any

from fastapi import APIRouter, Body, Depends, File, HTTPException, Request, UploadFile, status
from pydantic import ValidationError
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.database import get_db
from app.models import AccessState, Engineer, utcnow
from app.schemas import (
    ChangePasswordRequest,
    ChangePasswordResponse,
    EngineerOut,
    LoginRequest,
    ProfileSelfUpdate,
    TokenResponse,
)
from app.security import (
    create_access_token,
    get_current_user,
    hash_password,
    verify_password,
)
from app.services.storage import delete_upload_file, save_validated_engineer_photo
from app.ws.manager import ws_manager

router = APIRouter(prefix="/api/v1", tags=["Authentication & Profile"])

ALLOWED_SELF_PROFILE_FIELDS = frozenset({"phone"})


MAX_RATE_LIMIT_KEYS = 10_000


class LoginRateLimiter:
    """Thread-safe in-memory sliding-window rate limiter for failed login attempts.

    Enforces:
    - Per-(client_ip, identifier) limit (`max_attempts`) to protect individual accounts
      without locking out unrelated users behind a shared NAT/proxy.
    - Higher per-IP cap (`max_attempts * 3`) to prevent credential spraying across accounts.
    - Bounded key storage (LRU/stale eviction above `max_keys`) to prevent unbounded memory growth.
    """

    def __init__(self, max_keys: int = MAX_RATE_LIMIT_KEYS) -> None:
        self._lock = threading.Lock()
        self._max_keys = max(1, max_keys)
        self._pair_failures: OrderedDict[tuple[str, str], deque[float]] = OrderedDict()
        self._ip_failures: OrderedDict[str, deque[float]] = OrderedDict()

    def _prune_locked(self, bucket: deque[float], cutoff: float) -> None:
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()

    def _evict_if_needed_locked(
        self,
        store: OrderedDict[Any, deque[float]],
        cutoff: float,
    ) -> None:
        # First drop stale oldest buckets from the front (LRU-ordered)
        while store:
            oldest_key, oldest_bucket = next(iter(store.items()))
            self._prune_locked(oldest_bucket, cutoff)
            if not oldest_bucket:
                store.pop(oldest_key, None)
            else:
                break
        # Hard cap: evict oldest entries if still at or above capacity
        while len(store) >= self._max_keys:
            store.popitem(last=False)

    def _check_store_locked(
        self,
        store: OrderedDict[Any, deque[float]],
        key: Any,
        *,
        limit: int,
        cutoff: float,
        ts: float,
        window: float,
    ) -> int | None:
        bucket = store.get(key)
        if not bucket:
            return None
        self._prune_locked(bucket, cutoff)
        if not bucket:
            store.pop(key, None)
            return None
        if len(bucket) >= limit:
            return max(1, math.ceil(window - (ts - bucket[0])))
        return None

    def _record_in_store_locked(
        self,
        store: OrderedDict[Any, deque[float]],
        key: Any,
        *,
        cutoff: float,
        ts: float,
    ) -> None:
        bucket = store.get(key)
        if bucket is None:
            self._evict_if_needed_locked(store, cutoff)
            bucket = deque()
            store[key] = bucket
        else:
            self._prune_locked(bucket, cutoff)
            store.move_to_end(key)
        bucket.append(ts)

    def check(self, client_ip: str, identifier: str = "", *, now: float | None = None) -> int | None:
        """Return Retry-After seconds if rate-limited, otherwise None."""
        settings = get_settings()
        max_attempts = settings.login_rate_limit_max_attempts
        ip_cap = max_attempts * 3
        window = float(settings.login_rate_limit_window_seconds)
        ts = time.monotonic() if now is None else now
        cutoff = ts - window
        norm_id = identifier.strip().lower()

        with self._lock:
            pair_retry = (
                self._check_store_locked(
                    self._pair_failures,
                    (client_ip, norm_id),
                    limit=max_attempts,
                    cutoff=cutoff,
                    ts=ts,
                    window=window,
                )
                if norm_id
                else None
            )
            ip_retry = self._check_store_locked(
                self._ip_failures,
                client_ip,
                limit=ip_cap,
                cutoff=cutoff,
                ts=ts,
                window=window,
            )
            if pair_retry is not None and ip_retry is not None:
                return max(pair_retry, ip_retry)
            return pair_retry if pair_retry is not None else ip_retry

    def record_failure(self, client_ip: str, identifier: str = "", *, now: float | None = None) -> None:
        settings = get_settings()
        window = float(settings.login_rate_limit_window_seconds)
        ts = time.monotonic() if now is None else now
        cutoff = ts - window
        norm_id = identifier.strip().lower()

        with self._lock:
            if norm_id:
                self._record_in_store_locked(
                    self._pair_failures,
                    (client_ip, norm_id),
                    cutoff=cutoff,
                    ts=ts,
                )
            self._record_in_store_locked(
                self._ip_failures,
                client_ip,
                cutoff=cutoff,
                ts=ts,
            )

    def record_success(self, client_ip: str, identifier: str = "") -> None:
        """Clear the `(client_ip, identifier)` failure bucket on successful login."""
        norm_id = identifier.strip().lower()
        if not norm_id:
            return
        with self._lock:
            self._pair_failures.pop((client_ip, norm_id), None)

    def reset(self, client_ip: str | None = None, identifier: str | None = None) -> None:
        with self._lock:
            if client_ip is None:
                self._pair_failures.clear()
                self._ip_failures.clear()
            elif identifier is not None:
                self._pair_failures.pop((client_ip, identifier.strip().lower()), None)
            else:
                self._ip_failures.pop(client_ip, None)
                stale_pair_keys = [k for k in self._pair_failures if k[0] == client_ip]
                for key in stale_pair_keys:
                    self._pair_failures.pop(key, None)


login_rate_limiter = LoginRateLimiter()


def _is_loopback_host(host: str) -> bool:
    clean = host.strip()
    if not clean:
        return False
    if clean.lower() == "localhost":
        return True
    try:
        ip = ipaddress.ip_address(clean)
        if ip.is_loopback:
            return True
        if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
            return ip.ipv4_mapped.is_loopback
        return False
    except ValueError:
        return False


def _parse_valid_ip(candidate: str | None) -> str | None:
    if not candidate:
        return None
    clean = candidate.strip()
    if not clean:
        return None
    try:
        return str(ipaddress.ip_address(clean))
    except ValueError:
        return None


def _extract_client_ip(request: Request) -> str:
    """Extract real client IP safely, trusting Cloudflare/proxy headers ONLY from loopback."""
    direct_host = request.client.host.strip() if (request.client and request.client.host) else ""
    if not direct_host:
        return "unknown"

    if _is_loopback_host(direct_host):
        cf_ip = _parse_valid_ip(request.headers.get("cf-connecting-ip"))
        if cf_ip is not None:
            return cf_ip

        xff = request.headers.get("x-forwarded-for", "")
        if xff:
            first_hop = _parse_valid_ip(xff.split(",", 1)[0])
            if first_hop is not None:
                return first_hop

    return direct_host


async def _sync_live_access_photo(db: AsyncSession, eng: Engineer) -> None:
    access_state = await db.get(AccessState, 1)
    if (
        access_state is not None
        and access_state.opened_by_engineer_id == eng.id
        and access_state.door_state in ("OPEN", "DOOR_AJAR")
    ):
        access_state.opened_by_photo_url = eng.photo_url
        access_state.updated_at = eng.updated_at


@router.post("/auth/login", response_model=TokenResponse)
async def login(
    payload: LoginRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> TokenResponse:
    """Authenticate by email (case-insensitive) or biometric_id + password."""
    clean_id = payload.identifier.strip()
    lower_id = clean_id.lower()
    client_ip = _extract_client_ip(request)
    retry_after = login_rate_limiter.check(client_ip, lower_id)
    if retry_after is not None:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many failed login attempts. Please try again later.",
            headers={"Retry-After": str(retry_after)},
        )

    res = await db.execute(
        select(Engineer).where(
            or_(
                func.lower(Engineer.email) == lower_id,
                func.lower(Engineer.biometric_id) == lower_id,
            )
        )
    )
    user = res.scalar_one_or_none()

    if user is None or not verify_password(payload.password, user.password_hash):
        login_rate_limiter.record_failure(client_ip, lower_id)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid biometric ID / email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user.is_active:
        login_rate_limiter.record_failure(client_ip, lower_id)
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is deactivated. Contact an administrator.",
        )

    login_rate_limiter.record_success(client_ip, lower_id)
    token = create_access_token(user)
    return TokenResponse(
        access_token=token,
        token_type="bearer",
        user=EngineerOut.model_validate(user),
    )


@router.get("/auth/me", response_model=EngineerOut)
async def get_auth_me(
    current_user: Engineer = Depends(get_current_user),
) -> Engineer:
    """Return the authenticated user's profile."""
    return current_user


@router.post("/auth/change-password", response_model=ChangePasswordResponse)
async def change_password(
    payload: ChangePasswordRequest,
    current_user: Engineer = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ChangePasswordResponse:
    """Allow any logged-in user to update their own password after verifying current_password.

    Increments `token_version`, revokes active WebSocket sessions for this user, and returns
    a freshly signed `access_token` so the initiating device stays logged in while all other
    previously issued tokens are immediately invalidated.
    """
    if not verify_password(payload.current_password, current_user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )

    current_user.password_hash = hash_password(payload.new_password)
    current_user.token_version = int(current_user.token_version or 1) + 1
    current_user.updated_at = utcnow()
    await db.commit()
    await db.refresh(current_user)

    await ws_manager.disconnect_user(current_user.id, reason="Password changed.")
    fresh_token = create_access_token(current_user)
    return ChangePasswordResponse(
        status="ok",
        message="Password updated successfully.",
        access_token=fresh_token,
        token_type="bearer",
    )


@router.patch("/profile/me", response_model=EngineerOut)
async def update_my_profile(
    raw_body: dict[str, Any] = Body(...),
    current_user: Engineer = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Engineer:
    """Allow any logged-in user to update ONLY non-core personal fields (phone).

    Explicitly rejects (403 Forbidden) attempts to mutate core fields such as
    full_name, role, team, department, biometric_id, email, is_active, or is_admin.
    """
    forbidden_keys = sorted(set(raw_body.keys()) - ALLOWED_SELF_PROFILE_FIELDS)
    if forbidden_keys:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Cannot modify restricted profile fields: {', '.join(forbidden_keys)}.",
        )

    try:
        validated = ProfileSelfUpdate.model_validate(raw_body)
    except ValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=exc.errors(),
        ) from exc

    if "phone" in raw_body:
        current_user.phone = validated.phone
        current_user.updated_at = utcnow()
        await db.commit()
        await db.refresh(current_user)

    return current_user


@router.post("/profile/me/photo", response_model=EngineerOut)
async def upload_my_profile_photo(
    file: UploadFile = File(...),
    current_user: Engineer = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Engineer:
    """Allow any logged-in user to upload and update their own profile photo."""
    old_photo_url = current_user.photo_url
    photo_url = await save_validated_engineer_photo(file)
    current_user.photo_url = photo_url
    current_user.updated_at = utcnow()
    await _sync_live_access_photo(db, current_user)
    await db.commit()
    await db.refresh(current_user)

    if old_photo_url and old_photo_url != photo_url:
        delete_upload_file(old_photo_url)

    return current_user
