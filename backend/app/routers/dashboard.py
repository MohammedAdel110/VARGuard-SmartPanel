"""System snapshot, central config, and telemetry history endpoints."""

from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy import asc, desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.database import get_db
from app.models import (
    AccessLog,
    Component,
    Engineer,
    Notification,
    TelemetryReading,
    ensure_utc,
    utcnow,
)
from app.security import get_optional_current_user
from app.services.access_control import get_or_create_access_state, serialize_access_state
from app.services.fire_alarm import get_or_create_fire_state, serialize_fire_state
from app.services.maintenance import get_or_create_schedule, serialize_schedule
from app.services.telemetry import get_or_create_hardware_status, serialize_hardware_status

router = APIRouter(prefix="/api/v1", tags=["System & Dashboard"])


def serialize_component(c: Component) -> dict[str, Any]:
    return {
        "id": c.id,
        "code": c.code,
        "name": c.name,
        "component_type": c.component_type,
        "manufacturer": c.manufacturer,
        "model_number": c.model_number,
        "stage_number": c.stage_number,
        "rated_voltage_v": c.rated_voltage_v,
        "rated_current_a": c.rated_current_a,
        "rated_capacitance_uf": c.rated_capacitance_uf,
        "rated_kvar": c.rated_kvar,
        "rated_inductance_mh": c.rated_inductance_mh,
        "detuning_factor_pct": c.detuning_factor_pct,
        "expected_life_hours": c.expected_life_hours,
        "rated_temp_c": c.rated_temp_c,
        "max_overvoltage_ratio": c.max_overvoltage_ratio,
        "max_overcurrent_ratio": c.max_overcurrent_ratio,
        "voltage_stress_exponent": c.voltage_stress_exponent,
        "current_stress_exponent": c.current_stress_exponent,
        "thermal_doubling_c": c.thermal_doubling_c,
        "harmonic_thd_limit_pct": c.harmonic_thd_limit_pct,
        "soh_percent": round(c.soh_percent, 2),
        "consumed_life_hours": round(c.consumed_life_hours, 2),
        "remaining_useful_life_hours": round(c.remaining_useful_life_hours, 1),
        "remaining_useful_life_days": round(c.remaining_useful_life_hours / 24.0, 1),
        "stress_status": c.stress_status,
        "last_voltage_v": round(c.last_voltage_v, 2),
        "last_current_a": round(c.last_current_a, 2),
        "last_temperature_c": round(c.last_temperature_c, 1),
        "last_thd_pct": round(c.last_thd_pct, 2),
        "last_acceleration_factor": round(c.last_acceleration_factor, 3),
        "is_energized": c.is_energized,
        "installed_at": ensure_utc(c.installed_at).isoformat() if c.installed_at else None,
        "last_replaced_at": ensure_utc(c.last_replaced_at).isoformat() if c.last_replaced_at else None,
        "updated_at": ensure_utc(c.updated_at).isoformat() if c.updated_at else None,
    }


