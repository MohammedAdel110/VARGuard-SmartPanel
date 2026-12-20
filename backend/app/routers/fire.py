"""Fire Alarm state, history, acknowledge, and safe reset endpoints."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import Engineer, FireAlarmEvent, ensure_utc
from app.schemas import FireAcknowledgeRequest, FireResetRequest
from app.security import get_current_user, require_admin
from app.services.fire_alarm import (
    acknowledge_fire_alarm,
    get_or_create_fire_state,
    reset_fire_alarm,
    serialize_fire_state,
)

router = APIRouter(prefix="/api/v1/fire", tags=["Fire Safety"])


@router.get("/state")
async def get_fire_state(db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    fire = await get_or_create_fire_state(db)
    return serialize_fire_state(fire)


@router.get("/events")
async def list_fire_events(
    limit: int = Query(default=50, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    res = await db.execute(select(FireAlarmEvent).order_by(desc(FireAlarmEvent.timestamp)).limit(limit))
    return [
        {
            "id": ev.id,
            "timestamp": ensure_utc(ev.timestamp).isoformat() if ev.timestamp else None,
            "action": ev.action,
            "zone": ev.zone,
            "smoke_level_ppm": ev.smoke_level_ppm,
            "engineer_id": ev.engineer_id,
            "engineer_name": ev.engineer_name,
            "notes": ev.notes,
        }
        for ev in res.scalars().all()
    ]


@router.post("/acknowledge")
async def post_acknowledge_fire(
    payload: FireAcknowledgeRequest,
    current_user: Engineer = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Step 1: Any authenticated role can acknowledge and silence the siren.

    Automatically attributes the logged-in user's identity (name & biometric_id).
    """
    return await acknowledge_fire_alarm(db, engineer=current_user, notes=payload.notes)


@router.post("/reset")
async def post_reset_fire(
    payload: FireResetRequest,
    current_user: Engineer = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Step 2: Safe Fire Reset requires ADMIN or SUPER_ADMIN."""
    engineer = current_user
    if payload.engineer_id is not None and payload.engineer_id != current_user.id:
        chosen = await db.get(Engineer, payload.engineer_id)
        if chosen is None or not chosen.is_active:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Authorized engineer not found.",
            )
        engineer = chosen
    return await reset_fire_alarm(
        db,
        engineer=engineer,
        notes=payload.notes,
        confirm_safe=payload.confirm_safe,
    )
