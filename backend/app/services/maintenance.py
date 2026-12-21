"""Maintenance scheduling, due reminders, and engineer maintenance logbook."""

from __future__ import annotations

import json
from datetime import datetime, timedelta
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.models import Engineer, MaintenanceLog, MaintenanceSchedule, ensure_utc, utcnow
from app.schemas import MaintenanceCompleteRequest
from app.services.notifications import (
    NotificationMessage,
    NotificationService,
    PendingNotification,
    notification_service,
)
from app.ws.manager import ConnectionManager, ws_manager


async def get_or_create_schedule(db: AsyncSession) -> MaintenanceSchedule:
    sched = await db.get(MaintenanceSchedule, 1)
    if sched is None:
        cfg = get_settings().panel_config
        interval_days = int(cfg.get("maintenanceDefaultIntervalDays", 90))
        interval_hours = float(cfg.get("maintenanceDefaultIntervalHours", 2160.0))
        now = utcnow()
        sched = MaintenanceSchedule(
            id=1,
            interval_days=interval_days,
            interval_operating_hours=interval_hours,
            last_maintenance_at=now - timedelta(days=30),
            next_due_at=now + timedelta(days=max(1, interval_days - 30)),
            operating_hours_since_maintenance=720.0,
            status="OK",
            reminder_sent_for_cycle=False,
        )
        db.add(sched)
        await db.flush()
    return sched


def serialize_schedule(sched: MaintenanceSchedule, now: datetime | None = None) -> dict[str, Any]:
    ref_now = ensure_utc(now) or utcnow()
    next_due = ensure_utc(sched.next_due_at) or ref_now
    last_done = ensure_utc(sched.last_maintenance_at) or ref_now
    days_remaining = round((next_due - ref_now).total_seconds() / 86400.0, 1)
    hours_remaining = round(
        max(0.0, sched.interval_operating_hours - sched.operating_hours_since_maintenance), 1
    )
    return {
        "interval_days": sched.interval_days,
        "interval_operating_hours": sched.interval_operating_hours,
        "last_maintenance_at": last_done.isoformat(),
        "next_due_at": next_due.isoformat(),
        "days_remaining": days_remaining,
        "operating_hours_since_maintenance": round(sched.operating_hours_since_maintenance, 2),
        "operating_hours_remaining": hours_remaining,
        "status": sched.status,
        "reminder_sent_for_cycle": sched.reminder_sent_for_cycle,
    }


async def evaluate_maintenance_status(
    db: AsyncSession,
    notifier: NotificationService = notification_service,
    manager: ConnectionManager = ws_manager,
    now: datetime | None = None,
    commit: bool = True,
    emit_notifications: bool = True,
) -> tuple[MaintenanceSchedule, bool, PendingNotification | None]:
    """Recompute maintenance status (OK / DUE_SOON / OVERDUE).

    When `commit=True`, commits and dispatches notifications + WS broadcast post-commit.
    When `commit=False`, returns `(schedule, status_changed, pending_notification)` so the
    caller can commit atomically and dispatch post-commit.
    When `emit_notifications=False`, computes status read-only without mutating reminder
    flags or queuing notifications (safe for HTTP GET handlers).
    """
    ref_now = ensure_utc(now) or utcnow()
    sched = await get_or_create_schedule(db)
    next_due = ensure_utc(sched.next_due_at) or ref_now

    overdue_by_time = ref_now >= next_due
    overdue_by_hours = sched.operating_hours_since_maintenance >= sched.interval_operating_hours
    due_soon_by_time = (next_due - ref_now).total_seconds() <= 7 * 86400
    due_soon_by_hours = sched.operating_hours_since_maintenance >= 0.9 * sched.interval_operating_hours

    prev_status = sched.status
    if overdue_by_time or overdue_by_hours:
        sched.status = "OVERDUE"
    elif due_soon_by_time or due_soon_by_hours:
        sched.status = "DUE_SOON"
    else:
        sched.status = "OK"

    pending_notif: PendingNotification | None = None
    if emit_notifications and sched.status == "OVERDUE" and not sched.reminder_sent_for_cycle:
        sched.reminder_sent_for_cycle = True
        sched.updated_at = ref_now
        msg = (
            "Routine Panel Maintenance Due — Scheduled service interval reached "
            f"({sched.operating_hours_since_maintenance:.0f} / {sched.interval_operating_hours:.0f} operating hrs). "
            "Inspect capacitor terminals, busbar torque, and cooling fans."
        )
        pending_notif = await notifier.queue(
            db,
            NotificationMessage(
                category="MAINTENANCE",
                severity="WARNING",
                title="Routine Panel Maintenance Due",
                message=msg,
                metadata={
                    "status": sched.status,
                    "operating_hours": round(sched.operating_hours_since_maintenance, 1),
                    "next_due_at": next_due.isoformat(),
                },
            ),
        )

    changed = prev_status != sched.status or pending_notif is not None
    if commit and changed:
        await db.commit()
        await notifier.dispatch(db, pending_notif)
        await manager.broadcast("maintenance_update", serialize_schedule(sched, ref_now))

    return sched, changed, pending_notif


async def complete_maintenance(
    db: AsyncSession,
    req: MaintenanceCompleteRequest,
    engineer: Engineer,
    notifier: NotificationService = notification_service,
    manager: ConnectionManager = ws_manager,
) -> tuple[MaintenanceLog, MaintenanceSchedule]:
    """Record completed maintenance work and reset the panel's service countdown."""
    now = utcnow()
    sched = await get_or_create_schedule(db)

    log = MaintenanceLog(
        performed_at=now,
        maintenance_type=req.maintenance_type,
        engineer_id=engineer.id,
        engineer_name=engineer.full_name,
        signature=req.signature.strip(),
        notes=req.notes.strip(),
        checklist_json=json.dumps(req.checklist, ensure_ascii=False),
    )
    db.add(log)

    sched.last_maintenance_at = now
    sched.next_due_at = now + timedelta(days=sched.interval_days)
    sched.operating_hours_since_maintenance = 0.0
    sched.status = "OK"
    sched.reminder_sent_for_cycle = False
    sched.updated_at = now
    await db.flush()

    msg = f"{req.maintenance_type.title()} maintenance logged by {engineer.full_name}. Next service due in {sched.interval_days} days."
    pending = await notifier.queue(
        db,
        NotificationMessage(
            category="MAINTENANCE",
            severity="INFO",
            title="Panel Maintenance Completed",
            message=msg,
            metadata={
                "log_id": log.id,
                "engineer_id": engineer.id,
                "engineer_name": engineer.full_name,
                "signature": log.signature,
                "next_due_at": sched.next_due_at.isoformat(),
            },
        ),
    )
    await db.commit()
    await notifier.dispatch(db, pending)

    await manager.broadcast("maintenance_update", serialize_schedule(sched, now))
    return log, sched


async def trigger_maintenance_due_demo(
    db: AsyncSession,
    notifier: NotificationService = notification_service,
    manager: ConnectionManager = ws_manager,
) -> dict[str, Any]:
    """Simulator helper: force maintenance into OVERDUE state and dispatch reminder immediately."""
    now = utcnow()
    sched = await get_or_create_schedule(db)
    sched.next_due_at = now - timedelta(minutes=5)
    sched.reminder_sent_for_cycle = False
    sched.status = "OVERDUE"
    sched, _, _ = await evaluate_maintenance_status(db, notifier=notifier, manager=manager, now=now, commit=True)
    return serialize_schedule(sched, now)
