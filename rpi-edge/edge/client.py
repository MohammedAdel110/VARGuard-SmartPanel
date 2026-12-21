"""Async HTTP client matching VARGuard Smart Panel Hardware Contract (/api/v1/hardware/*)."""

from __future__ import annotations

import asyncio
import json
import logging
import os
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Literal

import httpx
from pydantic import BaseModel, ConfigDict, Field

from edge.config import EDGE_ROOT, EdgeSettings
from edge.sensors.base import AuthMethod

logger = logging.getLogger("varguard.edge.client")


# ---------------------------------------------------------------------------
# Strict Hardware Contract Payloads (1:1 mirror of backend/app/schemas.py)
# ---------------------------------------------------------------------------


class HeartbeatFrame(BaseModel):
    model_config = ConfigDict(extra="forbid")

    panel_id: str = Field(..., min_length=1, max_length=64)
    source: str = Field(..., min_length=1, max_length=64)
    firmware_version: str | None = Field(default="1.0.0", max_length=32)
    uptime_seconds: int | None = Field(default=None, ge=0, le=315_360_000)
    cpu_temp_c: float | None = Field(default=None, ge=-20.0, le=125.0)
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class ComponentTelemetryFrame(BaseModel):
    model_config = ConfigDict(extra="forbid")

    component_code: str = Field(..., min_length=1, max_length=32)
    voltage_v: float = Field(..., ge=0.0, le=1500.0)
    current_a: float = Field(..., ge=0.0, le=2000.0)
    temperature_c: float = Field(..., ge=-40.0, le=200.0)
    thd_voltage_pct: float = Field(..., ge=0.0, le=100.0)
    is_energized: bool = True


class TelemetryFrame(BaseModel):
    model_config = ConfigDict(extra="forbid")

    panel_id: str = Field(..., min_length=1, max_length=64)
    source: str = Field(..., min_length=1, max_length=64)
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    sample_interval_seconds: float = Field(..., gt=0.0, le=3600.0)
    panel_voltage_v: float = Field(..., ge=0.0, le=1500.0)
    panel_current_a: float = Field(..., ge=0.0, le=2000.0)
    frequency_hz: float | None = Field(default=50.0, ge=40.0, le=70.0)
    power_factor: float | None = Field(default=0.98, ge=0.0, le=1.0)
    ambient_temp_c: float | None = Field(default=35.0, ge=-40.0, le=200.0)
    thd_voltage_pct: float | None = Field(default=2.0, ge=0.0, le=100.0)
    components: list[ComponentTelemetryFrame] = Field(default_factory=list)


class AccessEventFrame(BaseModel):
    model_config = ConfigDict(extra="forbid")

    panel_id: str = Field(..., min_length=1, max_length=64)
    event_type: Literal["DOOR_OPEN", "DOOR_CLOSED", "UNAUTHORIZED_ATTEMPT"]
    biometric_id: str | None = Field(default=None, max_length=64)
    auth_method: AuthMethod | None = Field(default="FINGERPRINT")
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class FireAlarmFrame(BaseModel):
    model_config = ConfigDict(extra="forbid")

    panel_id: str = Field(..., min_length=1, max_length=64)
    sensor_triggered: bool
    zone: str = Field(default="Main Capacitor Compartment", min_length=1, max_length=120)
    smoke_level_ppm: float | None = Field(default=None, ge=0.0, le=50000.0)
    source: str = Field(default="rpi-gpio", min_length=1, max_length=64)
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


# ---------------------------------------------------------------------------
# Persistent Local Spool Queue for Critical Events (Fire & Access)
# ---------------------------------------------------------------------------


