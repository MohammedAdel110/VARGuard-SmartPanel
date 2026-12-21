"""Safety-Critical Fire Alarm State Machine (Persisted Latch + Rising-Edge Re-Trigger + Two-Step Ack/Reset)."""

from __future__ import annotations

from typing import Any

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.models import Engineer, FireAlarmEvent, FireAlarmState, ensure_utc, utcnow
from app.schemas import FireAlarmPayload
from app.services.access_control import format_clock_time
from app.services.notifications import (
    NotificationMessage,
    NotificationService,
    PendingNotification,
    notification_service,
)
from app.ws.manager import ConnectionManager, ws_manager


async def get_or_create_fire_state(db: AsyncSession) -> FireAlarmState:
    fire = await db.get(FireAlarmState, 1)
    if fire is None:
        fire = FireAlarmState(id=1, state="NORMAL", sensor_triggered=False)
        db.add(fire)
        await db.flush()
    return fire


def serialize_fire_state(fire: FireAlarmState, *, include_pii: bool = True) -> dict[str, Any]:
    can_reset = fire.state == "ACKNOWLEDGED" and not fire.sensor_triggered
    return {
        "state": fire.state,
        "sensor_triggered": fire.sensor_triggered,
        "is_emergency": fire.state in ("ACTIVE", "ACKNOWLEDGED"),
        "requires_siren": fire.state == "ACTIVE",
        "can_acknowledge": fire.state == "ACTIVE",
        "can_reset": can_reset,
        "zone": fire.zone,
        "smoke_level_ppm": fire.smoke_level_ppm,
        "source": fire.source,
        "triggered_at": ensure_utc(fire.triggered_at).isoformat() if fire.triggered_at else None,
        "acknowledged_at": ensure_utc(fire.acknowledged_at).isoformat() if fire.acknowledged_at else None,
        "acknowledged_by_engineer_id": fire.acknowledged_by_engineer_id if include_pii else None,
        "acknowledged_by_name": fire.acknowledged_by_name if include_pii else None,
        "last_reset_at": ensure_utc(fire.last_reset_at).isoformat() if fire.last_reset_at else None,
        "last_reset_by_name": fire.last_reset_by_name if include_pii else None,
    }


async def process_fire_sensor(
    db: AsyncSession,
    payload: FireAlarmPayload,
    notifier: NotificationService = notification_service,
    manager: ConnectionManager = ws_manager,
) -> dict[str, Any]:
    """Handle physical Fire Alarm GPIO pin updates with strict latching & rising-edge safety."""
    server_now = utcnow()
    fire = await get_or_create_fire_state(db)
    panel_id = payload.panel_id or get_settings().panel_config.get("panelId", "PANEL-01")
    pending_notif: PendingNotification | None = None

    was_triggered = bool(fire.sensor_triggered)
    prev_state = fire.state

    if payload.sensor_triggered:
        fire.sensor_triggered = True
        fire.zone = payload.zone
        fire.smoke_level_ppm = payload.smoke_level_ppm
        fire.source = payload.source
        fire.updated_at = server_now

        # Trigger on NORMAL -> ACTIVE, or rising edge (was_triggered == False -> True) while ACKNOWLEDGED.
        # Continuous polling with sensor_triggered=True while ALREADY ACKNOWLEDGED does NOT spam re-triggers.
        should_trigger = prev_state == "NORMAL" or (prev_state == "ACKNOWLEDGED" and not was_triggered)

        if should_trigger:
            action = "TRIGGERED" if prev_state == "NORMAL" else "RE_TRIGGERED"
            fire.state = "ACTIVE"
            fire.triggered_at = server_now
            fire.acknowledged_at = None
            fire.acknowledged_by_engineer_id = None
            fire.acknowledged_by_name = None

            db.add(
                FireAlarmEvent(
                    timestamp=server_now,
                    action=action,
                    zone=payload.zone,
                    smoke_level_ppm=payload.smoke_level_ppm,
                    notes=f"Fire signal HIGH from {payload.source}",
                )
            )
            await db.flush()

            title = (
                f"CRITICAL FIRE ALARM — {panel_id}"
                if action == "TRIGGERED"
                else f"CRITICAL FIRE ALARM RE-TRIGGERED — {panel_id}"
            )
            msg = (
                f"CRITICAL FIRE ALARM — {panel_id} is burning! Immediate intervention required! "
                f"(Zone: {payload.zone})"
            )
            pending_notif = await notifier.queue(
                db,
                NotificationMessage(
                    category="FIRE",
                    severity="CRITICAL",
                    title=title,
                    message=msg,
                    metadata={
                        "action": action,
                        "panel_id": panel_id,
                        "zone": payload.zone,
                        "smoke_level_ppm": payload.smoke_level_ppm,
                        "requires_acknowledgment": True,
                        "timestamp": server_now.isoformat(),
                    },
                ),
            )
    else:
        fire.sensor_triggered = False
        if payload.smoke_level_ppm is not None:
            fire.smoke_level_ppm = payload.smoke_level_ppm
        fire.updated_at = server_now

        # IMPORTANT: Do NOT clear ACTIVE or ACKNOWLEDGED automatically!
        if was_triggered and fire.state in ("ACTIVE", "ACKNOWLEDGED"):
            db.add(
                FireAlarmEvent(
                    timestamp=server_now,
                    action="SENSOR_CLEARED",
                    zone=fire.zone,
                    smoke_level_ppm=fire.smoke_level_ppm,
                    notes="Physical fire sensor returned to SAFE. Latched alarm awaits engineer confirmation.",
                )
            )

    await db.commit()
    await notifier.dispatch(db, pending_notif)

    serialized = serialize_fire_state(fire)
    await manager.broadcast("fire_alarm_update", serialized)

    return {
        "status": "alarm_active" if fire.state == "ACTIVE" else fire.state.lower(),
        "fire_state": fire.state,
        **serialized,
    }