async def build_system_snapshot(
    db: AsyncSession,
    *,
    authenticated: bool = False,
) -> dict[str, Any]:
    """Build live system snapshot.

    When `authenticated=False` (public `/kiosk` view), strictly strips personal names,
    photos, engineer IDs, biometric IDs, emails, and detailed access/notification records.
    """
    now = utcnow()
    cfg = dict(get_settings().panel_config)
    hw = await get_or_create_hardware_status(db)
    access_state = await get_or_create_access_state(db)
    fire_state = await get_or_create_fire_state(db)
    maint = await get_or_create_schedule(db)

    cfg["doorAjarThresholdSeconds"] = hw.door_ajar_threshold_seconds
    cfg["hardwareHeartbeatTimeoutSeconds"] = hw.heartbeat_timeout_seconds
    cfg["kioskIdleTimeoutSeconds"] = hw.kiosk_idle_timeout_seconds
    cfg["timeLapseMultiplier"] = hw.time_lapse_multiplier

    comp_res = await db.execute(select(Component).order_by(asc(Component.stage_number), asc(Component.id)))
    components = [serialize_component(c) for c in comp_res.scalars().all()]

    latest_res = await db.execute(
        select(TelemetryReading).order_by(desc(TelemetryReading.recorded_at)).limit(1)
    )
    latest = latest_res.scalar_one_or_none()
    latest_telemetry = None
    if latest is not None:
        latest_telemetry = {
            "id": latest.id,
            "recorded_at": ensure_utc(latest.recorded_at).isoformat() if latest.recorded_at else None,
            "panel_id": latest.panel_id,
            "source": latest.source,
            "panel_voltage_v": latest.panel_voltage_v,
            "panel_current_a": latest.panel_current_a,
            "frequency_hz": latest.frequency_hz,
            "power_factor": latest.power_factor,
            "ambient_temp_c": latest.ambient_temp_c,
            "thd_voltage_pct": latest.thd_voltage_pct,
        }

    unread_count = 0
    recent_access: list[dict[str, Any]] = []
    if authenticated:
        unread_res = await db.execute(
            select(func.count(Notification.id)).where(Notification.is_read.is_(False))
        )
        unread_count = int(unread_res.scalar() or 0)

        recent_access_res = await db.execute(
            select(AccessLog).order_by(desc(AccessLog.timestamp)).limit(5)
        )
        recent_access = [
            {
                "id": log.id,
                "timestamp": ensure_utc(log.timestamp).isoformat() if log.timestamp else None,
                "event_type": log.event_type,
                "engineer_name": log.engineer_name,
                "engineer_role": log.engineer_role,
                "engineer_photo_url": log.engineer_photo_url,
                "open_duration_seconds": log.open_duration_seconds,
                "message": log.message,
            }
            for log in recent_access_res.scalars().all()
        ]

    hw_serialized = serialize_hardware_status(hw, now)

    # Compute overall panel status banner
    if fire_state.state in ("ACTIVE", "ACKNOWLEDGED"):
        system_status = "FIRE_EMERGENCY"
    elif not hw_serialized["hardware_online"]:
        system_status = "HARDWARE_OFFLINE"
    elif access_state.door_state == "DOOR_AJAR":
        system_status = "SECURITY_WARNING"
    elif any(c["soh_percent"] <= 30.0 or c["stress_status"] == "CRITICAL" for c in components):
        system_status = "CRITICAL_HEALTH"
    elif maint.status == "OVERDUE" or any(c["soh_percent"] <= 70.0 for c in components):
        system_status = "MAINTENANCE_ATTENTION"
    else:
        system_status = "NOMINAL"

    return {
        "server_time": now.isoformat(),
        "system_status": system_status,
        "config": cfg,
        "hardware": hw_serialized,
        "access": serialize_access_state(access_state, now, include_pii=authenticated),
        "fire_alarm": serialize_fire_state(fire_state, include_pii=authenticated),
        "maintenance": serialize_schedule(maint, now),
        "components": components,
        "latest_telemetry": latest_telemetry,
        "unread_notifications": unread_count,
        "recent_access_logs": recent_access,
    }


@router.get("/system/config")
async def get_system_config(db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    cfg = dict(get_settings().panel_config)
    hw = await get_or_create_hardware_status(db)
    cfg["doorAjarThresholdSeconds"] = hw.door_ajar_threshold_seconds
    cfg["hardwareHeartbeatTimeoutSeconds"] = hw.heartbeat_timeout_seconds
    cfg["kioskIdleTimeoutSeconds"] = hw.kiosk_idle_timeout_seconds
    cfg["timeLapseMultiplier"] = hw.time_lapse_multiplier
    return cfg


@router.get("/system/snapshot")
async def get_system_snapshot(
    current_user: Engineer | None = Depends(get_optional_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    return await build_system_snapshot(db, authenticated=current_user is not None)


@router.get("/telemetry/history")
async def get_telemetry_history(
    limit: int = Query(default=60, ge=1, le=500),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    res = await db.execute(
        select(TelemetryReading).order_by(desc(TelemetryReading.recorded_at)).limit(limit)
    )
    rows = list(reversed(res.scalars().all()))
    return [
        {
            "id": r.id,
            "recorded_at": ensure_utc(r.recorded_at).isoformat() if r.recorded_at else None,
            "panel_voltage_v": r.panel_voltage_v,
            "panel_current_a": r.panel_current_a,
            "frequency_hz": r.frequency_hz,
            "power_factor": r.power_factor,
            "ambient_temp_c": r.ambient_temp_c,
            "thd_voltage_pct": r.thd_voltage_pct,
            "components": json.loads(r.components_snapshot_json or "[]"),
        }
        for r in rows
    ]
