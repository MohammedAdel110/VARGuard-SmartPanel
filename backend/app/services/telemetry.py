"""Telemetry ingestion, server-clock heartbeat tracking, anomaly logging, and health updates."""

from __future__ import annotations

import asyncio
import json
import logging
from datetime import datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.health_engine import DatasheetSpec, OperatingSample, evaluate_component_health
from app.models import (
    Component,
    HardwareStatus,
    TelemetryAnomaly,
    TelemetryReading,
    ensure_utc,
    utcnow,
)
from app.schemas import HeartbeatPayload, TelemetryPayload
from app.services.maintenance import (
    evaluate_maintenance_status,
    get_or_create_schedule,
    serialize_schedule,
)
from app.services.notifications import (
    NotificationMessage,
    NotificationService,
    PendingNotification,
    notification_service,
)
from app.ws.manager import ConnectionManager, ws_manager

logger = logging.getLogger("voltguard.telemetry")

# Serializes telemetry DB read-modify-write so concurrent ingestion frames never lose SoH updates.
_telemetry_ingest_lock = asyncio.Lock()


async def get_or_create_hardware_status(db: AsyncSession) -> HardwareStatus:
    hw = await db.get(HardwareStatus, 1)
    if hw is None:
        cfg = get_settings().panel_config
        hw = HardwareStatus(
            id=1,
            panel_id=str(cfg.get("panelId", "PANEL-01")),
            source="boot",
            firmware_version="1.0.0",
            hardware_online=False,
            last_heartbeat_at=None,
            time_lapse_multiplier=1.0,
            door_ajar_threshold_seconds=int(cfg.get("doorAjarThresholdSeconds", 300)),
            heartbeat_timeout_seconds=int(cfg.get("hardwareHeartbeatTimeoutSeconds", 10)),
            kiosk_idle_timeout_seconds=int(cfg.get("kioskIdleTimeoutSeconds", 45)),
        )
        db.add(hw)
        await db.flush()
    return hw


def serialize_hardware_status(hw: HardwareStatus, now: datetime | None = None) -> dict[str, Any]:
    ref_now = ensure_utc(now) or utcnow()
    last_hb = ensure_utc(hw.last_heartbeat_at)
    age_seconds: float | None = None
    is_stale = True
    if last_hb is not None:
        age_seconds = round(max(0.0, (ref_now - last_hb).total_seconds()), 2)
        is_stale = age_seconds > hw.heartbeat_timeout_seconds

    online = bool(hw.hardware_online and not is_stale)
    return {
        "panel_id": hw.panel_id,
        "source": hw.source,
        "firmware_version": hw.firmware_version,
        "hardware_online": online,
        "status_banner": "ONLINE" if online else "HARDWARE OFFLINE / STALE DATA",
        "last_heartbeat_at": last_hb.isoformat() if last_hb else None,
        "data_age_seconds": age_seconds,
        "uptime_seconds": hw.uptime_seconds,
        "cpu_temp_c": hw.cpu_temp_c,
        "time_lapse_multiplier": hw.time_lapse_multiplier,
        "door_ajar_threshold_seconds": hw.door_ajar_threshold_seconds,
        "heartbeat_timeout_seconds": hw.heartbeat_timeout_seconds,
        "kiosk_idle_timeout_seconds": hw.kiosk_idle_timeout_seconds,
    }


async def log_telemetry_anomaly(
    db: AsyncSession,
    endpoint: str,
    reason: str,
    raw_payload: str,
) -> TelemetryAnomaly:
    anomaly = TelemetryAnomaly(
        endpoint=endpoint,
        reason=reason[:2000],
        raw_payload=raw_payload[:4000],
    )
    db.add(anomaly)
    await db.commit()
    return anomaly


async def record_heartbeat(
    db: AsyncSession,
    payload: HeartbeatPayload,
    manager: ConnectionManager = ws_manager,
) -> dict[str, Any]:
    server_now = utcnow()
    hw = await get_or_create_hardware_status(db)

    hw.panel_id = payload.panel_id
    hw.source = payload.source
    if payload.firmware_version is not None:
        hw.firmware_version = payload.firmware_version
    if payload.uptime_seconds is not None:
        hw.uptime_seconds = payload.uptime_seconds
    if payload.cpu_temp_c is not None:
        hw.cpu_temp_c = payload.cpu_temp_c
    hw.hardware_online = True
    hw.last_heartbeat_at = server_now
    hw.updated_at = server_now

    await db.commit()
    serialized = serialize_hardware_status(hw, server_now)
    # Always broadcast so connected kiosks receive fresh last_heartbeat_at on heartbeat-only traffic
    await manager.broadcast("hardware_status", serialized)

    return {
        "status": "ok",
        "hardware_online": True,
        "server_time": server_now.isoformat(),
        "heartbeat_timeout_seconds": hw.heartbeat_timeout_seconds,
    }