class CriticalEventSpool:
    """Crash-safe JSONL spool queue for critical hardware events during backend outages.

    Telemetry remains best-effort (real-time readings), while safety/security-critical
    events (fire alarm triggers and door access events) are persisted atomically to disk
    and flushed in FIFO order once backend connectivity recovers.
    """

    def __init__(self, spool_path: Path, max_items: int = 1000) -> None:
        self._path = spool_path
        self._max_items = max(1, int(max_items))
        self._io_lock = threading.Lock()

    @property
    def path(self) -> Path:
        return self._path

    def _load_all_unlocked(self) -> list[dict[str, Any]]:
        if not self._path.exists():
            return []
        items: list[dict[str, Any]] = []
        try:
            with self._path.open("r", encoding="utf-8") as fh:
                for line in fh:
                    raw = line.strip()
                    if not raw:
                        continue
                    try:
                        parsed = json.loads(raw)
                        if (
                            isinstance(parsed, dict)
                            and isinstance(parsed.get("path"), str)
                            and isinstance(parsed.get("payload"), dict)
                        ):
                            items.append(parsed)
                    except json.JSONDecodeError:
                        logger.warning("Skipping corrupt line in critical event spool %s", self._path)
        except OSError as exc:
            logger.error("Failed reading critical event spool %s: %s", self._path, exc)
        return items

    def _replace_all_unlocked(self, items: list[dict[str, Any]]) -> None:
        if not items:
            try:
                if self._path.exists():
                    self._path.unlink()
            except OSError as exc:
                logger.warning("Could not remove empty spool file %s: %s", self._path, exc)
            return

        trimmed = items[-self._max_items :]
        self._path.parent.mkdir(parents=True, exist_ok=True)
        tmp_path = self._path.with_name(f"{self._path.name}.tmp")
        try:
            with tmp_path.open("w", encoding="utf-8") as fh:
                for entry in trimmed:
                    fh.write(json.dumps(entry, ensure_ascii=False) + "\n")
                fh.flush()
                os.fsync(fh.fileno())
            os.replace(tmp_path, self._path)
        except OSError as exc:
            logger.error("Failed persisting critical event spool %s: %s", self._path, exc)
            try:
                if tmp_path.exists():
                    tmp_path.unlink()
            except OSError:
                pass

    def load_all(self) -> list[dict[str, Any]]:
        with self._io_lock:
            return self._load_all_unlocked()

    def replace_all(self, items: list[dict[str, Any]]) -> None:
        with self._io_lock:
            self._replace_all_unlocked(items)

    def enqueue(self, path: str, payload: dict[str, Any]) -> int:
        with self._io_lock:
            items = self._load_all_unlocked()
            items.append(
                {
                    "id": uuid.uuid4().hex,
                    "path": path,
                    "payload": payload,
                    "queued_at": datetime.now(timezone.utc).isoformat(),
                }
            )
            if len(items) > self._max_items:
                dropped = len(items) - self._max_items
                logger.warning(
                    "Critical event spool reached max_items=%d; dropping %d oldest item(s).",
                    self._max_items,
                    dropped,
                )
                items = items[-self._max_items :]
            self._replace_all_unlocked(items)
            return len(items)

    def drop_processed(self, processed_items: list[dict[str, Any]]) -> int:
        """Remove only the exact processed entries from disk, preserving any newly enqueued events."""
        with self._io_lock:
            current = self._load_all_unlocked()
            if not processed_items or not current:
                return len(current)

            for target in processed_items:
                target_id = target.get("id")
                if isinstance(target_id, str) and target_id:
                    for idx, existing in enumerate(current):
                        if existing.get("id") == target_id:
                            current.pop(idx)
                            break
                else:
                    for idx, existing in enumerate(current):
                        if existing == target:
                            current.pop(idx)
                            break

            self._replace_all_unlocked(current)
            return len(current)

    def pending_count(self) -> int:
        with self._io_lock:
            return len(self._load_all_unlocked())


# ---------------------------------------------------------------------------
# Async HTTP Client with Retry/Backoff, Critical Event Spool & Non-Blocking Errors
# ---------------------------------------------------------------------------


