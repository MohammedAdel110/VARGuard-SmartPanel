"""Authorized Engineers & Team RBAC management, validated photo uploads & orphaned file cleanup."""

from __future__ import annotations

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from sqlalchemy import asc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import AccessState, Engineer, utcnow
from app.schemas import EngineerCreate, EngineerOut, EngineerUpdate
from app.security import (
    ROLE_ADMIN,
    ROLE_ENGINEER,
    ROLE_SUPER_ADMIN,
    get_current_user,
    hash_password,
    require_admin,
)
from app.services.storage import (
    delete_upload_file,
    save_fallback_avatar,
    save_validated_engineer_photo,
)
from app.ws.manager import ws_manager

router = APIRouter(prefix="/api/v1/engineers", tags=["Authorized Engineers"])


async def _active_super_admin_count(
    db: AsyncSession,
    exclude_engineer_id: int | None = None,
) -> int:
    stmt = select(func.count(Engineer.id)).where(
        Engineer.role == ROLE_SUPER_ADMIN,
        Engineer.is_active.is_(True),
    )
    if exclude_engineer_id is not None:
        stmt = stmt.where(Engineer.id != exclude_engineer_id)
    res = await db.execute(stmt)
    return int(res.scalar() or 0)


async def _sync_live_access_state(db: AsyncSession, eng: Engineer) -> None:
    """Keep live AccessState in sync if this engineer currently has the panel open."""
    access_state = await db.get(AccessState, 1)
    if (
        access_state is not None
        and access_state.opened_by_engineer_id == eng.id
        and access_state.door_state in ("OPEN", "DOOR_AJAR")
    ):
        access_state.opened_by_name = eng.full_name
        access_state.opened_by_role = eng.role
        access_state.opened_by_photo_url = eng.photo_url
        access_state.updated_at = eng.updated_at


def _enforce_target_hierarchy(actor: Engineer, target: Engineer) -> None:
    """Enforce that ADMIN can only manage ENGINEER targets; SUPER_ADMIN can manage all."""
    if actor.role == ROLE_SUPER_ADMIN:
        return
    if actor.role == ROLE_ADMIN and target.role != ROLE_ENGINEER:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admins can only manage ENGINEER accounts.",
        )


@router.get("", response_model=list[EngineerOut])
async def list_engineers(
    current_user: Engineer = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[Engineer]:
    """List users: SUPER_ADMIN & ADMIN see all teams; ENGINEER sees only teammates in their team."""
    stmt = select(Engineer).order_by(asc(Engineer.id))
    if current_user.role == ROLE_ENGINEER:
        stmt = stmt.where(Engineer.team == current_user.team)
    res = await db.execute(stmt)
    return list(res.scalars().all())


@router.get("/{engineer_id}", response_model=EngineerOut)
async def get_engineer(
    engineer_id: int,
    current_user: Engineer = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Engineer:
    eng = await db.get(Engineer, engineer_id)
    if eng is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Engineer not found.")
    if current_user.role == ROLE_ENGINEER and eng.team != current_user.team:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Engineers can only view teammates within their own team.",
        )
    return eng


@router.post(
    "",
    response_model=EngineerOut,
    status_code=status.HTTP_201_CREATED,
)
async def create_engineer(
    payload: EngineerCreate,
    current_user: Engineer = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> Engineer:
    """Create a user. ADMIN can only create ENGINEER; SUPER_ADMIN can create any role."""
    if current_user.role == ROLE_ADMIN and payload.role != ROLE_ENGINEER:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admins can only create ENGINEER accounts.",
        )

    clean_bio = payload.biometric_id.strip()
    existing = await db.execute(
        select(Engineer).where(func.lower(Engineer.biometric_id) == clean_bio.lower())
    )
    if existing.scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Biometric ID '{clean_bio}' is already registered.",
        )

    clean_email = payload.email.strip().lower() if payload.email else None
    if clean_email:
        dup_email = await db.execute(
            select(Engineer).where(func.lower(Engineer.email) == clean_email)
        )
        if dup_email.scalar_one_or_none() is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Email '{clean_email}' is already registered.",
            )

    fallback_url = save_fallback_avatar(payload.full_name)
    eng = Engineer(
        biometric_id=clean_bio,
        full_name=payload.full_name.strip(),
        role=payload.role,
        team=payload.team.strip(),
        department=payload.department.strip(),
        email=clean_email,
        phone=payload.phone.strip() if payload.phone else None,
        photo_url=fallback_url,
        password_hash=hash_password(payload.password),
        is_admin=payload.role in (ROLE_ADMIN, ROLE_SUPER_ADMIN),
        is_active=payload.is_active,
    )
    db.add(eng)
    await db.commit()
    await db.refresh(eng)
    return eng


