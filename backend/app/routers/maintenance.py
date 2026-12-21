"""Maintenance scheduling, due status, and maintenance logbook endpoints."""

from __future__ import annotations

import json
from datetime import timedelta
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import Engineer, MaintenanceLog, ensure_utc, utcnow
from app.schemas import MaintenanceCompleteRequest, MaintenanceScheduleUpdate
from app.security import get_current_user, require_admin
from app.services.maintenance import (
    complete_maintenance,
    evaluate_maintenance_status,
    get_or_create_schedule,
    serialize_schedule,
)
from app.services.notifications import notification_service
from app.ws.manager import ws_manager

router = APIRouter(prefix="/api/v1/maintenance", tags=["Maintenance"])


@router.get("/schedule")
async def get_maintenance_schedule(db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    sched, _, _ = await evaluate_maintenance_status(db, commit=False, emit_notifications=False)
    return serialize_schedule(sched)


@router.patch("/schedule", dependencies=[Depends(require_admin)])
async def update_maintenance_schedule(
    payload: MaintenanceScheduleUpdate,
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    sched = await get_or_create_schedule(db)
    if payload.interval_days is not None:
        sched.interval_days = payload.interval_days
        last_done = ensure_utc(sched.last_maintenance_at) or utcnow()
        sched.next_due_at = last_done + timedelta(days=sched.interval_days)
    if payload.interval_operating_hours is not None:
        sched.interval_operating_hours = payload.interval_operating_hours

    sched.updated_at = utcnow()
    sched, _, pending = await evaluate_maintenance_status(db, commit=False)
    await db.commit()
    await notification_service.dispatch(db, pending)

    serialized = serialize_schedule(sched)
    await ws_manager.broadcast("maintenance_update", serialized)
    return serialized


@router.get("/logs", dependencies=[Depends(get_current_user)])
async def list_maintenance_logs(
    limit: int = Query(default=50, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    res = await db.execute(select(MaintenanceLog).order_by(desc(MaintenanceLog.performed_at)).limit(limit))
    return [
        {
            "id": log.id,
            "performed_at": ensure_utc(log.performed_at).isoformat() if log.performed_at else None,
            "maintenance_type": log.maintenance_type,
            "engineer_id": log.engineer_id,
            "engineer_name": log.engineer_name,
            "signature": log.signature,
            "component_id": log.component_id,
            "component_code": log.component_code,
            "notes": log.notes,
            "checklist": json.loads(log.checklist_json or "[]"),
        }
        for log in res.scalars().all()
    ]


@router.post(
    "/complete",
    status_code=status.HTTP_201_CREATED,
)
async def post_complete_maintenance(
    payload: MaintenanceCompleteRequest,
    current_user: Engineer = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    engineer = current_user
    if payload.engineer_id is not None and payload.engineer_id != current_user.id:
        chosen = await db.get(Engineer, payload.engineer_id)
        if chosen is None or not chosen.is_active:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Authorized engineer not found.",
            )
        engineer = chosen

    log, sched = await complete_maintenance(db, payload, engineer)
    return {
        "log": {
            "id": log.id,
            "performed_at": ensure_utc(log.performed_at).isoformat() if log.performed_at else None,
            "maintenance_type": log.maintenance_type,
            "engineer_id": log.engineer_id,
            "engineer_name": log.engineer_name,
            "signature": log.signature,
            "notes": log.notes,
            "checklist": json.loads(log.checklist_json or "[]"),
        },
        "schedule": serialize_schedule(sched),
    }
