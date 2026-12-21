"""Access Control State Machine: biometric auth, 3s debouncing, facility timezone & door-ajar watchdog."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.models import AccessLog, AccessState, Engineer, HardwareStatus, ensure_utc, utcnow
from app.schemas import AccessEventPayload
from app.services.notifications import NotificationMessage, NotificationService, notification_service
from app.ws.manager import ConnectionManager, ws_manager


def _get_facility_tz():
    tz_name = str(get_settings().panel_config.get("timezone", "Africa/Cairo"))
    try:
        return ZoneInfo(tz_name)
    except Exception:
        return timezone.utc


def format_clock_time(dt: datetime) -> str:
    """Format timestamp in configured facility local timezone (e.g. '10:14:08 AM')."""
    utc_dt = ensure_utc(dt) or utcnow()
    local_dt = utc_dt.astimezone(_get_facility_tz())
    formatted = local_dt.strftime("%I:%M:%S %p")
    return formatted[1:] if formatted.startswith("0") else formatted


def format_duration(total_seconds: int) -> str:
    """Format duration in seconds into human-readable string (e.g. '18m 11s')."""
    secs = max(0, int(total_seconds))
    hours, rem = divmod(secs, 3600)
    minutes, seconds = divmod(rem, 60)
    if hours > 0:
        return f"{hours}h {minutes:02d}m {seconds:02d}s"
    if minutes > 0:
        return f"{minutes}m {seconds:02d}s"
    return f"{seconds}s"


async def get_or_create_access_state(db: AsyncSession) -> AccessState:
    state = await db.get(AccessState, 1)
    if state is None:
        state = AccessState(id=1, door_state="CLOSED", ajar_alert_sent=False)
        db.add(state)
        await db.flush()
    return state


def serialize_access_state(
    state: AccessState,
    now: datetime | None = None,
    *,
    include_pii: bool = True,
) -> dict[str, Any]:
    ref_now = ensure_utc(now) or utcnow()
    opened_at = ensure_utc(state.opened_at)
    is_open = state.door_state in ("OPEN", "DOOR_AJAR")
    open_elapsed = None
    if is_open and opened_at is not None:
        open_elapsed = max(0, int((ref_now - opened_at).total_seconds()))

    return {
        "door_state": state.door_state,
        "door_open": is_open,
        "opened_at": opened_at.isoformat() if opened_at else None,
        "open_elapsed_seconds": open_elapsed,
        "opened_by_engineer_id": state.opened_by_engineer_id if include_pii else None,
        "opened_by_name": state.opened_by_name if include_pii else None,
        "opened_by_role": state.opened_by_role if include_pii else None,
        "opened_by_photo_url": state.opened_by_photo_url if include_pii else None,
        "ajar_alert_sent": state.ajar_alert_sent,
        "last_event_type": state.last_event_type,
        "last_event_at": ensure_utc(state.last_event_at).isoformat() if state.last_event_at else None,
    }


async def process_access_event(
    db: AsyncSession,
    payload: AccessEventPayload,
    notifier: NotificationService = notification_service,
    manager: ConnectionManager = ws_manager,
    now: datetime | None = None,
) -> dict[str, Any]:
    """Process an incoming biometric/reed-switch access event using server clock authority."""
    settings = get_settings()
    debounce_window = float(settings.panel_config.get("accessDebounceWindowSeconds", 3.0))

    # Server clock is authoritative for watchdogs & debouncing (protects against RPi RTC drift).
    server_now = ensure_utc(now) or utcnow()
    device_ts = ensure_utc(payload.timestamp)
    clock_str = format_clock_time(server_now)

    state = await get_or_create_access_state(db)
    last_event_at = ensure_utc(state.last_event_at)

    # ------------------------------------------------------------------
    # 1. Explicit Unauthorized Attempt
    # ------------------------------------------------------------------
    if payload.event_type == "UNAUTHORIZED_ATTEMPT":
        return await _record_unauthorized(
            db, state, payload, server_now, device_ts, clock_str, notifier, manager
        )

    # ------------------------------------------------------------------
    # 2. Door Open (Verify Biometric Identity first!)
    # ------------------------------------------------------------------
    if payload.event_type == "DOOR_OPEN":
        engineer: Engineer | None = None
        if payload.biometric_id:
            res = await db.execute(
                select(Engineer).where(Engineer.biometric_id == payload.biometric_id.strip())
            )
            engineer = res.scalar_one_or_none()

        # Unknown or deactivated biometric ID -> Security Alert (never debounced)
        if engineer is None or not engineer.is_active:
            return await _record_unauthorized(
                db, state, payload, server_now, device_ts, clock_str, notifier, manager
            )

        # Reed-switch 3-second debounce for duplicate DOOR_OPEN
        if (
            state.last_event_type == "DOOR_OPEN"
            and last_event_at is not None
            and 0.0 <= (server_now - last_event_at).total_seconds() < debounce_window
        ):
            return {
                "status": "debounced",
                "debounced": True,
                "door_state": state.door_state,
                "event_type": "AUTHORIZED_OPEN",
                "engineer_name": engineer.full_name,
                "open_duration_seconds": None,
                "message": "Duplicate DOOR_OPEN ignored within debounce window.",
            }

        state.door_state = "OPEN"
        state.opened_at = server_now
        state.opened_by_engineer_id = engineer.id
        state.opened_by_name = engineer.full_name
        state.opened_by_role = engineer.role
        state.opened_by_photo_url = engineer.photo_url
        state.ajar_alert_sent = False
        state.last_event_type = "DOOR_OPEN"
        state.last_event_at = server_now
        state.updated_at = server_now

        msg = f"{engineer.full_name} opened the panel at {clock_str}"
        log = AccessLog(
            timestamp=server_now,
            event_type="AUTHORIZED_OPEN",
            biometric_id=engineer.biometric_id,
            auth_method=payload.auth_method,
            engineer_id=engineer.id,
            engineer_name=engineer.full_name,
            engineer_role=engineer.role,
            engineer_photo_url=engineer.photo_url,
            open_duration_seconds=None,
            message=msg,
        )
        db.add(log)
        await db.flush()

        meta: dict[str, Any] = {
            "event_type": "AUTHORIZED_OPEN",
            "engineer_id": engineer.id,
            "engineer_name": engineer.full_name,
            "engineer_role": engineer.role,
            "engineer_photo_url": engineer.photo_url,
            "biometric_id": engineer.biometric_id,
            "auth_method": payload.auth_method,
            "timestamp": server_now.isoformat(),
        }
        if device_ts is not None:
            meta["device_timestamp"] = device_ts.isoformat()

        pending = await notifier.queue(
            db,
            NotificationMessage(
                category="ACCESS",
                severity="INFO",
                title="Panel Unlocked (Authorized)",
                message=msg,
                metadata=meta,
            ),
        )
        await db.commit()
        await notifier.dispatch(db, pending)

        await manager.broadcast(
            "access_event",
            {
                "event_type": "AUTHORIZED_OPEN",
                "message": msg,
                "access_state": serialize_access_state(state, server_now),
                "log_id": log.id,
            },
        )
        return {
            "status": "processed",
            "debounced": False,
            "door_state": state.door_state,
            "event_type": "AUTHORIZED_OPEN",
            "engineer_name": engineer.full_name,
            "open_duration_seconds": None,
            "message": msg,
        }

    # ------------------------------------------------------------------
    # 3. Door Closed (3-second debounce + ignore redundant when already CLOSED)
    # ------------------------------------------------------------------
    if (
        state.last_event_type == "DOOR_CLOSED"
        and last_event_at is not None
        and 0.0 <= (server_now - last_event_at).total_seconds() < debounce_window
    ):
        return {
            "status": "debounced",
            "debounced": True,
            "door_state": state.door_state,
            "event_type": "PANEL_CLOSED",
            "engineer_name": None,
            "open_duration_seconds": None,
            "message": "Duplicate DOOR_CLOSED ignored within debounce window.",
        }

    if state.door_state == "CLOSED":
        return {
            "status": "ignored_already_closed",
            "debounced": False,
            "door_state": "CLOSED",
            "event_type": "PANEL_CLOSED",
            "engineer_name": None,
            "open_duration_seconds": None,
            "message": "Panel is already closed; redundant DOOR_CLOSED ignored.",
        }

    opened_at = ensure_utc(state.opened_at)
    duration_seconds: int | None = None
    if opened_at is not None and state.door_state in ("OPEN", "DOOR_AJAR"):
        duration_seconds = max(0, int((server_now - opened_at).total_seconds()))

    prev_eng_id = state.opened_by_engineer_id
    prev_eng_name = state.opened_by_name
    prev_eng_role = state.opened_by_role
    prev_eng_photo = state.opened_by_photo_url

    state.door_state = "CLOSED"
    state.opened_at = None
    state.opened_by_engineer_id = None
    state.opened_by_name = None
    state.opened_by_role = None
    state.opened_by_photo_url = None
    state.ajar_alert_sent = False
    state.last_event_type = "DOOR_CLOSED"
    state.last_event_at = server_now
    state.updated_at = server_now

    if duration_seconds is not None:
        dur_str = format_duration(duration_seconds)
        msg = f"Panel closed at {clock_str} (Open duration: {dur_str})."
    else:
        dur_str = None
        msg = f"Panel closed at {clock_str}."

    log = AccessLog(
        timestamp=server_now,
        event_type="PANEL_CLOSED",
        biometric_id=None,
        auth_method="REED_SWITCH",
        engineer_id=prev_eng_id,
        engineer_name=prev_eng_name,
        engineer_role=prev_eng_role,
        engineer_photo_url=prev_eng_photo,
        open_duration_seconds=duration_seconds,
        message=msg,
    )
    db.add(log)
    await db.flush()

    close_meta: dict[str, Any] = {
        "event_type": "PANEL_CLOSED",
        "engineer_id": prev_eng_id,
        "engineer_name": prev_eng_name,
        "engineer_role": prev_eng_role,
        "engineer_photo_url": prev_eng_photo,
        "open_duration_seconds": duration_seconds,
        "open_duration_label": dur_str,
        "timestamp": server_now.isoformat(),
    }
    if device_ts is not None:
        close_meta["device_timestamp"] = device_ts.isoformat()

    pending = await notifier.queue(
        db,
        NotificationMessage(
            category="ACCESS",
            severity="INFO",
            title="Panel Door Secured",
            message=msg,
            metadata=close_meta,
        ),
    )
    await db.commit()
    await notifier.dispatch(db, pending)

    await manager.broadcast(
        "access_event",
        {
            "event_type": "PANEL_CLOSED",
            "message": msg,
            "open_duration_seconds": duration_seconds,
            "access_state": serialize_access_state(state, server_now),
            "log_id": log.id,
        },
    )
    return {
        "status": "processed",
        "debounced": False,
        "door_state": state.door_state,
        "event_type": "PANEL_CLOSED",
        "engineer_name": prev_eng_name,
        "open_duration_seconds": duration_seconds,
        "message": msg,
    }


async def _record_unauthorized(
    db: AsyncSession,
    state: AccessState,
    payload: AccessEventPayload,
    server_now: datetime,
    device_ts: datetime | None,
    clock_str: str,
    notifier: NotificationService,
    manager: ConnectionManager,
) -> dict[str, Any]:
    attempted_id = payload.biometric_id or "UNKNOWN"
    msg = f"Unauthorized access attempt at {clock_str} (Biometric ID: {attempted_id})"

    log = AccessLog(
        timestamp=server_now,
        event_type="UNAUTHORIZED_ATTEMPT",
        biometric_id=attempted_id,
        auth_method=payload.auth_method,
        engineer_id=None,
        engineer_name=None,
        engineer_role=None,
        engineer_photo_url=None,
        open_duration_seconds=None,
        message=msg,
    )
    db.add(log)
    await db.flush()

    meta: dict[str, Any] = {
        "event_type": "UNAUTHORIZED_ATTEMPT",
        "biometric_id": attempted_id,
        "auth_method": payload.auth_method,
        "timestamp": server_now.isoformat(),
    }
    if device_ts is not None:
        meta["device_timestamp"] = device_ts.isoformat()

    pending = await notifier.queue(
        db,
        NotificationMessage(
            category="SECURITY",
            severity="CRITICAL",
            title="Security Alert: Unauthorized Access Attempt",
            message=msg,
            metadata=meta,
        ),
    )
    await db.commit()
    await notifier.dispatch(db, pending)

    await manager.broadcast(
        "access_event",
        {
            "event_type": "UNAUTHORIZED_ATTEMPT",
            "message": msg,
            "biometric_id": attempted_id,
            "access_state": serialize_access_state(state, server_now),
            "log_id": log.id,
        },
    )
    return {
        "status": "security_alert",
        "debounced": False,
        "door_state": state.door_state,
        "event_type": "UNAUTHORIZED_ATTEMPT",
        "engineer_name": None,
        "open_duration_seconds": None,
        "message": msg,
    }


async def check_door_ajar(
    db: AsyncSession,
    notifier: NotificationService = notification_service,
    manager: ConnectionManager = ws_manager,
    now: datetime | None = None,
) -> bool:
    """Emit a 'Panel Left Open' warning if door remains OPEN past configured threshold."""
    ref_now = ensure_utc(now) or utcnow()
    state = await get_or_create_access_state(db)
    if state.door_state != "OPEN" or state.ajar_alert_sent or state.opened_at is None:
        return False

    hw = await db.get(HardwareStatus, 1)
    default_thresh = int(get_settings().panel_config.get("doorAjarThresholdSeconds", 300))
    threshold = hw.door_ajar_threshold_seconds if hw else default_thresh

    opened_at = ensure_utc(state.opened_at)
    assert opened_at is not None
    elapsed = int((ref_now - opened_at).total_seconds())
    if elapsed < threshold:
        return False

    state.door_state = "DOOR_AJAR"
    state.ajar_alert_sent = True
    state.updated_at = ref_now

    dur_str = format_duration(elapsed)
    by_who = f" (opened by {state.opened_by_name})" if state.opened_by_name else ""
    msg = f"Panel Left Open — Door ajar for {dur_str}{by_who}. Please close and latch the cabinet."

    log = AccessLog(
        timestamp=ref_now,
        event_type="DOOR_AJAR",
        biometric_id=None,
        auth_method="WATCHDOG",
        engineer_id=state.opened_by_engineer_id,
        engineer_name=state.opened_by_name,
        engineer_role=state.opened_by_role,
        engineer_photo_url=state.opened_by_photo_url,
        open_duration_seconds=elapsed,
        message=msg,
    )
    db.add(log)
    await db.flush()

    pending = await notifier.queue(
        db,
        NotificationMessage(
            category="SECURITY",
            severity="WARNING",
            title="Panel Left Open (Door Ajar)",
            message=msg,
            metadata={
                "event_type": "DOOR_AJAR",
                "engineer_id": state.opened_by_engineer_id,
                "engineer_name": state.opened_by_name,
                "engineer_photo_url": state.opened_by_photo_url,
                "open_duration_seconds": elapsed,
                "threshold_seconds": threshold,
            },
        ),
    )
    await db.commit()
    await notifier.dispatch(db, pending)

    await manager.broadcast(
        "access_event",
        {
            "event_type": "DOOR_AJAR",
            "message": msg,
            "access_state": serialize_access_state(state, ref_now),
            "log_id": log.id,
        },
    )
    return True