async def acknowledge_fire_alarm(
    db: AsyncSession,
    engineer: Engineer,
    notes: str | None = None,
    notifier: NotificationService = notification_service,
    manager: ConnectionManager = ws_manager,
) -> dict[str, Any]:
    """Explicitly acknowledge an active fire emergency (mutes siren latch, logs engineer)."""
    fire = await get_or_create_fire_state(db)
    if fire.state == "NORMAL":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="No active fire alarm to acknowledge.",
        )

    now = utcnow()
    pending_notif: PendingNotification | None = None
    if fire.state == "ACTIVE":
        fire.state = "ACKNOWLEDGED"
        fire.acknowledged_at = now
        fire.acknowledged_by_engineer_id = engineer.id
        fire.acknowledged_by_name = engineer.full_name
        fire.updated_at = now

        db.add(
            FireAlarmEvent(
                timestamp=now,
                action="ACKNOWLEDGED",
                zone=fire.zone,
                smoke_level_ppm=fire.smoke_level_ppm,
                engineer_id=engineer.id,
                engineer_name=engineer.full_name,
                notes=notes or "Emergency acknowledged by authorized engineer.",
            )
        )
        await db.flush()

        msg = (
            f"Fire alarm acknowledged by {engineer.full_name} ({engineer.biometric_id}) at {format_clock_time(now)}. "
            "Alarm remains latched until fault clears and manual reset is confirmed."
        )
        pending_notif = await notifier.queue(
            db,
            NotificationMessage(
                category="FIRE",
                severity="WARNING",
                title="Fire Emergency Acknowledged",
                message=msg,
                metadata={
                    "action": "ACKNOWLEDGED",
                    "engineer_id": engineer.id,
                    "engineer_name": engineer.full_name,
                    "biometric_id": engineer.biometric_id,
                    "engineer_photo_url": engineer.photo_url,
                    "timestamp": now.isoformat(),
                },
            ),
        )
        await db.commit()
        await notifier.dispatch(db, pending_notif)

    serialized = serialize_fire_state(fire)
    await manager.broadcast("fire_alarm_update", serialized)
    return serialized


async def reset_fire_alarm(
    db: AsyncSession,
    engineer: Engineer,
    notes: str,
    confirm_safe: bool,
    notifier: NotificationService = notification_service,
    manager: ConnectionManager = ws_manager,
) -> dict[str, Any]:
    """Reset fire alarm back to NORMAL after acknowledgment AND safe sensor pin."""
    if not confirm_safe:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Explicit confirmation (confirm_safe=true) is required to reset a fire alarm.",
        )

    fire = await get_or_create_fire_state(db)
    if fire.state == "NORMAL":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Fire alarm is already in NORMAL state.",
        )
    if fire.state == "ACTIVE":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot reset an unacknowledged fire alarm. Acknowledge the emergency first.",
        )
    if fire.sensor_triggered:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot reset fire alarm while the fire sensor signal pin is still triggered (HIGH).",
        )

    now = utcnow()
    prev_zone = fire.zone
    fire.state = "NORMAL"
    fire.zone = None
    fire.smoke_level_ppm = 0.0
    fire.triggered_at = None
    fire.acknowledged_at = None
    fire.acknowledged_by_engineer_id = None
    fire.acknowledged_by_name = None
    fire.last_reset_at = now
    fire.last_reset_by_name = engineer.full_name
    fire.updated_at = now

    db.add(
        FireAlarmEvent(
            timestamp=now,
            action="RESET",
            zone=prev_zone,
            smoke_level_ppm=0.0,
            engineer_id=engineer.id,
            engineer_name=engineer.full_name,
            notes=notes,
        )
    )
    await db.flush()

    msg = f"Fire alarm reset to NORMAL by {engineer.full_name} at {format_clock_time(now)}."
    pending_notif = await notifier.queue(
        db,
        NotificationMessage(
            category="FIRE",
            severity="INFO",
            title="Fire Alarm Reset — System Normal",
            message=msg,
            metadata={
                "action": "RESET",
                "engineer_id": engineer.id,
                "engineer_name": engineer.full_name,
                "notes": notes,
                "timestamp": now.isoformat(),
            },
        ),
    )
    await db.commit()
    await notifier.dispatch(db, pending_notif)

    serialized = serialize_fire_state(fire)
    await manager.broadcast("fire_alarm_update", serialized)
    return serialized