class VARGuardEdgeClient:
    """Resilient async HTTP client for streaming edge payloads to VARGuard Backend."""

    def __init__(
        self,
        settings: EdgeSettings,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._settings = settings
        headers: dict[str, str] = {
            "Accept": "application/json",
            "Content-Type": "application/json",
            "User-Agent": f"VARGuard-Edge/{settings.firmware_version}",
        }
        if settings.hardware_key.strip():
            headers["X-Hardware-Key"] = settings.hardware_key.strip()

        self._client = httpx.AsyncClient(
            base_url=settings.backend_url,
            headers=headers,
            timeout=httpx.Timeout(settings.http_timeout_seconds),
            transport=transport,
        )
        raw_spool = Path(settings.event_spool_path)
        if not raw_spool.is_absolute():
            raw_spool = (EDGE_ROOT / raw_spool).resolve()
        self._spool = CriticalEventSpool(raw_spool, max_items=settings.event_spool_max_items)
        self._spool_lock = asyncio.Lock()
        self._flush_lock = asyncio.Lock()

    async def __aenter__(self) -> VARGuardEdgeClient:
        return self

    async def __aexit__(self, exc_type, exc, tb) -> None:
        await self.aclose()

    async def aclose(self) -> None:
        await self._client.aclose()

    @property
    def pending_critical_events(self) -> int:
        return self._spool.pending_count()

    async def _post_with_retry_detailed(
        self,
        path: str,
        payload: dict[str, Any],
    ) -> tuple[dict[str, Any] | None, bool]:
        """POST JSON with exponential backoff on transient transport/5xx errors.

        Returns `(response_json_or_none, is_transient_failure)`.
        Never retries 4xx client/auth/validation errors and never raises unhandled
        exceptions into background edge loops.
        """
        max_attempts = 1 + self._settings.http_max_retries

        for attempt in range(1, max_attempts + 1):
            try:
                response = await self._client.post(path, json=payload)
                if 200 <= response.status_code < 300:
                    return response.json(), False

                # Do NOT retry 4xx errors (401 auth, 422 schema validation, 409 conflict)
                if 400 <= response.status_code < 500:
                    logger.error(
                        "Backend rejected %s with HTTP %s (no retry): %s",
                        path,
                        response.status_code,
                        response.text[:300],
                    )
                    return None, False

                logger.warning(
                    "Transient HTTP %s on %s (attempt %d/%d)",
                    response.status_code,
                    path,
                    attempt,
                    max_attempts,
                )
            except (httpx.TransportError, httpx.TimeoutException) as exc:
                logger.warning(
                    "Transport error on %s (attempt %d/%d): %s",
                    path,
                    attempt,
                    max_attempts,
                    exc,
                )
            except Exception as exc:
                logger.error("Unexpected error posting to %s: %s", path, exc)
                return None, False

            if attempt < max_attempts:
                delay = self._settings.http_retry_backoff_seconds * (2 ** (attempt - 1))
                await asyncio.sleep(delay)

        logger.error("Exhausted %d attempts posting to %s.", max_attempts, path)
        return None, True

    async def _post_with_retry(self, path: str, payload: dict[str, Any]) -> dict[str, Any] | None:
        res, _ = await self._post_with_retry_detailed(path, payload)
        return res

    async def _load_spool_snapshot(self) -> list[dict[str, Any]]:
        async with self._spool_lock:
            return await asyncio.to_thread(self._spool.load_all)

    async def _enqueue_critical_event(self, path: str, payload: dict[str, Any]) -> int:
        async with self._spool_lock:
            return await asyncio.to_thread(self._spool.enqueue, path, payload)

    async def _drop_processed_events(self, processed: list[dict[str, Any]]) -> int:
        async with self._spool_lock:
            return await asyncio.to_thread(self._spool.drop_processed, processed)

    async def _pending_critical_events_async(self) -> int:
        async with self._spool_lock:
            return await asyncio.to_thread(self._spool.pending_count)

    async def flush_critical_events(self) -> int:
        """Flush queued critical fire/access events in FIFO order once connectivity is back.

        Uses snapshot-and-drop under `self._spool_lock` so concurrent `enqueue()` calls
        (e.g. a fire alarm from `_gpio_loop` during an active flush) are never lost or
        overwritten. All blocking spool disk I/O is offloaded via `asyncio.to_thread`.
        """
        async with self._flush_lock:
            total_flushed = 0
            remaining_count = 0

            while True:
                queued = await self._load_spool_snapshot()
                if not queued:
                    remaining_count = 0
                    break

                processed: list[dict[str, Any]] = []
                batch_flushed = 0
                hit_transient = False

                for item in queued:
                    res, transient = await self._post_with_retry_detailed(
                        item["path"],
                        item["payload"],
                    )
                    if res is not None:
                        batch_flushed += 1
                        processed.append(item)
                        continue
                    if transient:
                        # Stop flushing on transient outage and keep this + subsequent events in FIFO order
                        hit_transient = True
                        break
                    # Permanent 4xx error on queued event: drop corrupt entry and continue flushing newer events
                    logger.error("Dropping permanently rejected queued event for %s.", item["path"])
                    processed.append(item)

                if processed:
                    remaining_count = await self._drop_processed_events(processed)
                    total_flushed += batch_flushed
                else:
                    remaining_count = len(queued)

                if hit_transient or not processed or remaining_count == 0:
                    break

            if total_flushed > 0:
                logger.info(
                    "Flushed %d queued critical event(s) to backend (%d remaining).",
                    total_flushed,
                    remaining_count,
                )
            return total_flushed

    async def _send_critical_event(self, path: str, payload: dict[str, Any]) -> dict[str, Any] | None:
        # Attempt to drain older queued critical events first to preserve chronological ordering
        if await self._pending_critical_events_async() > 0:
            await self.flush_critical_events()
            if await self._pending_critical_events_async() > 0:
                # Backend still unreachable -> spool behind earlier queued events
                count = await self._enqueue_critical_event(path, payload)
                logger.warning(
                    "Backend still unreachable; spooled critical event for %s (queued=%d).",
                    path,
                    count,
                )
                return None

        res, transient = await self._post_with_retry_detailed(path, payload)
        if res is not None:
            return res

        if transient:
            count = await self._enqueue_critical_event(path, payload)
            logger.warning(
                "Spooled critical event for %s after transient failure (queued=%d).",
                path,
                count,
            )
        return None

    async def send_heartbeat(self, frame: HeartbeatFrame) -> dict[str, Any] | None:
        res = await self._post_with_retry(
            "/api/v1/hardware/heartbeat",
            frame.model_dump(mode="json"),
        )
        if res is not None and await self._pending_critical_events_async() > 0:
            await self.flush_critical_events()
        return res

    async def send_telemetry(self, frame: TelemetryFrame) -> dict[str, Any] | None:
        # Telemetry is best-effort (real-time readings are never spooled),
        # but a successful telemetry post proves backend recovery and flushes critical events.
        res = await self._post_with_retry(
            "/api/v1/hardware/telemetry",
            frame.model_dump(mode="json"),
        )
        if res is not None and await self._pending_critical_events_async() > 0:
            await self.flush_critical_events()
        return res

    async def send_access_event(self, frame: AccessEventFrame) -> dict[str, Any] | None:
        return await self._send_critical_event(
            "/api/v1/hardware/access",
            frame.model_dump(mode="json"),
        )

    async def send_fire_alarm(self, frame: FireAlarmFrame) -> dict[str, Any] | None:
        return await self._send_critical_event(
            "/api/v1/hardware/fire-alarm",
            frame.model_dump(mode="json"),
        )
