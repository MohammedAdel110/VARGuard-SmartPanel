"""Hardware-to-Software Contract REST endpoints (/api/v1/hardware/*)."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import TelemetryAnomaly, ensure_utc
from app.schemas import AccessEventPayload, FireAlarmPayload, HeartbeatPayload, TelemetryPayload
from app.security import require_admin, require_hardware_key
from app.services.access_control import process_access_event
from app.services.fire_alarm import process_fire_sensor
from app.services.telemetry import process_telemetry, record_heartbeat

router = APIRouter(
    prefix="/api/v1/hardware",
    tags=["Hardware Contract"],
)


@router.post("/heartbeat", dependencies=[Depends(require_hardware_key)])
async def post_heartbeat(
    payload: HeartbeatPayload,
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    return await record_heartbeat(db, payload)


@router.post("/telemetry", dependencies=[Depends(require_hardware_key)])
async def post_telemetry(
    payload: TelemetryPayload,
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    return await process_telemetry(db, payload)


@router.post("/access", dependencies=[Depends(require_hardware_key)])
async def post_access_event(
    payload: AccessEventPayload,
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    return await process_access_event(db, payload)


@router.post("/fire-alarm", dependencies=[Depends(require_hardware_key)])
async def post_fire_alarm(
    payload: FireAlarmPayload,
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    return await process_fire_sensor(db, payload)


@router.get("/anomalies", dependencies=[Depends(require_admin)])
async def list_anomalies(
    limit: int = Query(default=50, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    res = await db.execute(
        select(TelemetryAnomaly).order_by(desc(TelemetryAnomaly.recorded_at)).limit(limit)
    )
    items = res.scalars().all()
    return [
        {
            "id": a.id,
            "recorded_at": ensure_utc(a.recorded_at).isoformat() if a.recorded_at else None,
            "endpoint": a.endpoint,
            "reason": a.reason,
            "raw_payload": a.raw_payload,
        }
        for a in items
    ]
