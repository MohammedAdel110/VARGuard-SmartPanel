"""Background Watchdog: hardware heartbeat staleness (>10s), door-ajar, maintenance & retention."""

from __future__ import annotations

import asyncio
import logging
from datetime import datetime

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.config import get_settings
from app.models import TelemetryReading, ensure_utc, utcnow
from app.services.access_control import check_door_ajar
from app.services.maintenance import evaluate_maintenance_status
from app.services.notifications import NotificationMessage, NotificationService, notification_service
from app.services.telemetry import get_or_create_hardware_status, serialize_hardware_status
from app.ws.manager import ConnectionManager, ws_manager

logger = logging.getLogger("voltguard.watchdog")


async def check_hardware_heartbeat(
    db: AsyncSession,
    notifier: NotificationService = notification_service,
    manager: ConnectionManager = ws_manager,
    now: datetime | None = None,
) -> bool:
    """Mark hardware offline if heartbeat age exceeds configured timeout (default 10s)."""
    ref_now = ensure_utc(now) or utcnow()
    hw = await get_or_create_hardware_status(db)
    if not hw.hardware_online:
        return False

    last_hb = ensure_utc(hw.last_heartbeat_at)
    if last_hb is None:
        hw.hardware_online = False
        await db.commit()
        return True

    elapsed = (ref_now - last_hb).total_seconds()
    if elapsed <= hw.heartbeat_timeout_seconds:
        return False

    hw.hardware_online = False
    hw.updated_at = ref_now

    pending = await notifier.queue(
        db,
        NotificationMessage(
            category="HARDWARE",
            severity="WARNING",
            title="Hardware Offline / Stale Data",
            message=(
                f"HARDWARE OFFLINE / STALE DATA — No heartbeat received from {hw.panel_id} "
                f"for {int(elapsed)}s (timeout: {hw.heartbeat_timeout_seconds}s)."
            ),
            metadata={
                "panel_id": hw.panel_id,
                "elapsed_seconds": round(elapsed, 1),
                "timeout_seconds": hw.heartbeat_timeout_seconds,
            },
        ),
    )
    await db.commit()
    await notifier.dispatch(db, pending)
    await manager.broadcast("hardware_status", serialize_hardware_status(hw, ref_now))
    return True


async def prune_telemetry_readings(db: AsyncSession, max_rows: int | None = None) -> int:
    """Keep at most `max_rows` most recent telemetry rows so SQLite never grows unbounded."""
    limit = max_rows if max_rows is not None else get_settings().telemetry_max_rows
    cutoff_res = await db.execute(
        select(TelemetryReading.id)
        .order_by(TelemetryReading.id.desc())
        .offset(limit)
        .limit(1)
    )
    cutoff_id = cutoff_res.scalar_one_or_none()
    if cutoff_id is None:
        return 0

    del_res = await db.execute(delete(TelemetryReading).where(TelemetryReading.id <= cutoff_id))
    await db.commit()
    deleted = int(del_res.rowcount or 0)
    if deleted > 0:
        logger.info("Pruned %d old telemetry_readings rows (retention=%d)", deleted, limit)
    return deleted


async def run_watchdog_tick(
    db: AsyncSession,
    notifier: NotificationService = notification_service,
    manager: ConnectionManager = ws_manager,
    now: datetime | None = None,
    run_prune: bool = False,
) -> dict[str, bool | int]:
    """Execute one deterministic watchdog cycle (also directly callable in unit tests)."""
    ref_now = ensure_utc(now) or utcnow()
    hw_went_offline = await check_hardware_heartbeat(db, notifier=notifier, manager=manager, now=ref_now)
    door_ajar_triggered = await check_door_ajar(db, notifier=notifier, manager=manager, now=ref_now)
    await evaluate_maintenance_status(db, notifier=notifier, manager=manager, now=ref_now, commit=True)
    pruned = await prune_telemetry_readings(db) if run_prune else 0
    return {
        "hardware_went_offline": hw_went_offline,
        "door_ajar_triggered": door_ajar_triggered,
        "pruned_telemetry_rows": pruned,
    }


async def watchdog_loop(
    session_factory: async_sessionmaker[AsyncSession],
    poll_interval_seconds: float = 1.0,
) -> None:
    """Continuous background watchdog loop managed by FastAPI lifespan."""
    logger.info("Starting VARGuard background watchdog (interval=%.1fs)", poll_interval_seconds)
    tick_count = 0
    try:
        while True:
            tick_count += 1
            should_prune = (tick_count % 60) == 0
            try:
                async with session_factory() as db:
                    await run_watchdog_tick(db, run_prune=should_prune)
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                logger.exception("Watchdog tick error: %s", exc)
            await asyncio.sleep(poll_interval_seconds)
    except asyncio.CancelledError:
        logger.info("VARGuard background watchdog stopped.")
