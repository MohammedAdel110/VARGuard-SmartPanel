"""Async HTTP client matching VARGuard Smart Panel Hardware Contract (/api/v1/hardware/*)."""

from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timezone
from typing import Any, Literal

import httpx
from pydantic import BaseModel, ConfigDict, Field

from edge.config import EdgeSettings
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
# Async HTTP Client with Retry/Backoff & Non-Blocking Error Handling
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

    async def __aenter__(self) -> VARGuardEdgeClient:
        return self

    async def __aexit__(self, exc_type, exc, tb) -> None:
        await self.aclose()

    async def aclose(self) -> None:
        await self._client.aclose()

    async def _post_with_retry(self, path: str, payload: dict[str, Any]) -> dict[str, Any] | None:
        """POST JSON with exponential backoff on transient transport/5xx errors.

        Never retries 4xx client/auth/validation errors and never raises unhandled
        exceptions into background edge loops.
        """
        max_attempts = 1 + self._settings.http_max_retries

        for attempt in range(1, max_attempts + 1):
            try:
                response = await self._client.post(path, json=payload)
                if 200 <= response.status_code < 300:
                    return response.json()

                # Do NOT retry 4xx errors (401 auth, 422 schema validation, 409 conflict)
                if 400 <= response.status_code < 500:
                    logger.error(
                        "Backend rejected %s with HTTP %s (no retry): %s",
                        path,
                        response.status_code,
                        response.text[:300],
                    )
                    return None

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
                return None

            if attempt < max_attempts:
                delay = self._settings.http_retry_backoff_seconds * (2 ** (attempt - 1))
                await asyncio.sleep(delay)

        logger.error("Exhausted %d attempts posting to %s; dropping frame safely.", max_attempts, path)
        return None

    async def send_heartbeat(self, frame: HeartbeatFrame) -> dict[str, Any] | None:
        return await self._post_with_retry(
            "/api/v1/hardware/heartbeat",
            frame.model_dump(mode="json"),
        )

    async def send_telemetry(self, frame: TelemetryFrame) -> dict[str, Any] | None:
        return await self._post_with_retry(
            "/api/v1/hardware/telemetry",
            frame.model_dump(mode="json"),
        )

    async def send_access_event(self, frame: AccessEventFrame) -> dict[str, Any] | None:
        return await self._post_with_retry(
            "/api/v1/hardware/access",
            frame.model_dump(mode="json"),
        )

    async def send_fire_alarm(self, frame: FireAlarmFrame) -> dict[str, Any] | None:
        return await self._post_with_retry(
            "/api/v1/hardware/fire-alarm",
            frame.model_dump(mode="json"),
        )
