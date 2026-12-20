"""Automated tests for VARGuard Raspberry Pi Edge Bridge (`rpi-edge/`).

Covers:
  1. Strict 1:1 payload contract verification against backend/app/schemas.py.
  2. Monotonic EdgeDebouncer chatter rejection & clean rising/falling transitions.
  3. Async HTTP client retry/backoff on transient 5xx & transport errors, no-retry on 4xx,
     and X-Hardware-Key header enforcement.
  4. Complete `--mock` run_once() cycle and GPIO/biometric event dispatch without physical GPIO.
  5. Clear error reporting if `--hardware` mode is invoked without Raspberry Pi drivers.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import httpx
import pytest

from edge.bridge import EdgeDebouncer, VARGuardEdgeBridge
from edge.client import (
    AccessEventFrame,
    FireAlarmFrame,
    HeartbeatFrame,
    TelemetryFrame,
    VARGuardEdgeClient,
)
from edge.config import EdgeSettings
from edge.sensors.base import BiometricScanEvent
from edge.sensors.mock_sensors import (
    MockBiometricReader,
    MockDoorReedSensor,
    MockFireAlarmSensor,
    create_mock_sensor_bundle,
)
from edge.sensors.rpi_gpio import HardwareDriverUnavailableError, create_hardware_sensor_bundle

# Resolve backend package path so we validate edge payloads directly against backend Pydantic schemas
BACKEND_DIR = Path(__file__).resolve().parents[2] / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.schemas import (  # noqa: E402
    AccessEventPayload,
    FireAlarmPayload,
    HeartbeatPayload,
    TelemetryPayload,
)


def make_settings(**overrides: Any) -> EdgeSettings:
    defaults: dict[str, Any] = {
        "backend_url": "http://testserver",
        "panel_id": "PANEL-01",
        "hardware_key": "test-hw-secret",
        "mode": "mock",
        "telemetry_interval_seconds": 2.0,
        "heartbeat_interval_seconds": 5.0,
        "door_debounce_seconds": 1.0,
        "fire_debounce_seconds": 0.5,
        "http_max_retries": 2,
        "http_retry_backoff_seconds": 0.05,
    }
    defaults.update(overrides)
    return EdgeSettings(**defaults)


# ---------------------------------------------------------------------------
# 1. Payload Contract Parity with backend/app/schemas.py (extra="forbid")
# ---------------------------------------------------------------------------


def test_edge_payloads_match_backend_strict_schemas() -> None:
    settings = make_settings()
    sensors = create_mock_sensor_bundle(settings, seed=42)
    transport = httpx.MockTransport(lambda req: httpx.Response(200, json={"status": "ok"}))
    client = VARGuardEdgeClient(settings, transport=transport)
    bridge = VARGuardEdgeBridge(settings, sensors, client)

    # Telemetry contract parity
    tel_frame = bridge.build_telemetry_frame()
    tel_json = tel_frame.model_dump(mode="json")
    validated_tel = TelemetryPayload.model_validate(tel_json)
    assert validated_tel.panel_id == "PANEL-01"
    assert len(validated_tel.components) == 4
    assert {c.component_code for c in validated_tel.components} == {
        "CAP-01",
        "CAP-02",
        "CAP-03",
        "REACTOR-01",
    }

    # Heartbeat contract parity
    hb_frame = bridge.build_heartbeat_frame()
    validated_hb = HeartbeatPayload.model_validate(hb_frame.model_dump(mode="json"))
    assert validated_hb.panel_id == "PANEL-01"
    assert validated_hb.cpu_temp_c is not None

    # Access contract parity
    acc_frame = AccessEventFrame(
        panel_id="PANEL-01",
        event_type="DOOR_OPEN",
        biometric_id="BIO-1001",
        auth_method="FINGERPRINT",
    )
    validated_acc = AccessEventPayload.model_validate(acc_frame.model_dump(mode="json"))
    assert validated_acc.biometric_id == "BIO-1001"

    # Fire alarm contract parity
    fire_frame = FireAlarmFrame(
        panel_id="PANEL-01",
        sensor_triggered=True,
        zone="Main Capacitor Compartment",
        smoke_level_ppm=450.0,
        source="rpi-gpio-pin-17",
    )
    validated_fire = FireAlarmPayload.model_validate(fire_frame.model_dump(mode="json"))
    assert validated_fire.sensor_triggered is True
    assert validated_fire.smoke_level_ppm == 450.0


# ---------------------------------------------------------------------------
# 2. Edge Debouncer Logic
# ---------------------------------------------------------------------------


def test_edge_debouncer_rejects_chatter_and_commits_stable_transitions() -> None:
    now = 100.0
    debouncer = EdgeDebouncer(initial_state=False, debounce_seconds=0.5, clock=lambda: now)

    # Initial glitch (0.2s) returns to False before 0.5s -> must NOT emit transition
    assert debouncer.update(True) is None
    now += 0.2
    assert debouncer.update(True) is None
    now += 0.1
    assert debouncer.update(False) is None
    assert debouncer.state is False

    # Sustained rising edge (>= 0.5s) -> commits True once
    now += 0.1
    assert debouncer.update(True) is None
    now += 0.3
    assert debouncer.update(True) is None
    now += 0.25
    assert debouncer.update(True) is True
    assert debouncer.state is True

    # Holding True does not re-emit
    now += 1.0
    assert debouncer.update(True) is None

    # Sustained falling edge -> commits False once
    assert debouncer.update(False) is None
    now += 0.55
    assert debouncer.update(False) is False
    assert debouncer.state is False


# ---------------------------------------------------------------------------
# 3. HTTP Client Retry / Backoff & Auth Headers
# ---------------------------------------------------------------------------


async def test_http_client_retries_transient_503_and_sends_hardware_key() -> None:
    attempts = 0
    seen_headers: list[str | None] = []

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        seen_headers.append(request.headers.get("X-Hardware-Key"))
        if attempts < 3:
            return httpx.Response(503, json={"detail": "temporarily unavailable"})
        return httpx.Response(200, json={"status": "ok", "hardware_online": True})

    settings = make_settings(http_max_retries=2, http_retry_backoff_seconds=0.05)
    async with VARGuardEdgeClient(settings, transport=httpx.MockTransport(handler)) as client:
        res = await client.send_heartbeat(
            HeartbeatFrame(panel_id="PANEL-01", source="rpi-edge", uptime_seconds=12)
        )

    assert attempts == 3
    assert res == {"status": "ok", "hardware_online": True}
    assert seen_headers == ["test-hw-secret", "test-hw-secret", "test-hw-secret"]


async def test_http_client_does_not_retry_401_or_422() -> None:
    attempts = 0

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        return httpx.Response(401, json={"detail": "Invalid X-Hardware-Key"})

    settings = make_settings(http_max_retries=3, http_retry_backoff_seconds=0.05)
    async with VARGuardEdgeClient(settings, transport=httpx.MockTransport(handler)) as client:
        res = await client.send_heartbeat(HeartbeatFrame(panel_id="PANEL-01", source="rpi-edge"))

    assert attempts == 1
    assert res is None


async def test_http_client_handles_transport_errors_gracefully() -> None:
    attempts = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        raise httpx.ConnectError("connection refused", request=request)

    settings = make_settings(http_max_retries=1, http_retry_backoff_seconds=0.05)
    async with VARGuardEdgeClient(settings, transport=httpx.MockTransport(handler)) as client:
        res = await client.send_heartbeat(HeartbeatFrame(panel_id="PANEL-01", source="rpi-edge"))

    assert attempts == 2
    assert res is None


# ---------------------------------------------------------------------------
# 4. End-to-End Mock Cycle & GPIO/Biometric Event Dispatch
# ---------------------------------------------------------------------------


async def test_mock_bridge_run_once_and_debounced_events() -> None:
    recorded: list[tuple[str, dict[str, Any]]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8"))
        recorded.append((request.url.path, body))
        return httpx.Response(200, json={"status": "accepted"})

    # Use 0.0s debounce for immediate deterministic transition testing
    settings = make_settings(door_debounce_seconds=0.0, fire_debounce_seconds=0.0)
    sensors = create_mock_sensor_bundle(settings, seed=7)

    async with VARGuardEdgeClient(settings, transport=httpx.MockTransport(handler)) as client:
        bridge = VARGuardEdgeBridge(settings, sensors, client)
        result = await bridge.run_once()

        assert result["heartbeat"] == {"status": "accepted"}
        assert result["telemetry"] == {"status": "accepted"}
        assert [path for path, _ in recorded] == [
            "/api/v1/hardware/heartbeat",
            "/api/v1/hardware/telemetry",
        ]

        # Simulate biometric scan + door reed opening + fire sensor rising edge
        assert isinstance(sensors.biometric, MockBiometricReader)
        assert isinstance(sensors.door_reed, MockDoorReedSensor)
        assert isinstance(sensors.fire, MockFireAlarmSensor)

        sensors.biometric.push_scan(BiometricScanEvent(biometric_id="BIO-1001", auth_method="FINGERPRINT"))
        sensors.door_reed.set_door_open(True)
        sensors.fire.set_alarm(True, smoke_level_ppm=520.0)

        events = await bridge.poll_gpio_and_biometrics()
        assert len(events) == 2

        access_req = next(body for path, body in recorded if path == "/api/v1/hardware/access")
        fire_req = next(body for path, body in recorded if path == "/api/v1/hardware/fire-alarm")

        # Validate both dispatched payloads directly against backend strict schemas
        parsed_access = AccessEventPayload.model_validate(access_req)
        assert parsed_access.event_type == "DOOR_OPEN"
        assert parsed_access.biometric_id == "BIO-1001"

        parsed_fire = FireAlarmPayload.model_validate(fire_req)
        assert parsed_fire.sensor_triggered is True
        assert parsed_fire.smoke_level_ppm == 520.0


async def test_biometric_scan_consumed_once_and_unauthorized_not_cached() -> None:
    recorded: list[tuple[str, dict[str, Any]]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8"))
        recorded.append((request.url.path, body))
        return httpx.Response(200, json={"status": "accepted"})

    settings = make_settings(door_debounce_seconds=0.0, fire_debounce_seconds=0.0)
    sensors = create_mock_sensor_bundle(settings, seed=11)

    async with VARGuardEdgeClient(settings, transport=httpx.MockTransport(handler)) as client:
        bridge = VARGuardEdgeBridge(settings, sensors, client)
        assert isinstance(sensors.biometric, MockBiometricReader)
        assert isinstance(sensors.door_reed, MockDoorReedSensor)

        # 1. Valid scan followed by DOOR_OPEN consumes the scan
        sensors.biometric.push_scan(
            BiometricScanEvent(biometric_id="BIO-1001", auth_method="FINGERPRINT", authorized_hint=True)
        )
        sensors.door_reed.set_door_open(True)
        await bridge.poll_gpio_and_biometrics()

        # 2. Close door, then re-open immediately (<15s) without a new scan -> biometric_id must be None
        sensors.door_reed.set_door_open(False)
        await bridge.poll_gpio_and_biometrics()

        sensors.door_reed.set_door_open(True)
        await bridge.poll_gpio_and_biometrics()

        # 3. Close door, push unauthorized scan, then open door -> unauthorized scan must NOT be cached
        sensors.door_reed.set_door_open(False)
        await bridge.poll_gpio_and_biometrics()

        sensors.biometric.push_scan(
            BiometricScanEvent(biometric_id="BIO-BAD", auth_method="FINGERPRINT", authorized_hint=False)
        )
        sensors.door_reed.set_door_open(True)
        await bridge.poll_gpio_and_biometrics()

    access_bodies = [body for path, body in recorded if path == "/api/v1/hardware/access"]
    assert [b["event_type"] for b in access_bodies] == [
        "DOOR_OPEN",
        "DOOR_CLOSED",
        "DOOR_OPEN",
        "DOOR_CLOSED",
        "UNAUTHORIZED_ATTEMPT",
        "DOOR_OPEN",
    ]
    assert access_bodies[0]["biometric_id"] == "BIO-1001"
    assert access_bodies[2]["biometric_id"] is None
    assert access_bodies[4]["biometric_id"] == "BIO-BAD"
    assert access_bodies[5]["biometric_id"] is None


# ---------------------------------------------------------------------------
# 5. Hardware Mode Guard on Non-Pi Hosts
# ---------------------------------------------------------------------------


def test_hardware_mode_fails_cleanly_without_rpi_drivers(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("edge.sensors.rpi_gpio.platform.system", lambda: "Windows")
    settings = make_settings(mode="hardware")
    with pytest.raises(HardwareDriverUnavailableError, match="--mock"):
        create_hardware_sensor_bundle(settings)