@router.patch(
    "/{engineer_id}",
    response_model=EngineerOut,
)
async def update_engineer(
    engineer_id: int,
    payload: EngineerUpdate,
    current_user: Engineer = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> Engineer:
    eng = await db.get(Engineer, engineer_id)
    if eng is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Engineer not found.")

    _enforce_target_hierarchy(current_user, eng)

    updates = payload.model_dump(exclude_unset=True)

    # ADMIN cannot promote an engineer to ADMIN or SUPER_ADMIN
    if current_user.role == ROLE_ADMIN and "role" in updates and updates["role"] != ROLE_ENGINEER:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admins cannot assign ADMIN or SUPER_ADMIN roles.",
        )

    # Protect last active SUPER_ADMIN from being demoted or deactivated
    next_role = updates.get("role", eng.role)
    next_is_active = updates.get("is_active", eng.is_active)
    if eng.role == ROLE_SUPER_ADMIN and eng.is_active and (
        next_role != ROLE_SUPER_ADMIN or not next_is_active
    ):
        remaining_super_admins = await _active_super_admin_count(db, exclude_engineer_id=eng.id)
        if remaining_super_admins == 0:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Cannot demote or deactivate the last active SUPER_ADMIN.",
            )

    if "biometric_id" in updates and updates["biometric_id"].lower() != eng.biometric_id.lower():
        dup = await db.execute(
            select(Engineer).where(
                func.lower(Engineer.biometric_id) == updates["biometric_id"].strip().lower(),
                Engineer.id != eng.id,
            )
        )
        if dup.scalar_one_or_none() is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Biometric ID '{updates['biometric_id']}' is already registered.",
            )

    if "email" in updates and updates["email"] is not None:
        clean_email = updates["email"].strip().lower()
        updates["email"] = clean_email or None
        if clean_email:
            dup_email = await db.execute(
                select(Engineer).where(
                    func.lower(Engineer.email) == clean_email,
                    Engineer.id != eng.id,
                )
            )
            if dup_email.scalar_one_or_none() is not None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Email '{clean_email}' is already registered.",
                )

    new_password = updates.pop("password", None)
    password_changed = new_password is not None
    if new_password is not None:
        eng.password_hash = hash_password(new_password)
        eng.token_version = int(eng.token_version or 1) + 1

    for key, val in updates.items():
        if isinstance(val, str):
            val = val.strip()
        setattr(eng, key, val)

    eng.is_admin = eng.role in (ROLE_ADMIN, ROLE_SUPER_ADMIN)
    eng.updated_at = utcnow()
    if "full_name" in updates or "role" in updates:
        await _sync_live_access_state(db, eng)
    await db.commit()
    await db.refresh(eng)

    if not eng.is_active:
        await ws_manager.disconnect_user(eng.id, reason="Account deactivated.")
    elif password_changed:
        await ws_manager.disconnect_user(eng.id, reason="Password changed.")

    return eng


@router.post(
    "/{engineer_id}/photo",
    response_model=EngineerOut,
)
async def upload_engineer_photo(
    engineer_id: int,
    file: UploadFile = File(...),
    current_user: Engineer = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> Engineer:
    eng = await db.get(Engineer, engineer_id)
    if eng is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Engineer not found.")

    _enforce_target_hierarchy(current_user, eng)

    old_photo_url = eng.photo_url
    photo_url = await save_validated_engineer_photo(file)
    eng.photo_url = photo_url
    eng.updated_at = utcnow()
    await _sync_live_access_state(db, eng)
    await db.commit()
    await db.refresh(eng)

    if old_photo_url and old_photo_url != photo_url:
        delete_upload_file(old_photo_url)

    return eng


@router.delete(
    "/{engineer_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_engineer(
    engineer_id: int,
    current_user: Engineer = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> None:
    eng = await db.get(Engineer, engineer_id)
    if eng is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Engineer not found.")

    _enforce_target_hierarchy(current_user, eng)

    if eng.role == ROLE_SUPER_ADMIN and eng.is_active:
        remaining_super_admins = await _active_super_admin_count(db, exclude_engineer_id=eng.id)
        if remaining_super_admins == 0:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Cannot delete the last active SUPER_ADMIN.",
            )

    deleted_id = eng.id
    old_photo_url = eng.photo_url
    await db.delete(eng)
    await db.commit()

    await ws_manager.disconnect_user(deleted_id, reason="Account deleted.")

    if old_photo_url:
        delete_upload_file(old_photo_url)