def _component_to_spec(comp: Component) -> DatasheetSpec:
    return DatasheetSpec(
        component_type=comp.component_type,  # type: ignore[arg-type]
        rated_voltage_v=comp.rated_voltage_v,
        rated_current_a=comp.rated_current_a,
        expected_life_hours=comp.expected_life_hours,
        rated_temp_c=comp.rated_temp_c,
        rated_capacitance_uf=comp.rated_capacitance_uf,
        detuning_factor_pct=comp.detuning_factor_pct,
        max_overvoltage_ratio=comp.max_overvoltage_ratio,
        max_overcurrent_ratio=comp.max_overcurrent_ratio,
        voltage_stress_exponent=comp.voltage_stress_exponent,
        current_stress_exponent=comp.current_stress_exponent,
        thermal_doubling_c=comp.thermal_doubling_c,
        harmonic_thd_limit_pct=comp.harmonic_thd_limit_pct,
    )


async def process_telemetry(
    db: AsyncSession,
    payload: TelemetryPayload,
    notifier: NotificationService = notification_service,
    manager: ConnectionManager = ws_manager,
) -> dict[str, Any]:
    """Ingest validated electrical telemetry, advance component SoH, and broadcast live state."""
    async with _telemetry_ingest_lock:
        # Server clock is authoritative for heartbeat watchdog; prevent RPi RTC drift false-offline.
        server_now = utcnow()
        hw = await get_or_create_hardware_status(db)
        was_online = hw.hardware_online

        hw.panel_id = payload.panel_id
        hw.source = payload.source
        hw.hardware_online = True
        hw.last_heartbeat_at = server_now
        hw.updated_at = server_now

        comp_res = await db.execute(select(Component))
        comp_by_code = {c.code: c for c in comp_res.scalars().all()}

        thresholds = sorted(
            [int(t) for t in get_settings().panel_config.get("healthAlertThresholds", [70, 50, 30])],
            reverse=True,
        )

        updated_summaries: list[dict[str, Any]] = []
        snapshot_items: list[dict[str, Any]] = []
        unmatched_components: list[str] = []
        pending_notifications: list[PendingNotification] = []

        for item in payload.components:
            comp = comp_by_code.get(item.component_code)
            if comp is None:
                unmatched_components.append(item.component_code)
                continue

            spec = _component_to_spec(comp)
            sample = OperatingSample(
                voltage_v=item.voltage_v,
                current_a=item.current_a,
                temperature_c=item.temperature_c,
                thd_voltage_pct=item.thd_voltage_pct,
                dt_seconds=payload.sample_interval_seconds,
                is_energized=item.is_energized,
            )
            evaluation = evaluate_component_health(
                spec=spec,
                sample=sample,
                previous_soh_percent=comp.soh_percent,
                previous_consumed_hours=comp.consumed_life_hours,
                time_lapse_multiplier=hw.time_lapse_multiplier,
            )

            comp.soh_percent = evaluation.soh_percent
            comp.consumed_life_hours = evaluation.consumed_life_hours
            comp.remaining_useful_life_hours = evaluation.remaining_useful_life_hours
            comp.stress_status = evaluation.stress_status
            comp.last_voltage_v = item.voltage_v
            comp.last_current_a = item.current_a
            comp.last_temperature_c = item.temperature_c
            comp.last_thd_pct = item.thd_voltage_pct
            comp.last_acceleration_factor = evaluation.acceleration_factor
            comp.is_energized = item.is_energized
            comp.updated_at = server_now

            # Check downward health threshold crossings (70%, 50%, 30%)
            crossed_threshold: int | None = None
            for th in thresholds:
                if evaluation.soh_percent <= th < comp.last_alerted_threshold:
                    crossed_threshold = th
            if crossed_threshold is not None:
                comp.last_alerted_threshold = crossed_threshold
                severity = "CRITICAL" if crossed_threshold <= 30 else "WARNING"
                pending = await notifier.queue(
                    db,
                    NotificationMessage(
                        category="HEALTH",
                        severity=severity,
                        title=f"{comp.code} Health Below {crossed_threshold}%",
                        message=(
                            f"{comp.name} ({comp.code}) State of Health dropped to "
                            f"{evaluation.soh_percent:.1f}% (Est. remaining life: "
                            f"{evaluation.remaining_useful_life_days:.0f} days). Schedule inspection/replacement."
                        ),
                        metadata={
                            "component_id": comp.id,
                            "component_code": comp.code,
                            "component_type": comp.component_type,
                            "soh_percent": evaluation.soh_percent,
                            "threshold": crossed_threshold,
                            "stress_status": evaluation.stress_status,
                        },
                    ),
                )
                pending_notifications.append(pending)

            summary = {
                "component_id": comp.id,
                "component_code": comp.code,
                "name": comp.name,
                "component_type": comp.component_type,
                "voltage_v": item.voltage_v,
                "current_a": item.current_a,
                "temperature_c": item.temperature_c,
                "thd_voltage_pct": item.thd_voltage_pct,
                "is_energized": item.is_energized,
                "soh_percent": evaluation.soh_percent,
                "remaining_useful_life_hours": evaluation.remaining_useful_life_hours,
                "remaining_useful_life_days": evaluation.remaining_useful_life_days,
                "stress_status": evaluation.stress_status,
                "acceleration_factor": evaluation.acceleration_factor,
            }
            updated_summaries.append(summary)
            snapshot_items.append(summary)

        if unmatched_components:
            logger.warning(
                "Telemetry frame from %s referenced unmatched component code(s): %s",
                payload.source,
                ", ".join(unmatched_components),
            )

        # Advance operating hours using time_lapse_multiplier directly (0.0 cleanly pauses aging)
        sched = await get_or_create_schedule(db)
        maint_changed = False
        if payload.panel_voltage_v > 50.0 and hw.time_lapse_multiplier > 0.0:
            sched.operating_hours_since_maintenance += (
                payload.sample_interval_seconds / 3600.0
            ) * hw.time_lapse_multiplier
            sched, maint_changed, maint_pending = await evaluate_maintenance_status(
                db, notifier=notifier, manager=manager, now=server_now, commit=False
            )
            if maint_pending is not None:
                pending_notifications.append(maint_pending)

        reading = TelemetryReading(
            recorded_at=server_now,
            panel_id=payload.panel_id,
            source=payload.source,
            panel_voltage_v=payload.panel_voltage_v,
            panel_current_a=payload.panel_current_a,
            frequency_hz=payload.frequency_hz,
            power_factor=payload.power_factor,
            ambient_temp_c=payload.ambient_temp_c,
            thd_voltage_pct=payload.thd_voltage_pct,
            components_snapshot_json=json.dumps(snapshot_items, ensure_ascii=False),
        )
        db.add(reading)
        await db.commit()

        hw_snapshot = serialize_hardware_status(hw, server_now) if not was_online else None
        maint_snapshot = serialize_schedule(sched, server_now) if maint_changed else None
        time_lapse_multiplier = hw.time_lapse_multiplier

    # Post-commit delivery of notifications & broadcasts (outside ingest lock)
    await notifier.dispatch(db, pending_notifications)

    if hw_snapshot is not None:
        await manager.broadcast("hardware_status", hw_snapshot)

    if maint_snapshot is not None:
        await manager.broadcast("maintenance_update", maint_snapshot)

    telemetry_event = {
        "recorded_at": server_now.isoformat(),
        "panel_id": payload.panel_id,
        "source": payload.source,
        "panel_voltage_v": payload.panel_voltage_v,
        "panel_current_a": payload.panel_current_a,
        "frequency_hz": payload.frequency_hz,
        "power_factor": payload.power_factor,
        "ambient_temp_c": payload.ambient_temp_c,
        "thd_voltage_pct": payload.thd_voltage_pct,
        "time_lapse_multiplier": time_lapse_multiplier,
        "components": updated_summaries,
        "unmatched_components": unmatched_components,
    }
    await manager.broadcast("telemetry_update", telemetry_event)

    return {
        "status": "accepted",
        "recorded_at": server_now.isoformat(),
        "time_lapse_multiplier": time_lapse_multiplier,
        "components": updated_summaries,
        "unmatched_components": unmatched_components,
    }
