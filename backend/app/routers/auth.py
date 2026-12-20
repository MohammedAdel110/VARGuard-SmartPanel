"""Authentication & Self-Service Profile endpoints (Unified Login, JWT Me, Password & Profile)."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Body, Depends, File, HTTPException, UploadFile, status
from pydantic import ValidationError
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import AccessState, Engineer, utcnow
from app.schemas import (
    ChangePasswordRequest,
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

router = APIRouter(prefix="/api/v1", tags=["Authentication & Profile"])

ALLOWED_SELF_PROFILE_FIELDS = frozenset({"phone"})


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
    db: AsyncSession = Depends(get_db),
) -> TokenResponse:
    """Authenticate by email (case-insensitive) or biometric_id + password."""
    clean_id = payload.identifier.strip()
    lower_id = clean_id.lower()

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
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid biometric ID / email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is deactivated. Contact an administrator.",
        )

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


@router.post("/auth/change-password")
async def change_password(
    payload: ChangePasswordRequest,
    current_user: Engineer = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Allow any logged-in user to update their own password after verifying current_password."""
    if not verify_password(payload.current_password, current_user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )

    current_user.password_hash = hash_password(payload.new_password)
    current_user.updated_at = utcnow()
    await db.commit()
    return {"status": "ok", "message": "Password updated successfully."}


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
