"""Simulator & Demo Control endpoints (time-lapse aging, demo thresholds, triggers)."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import asc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.database import get_db
from app.models import Engineer, utcnow
from app.schemas import SimulatorSettingsUpdate
from app.security import ROLE_ADMIN, ROLE_SUPER_ADMIN, get_optional_current_user, require_admin
from app.services.maintenance import trigger_maintenance_due_demo
from app.services.telemetry import get_or_create_hardware_status, serialize_hardware_status
from app.ws.manager import ws_manager

router = APIRouter(prefix="/api/v1/simulator", tags=["Simulator & Demo Controls"])


@router.get("/settings")
async def get_simulator_settings(db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    hw = await get_or_create_hardware_status(db)
    return {
        "time_lapse_multiplier": hw.time_lapse_multiplier,
        "door_ajar_threshold_seconds": hw.door_ajar_threshold_seconds,
        "heartbeat_timeout_seconds": hw.heartbeat_timeout_seconds,
        "kiosk_idle_timeout_seconds": hw.kiosk_idle_timeout_seconds,
    }


@router.get("/biometric-roster")
async def get_simulator_biometric_roster(
    current_user: Engineer | None = Depends(get_optional_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    """Read-only biometric ID list for /simulator demos.

    Requires ADMIN or SUPER_ADMIN authentication in production (APP_ENV=production)
    to prevent PII/biometric ID disclosure.
    """
    if get_settings().is_production:
        if current_user is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication required to access biometric roster in production.",
                headers={"WWW-Authenticate": "Bearer"},
            )
        if current_user.role not in (ROLE_ADMIN, ROLE_SUPER_ADMIN):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Admin privileges required to access biometric roster in production.",
            )

    res = await db.execute(
        select(Engineer)
        .where(Engineer.is_active.is_(True))
        .order_by(asc(Engineer.id))
    )
    return [
        {
            "id": e.id,
            "biometric_id": e.biometric_id,
            "full_name": e.full_name,
            "is_active": e.is_active,
        }
        for e in res.scalars().all()
    ]


@router.patch("/settings", dependencies=[Depends(require_admin)])
async def update_simulator_settings(
    payload: SimulatorSettingsUpdate,
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    hw = await get_or_create_hardware_status(db)
    if payload.time_lapse_multiplier is not None:
        hw.time_lapse_multiplier = payload.time_lapse_multiplier
    if payload.door_ajar_threshold_seconds is not None:
        hw.door_ajar_threshold_seconds = payload.door_ajar_threshold_seconds
    if payload.heartbeat_timeout_seconds is not None:
        hw.heartbeat_timeout_seconds = payload.heartbeat_timeout_seconds
    if payload.kiosk_idle_timeout_seconds is not None:
        hw.kiosk_idle_timeout_seconds = payload.kiosk_idle_timeout_seconds

    hw.updated_at = utcnow()
    await db.commit()

    serialized = serialize_hardware_status(hw)
    await ws_manager.broadcast("config_update", serialized)
    return {
        "time_lapse_multiplier": hw.time_lapse_multiplier,
        "door_ajar_threshold_seconds": hw.door_ajar_threshold_seconds,
        "heartbeat_timeout_seconds": hw.heartbeat_timeout_seconds,
        "kiosk_idle_timeout_seconds": hw.kiosk_idle_timeout_seconds,
    }


@router.post("/trigger-maintenance-due", dependencies=[Depends(require_admin)])
async def post_trigger_maintenance_due(db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    return await trigger_maintenance_due_demo(db)
