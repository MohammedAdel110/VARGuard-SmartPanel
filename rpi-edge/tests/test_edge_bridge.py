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

import asyncio
import json
import sys
import time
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
from edge.sensors.base import (
    BiometricScanEvent,
    ElectricalMeterSensor,
    ElectricalReading,
    SensorBundle,
    ThermalReading,
    ThermalSensor,
)
from edge.sensors.mock_sensors import (
    MockBiometricReader,
    MockDoorReedSensor,
    MockElectricalMeter,
    MockFireAlarmSensor,
    MockThermalSensor,
    create_mock_sensor_bundle,
)
from edge.sensors.rpi_gpio import (
    HardwareDriverUnavailableError,
    SerialBiometricReaderDriver,
    create_hardware_sensor_bundle,
)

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


# ---------------------------------------------------------------------------
# 6. Persistent Critical Event Spool Queue (Fire & Access) vs Best-Effort Telemetry
# ---------------------------------------------------------------------------


async def test_critical_event_spool_persists_during_outage_and_flushes_on_recovery(tmp_path: Path) -> None:
    spool_file = tmp_path / "critical_events_spool.jsonl"
    backend_online = False
    delivered: list[tuple[str, dict[str, Any]]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        if not backend_online:
            raise httpx.ConnectError("backend offline", request=request)
        body = json.loads(request.content.decode("utf-8"))
        delivered.append((request.url.path, body))
        return httpx.Response(200, json={"status": "accepted"})

    settings = make_settings(
        http_max_retries=0,
        http_retry_backoff_seconds=0.05,
        event_spool_path=str(spool_file),
    )

    # Phase 1: Backend is OFFLINE -> telemetry is best-effort (dropped), fire & access are spooled to disk
    async with VARGuardEdgeClient(settings, transport=httpx.MockTransport(handler)) as client_offline:
        tel_res = await client_offline.send_telemetry(
            TelemetryFrame(
                panel_id="PANEL-01",
                source="rpi-edge",
                sample_interval_seconds=2.0,
                panel_voltage_v=401.2,
                panel_current_a=120.0,
            )
        )
        assert tel_res is None
        assert client_offline.pending_critical_events == 0

        fire_res = await client_offline.send_fire_alarm(
            FireAlarmFrame(
                panel_id="PANEL-01",
                sensor_triggered=True,
                zone="Main Capacitor Compartment",
                smoke_level_ppm=580.0,
                source="rpi-gpio-17",
            )
        )
        acc_res = await client_offline.send_access_event(
            AccessEventFrame(
                panel_id="PANEL-01",
                event_type="DOOR_OPEN",
                biometric_id="BIO-1001",
                auth_method="FINGERPRINT",
            )
        )
        assert fire_res is None
        assert acc_res is None
        assert client_offline.pending_critical_events == 2
        assert spool_file.is_file()

    # Phase 2: Backend recovers + fresh client instance (simulates edge restart) -> auto-flushes in FIFO order
    backend_online = True
    async with VARGuardEdgeClient(settings, transport=httpx.MockTransport(handler)) as client_recovered:
        assert client_recovered.pending_critical_events == 2

        hb_res = await client_recovered.send_heartbeat(
            HeartbeatFrame(panel_id="PANEL-01", source="rpi-edge", uptime_seconds=45)
        )
        assert hb_res == {"status": "accepted"}
        assert client_recovered.pending_critical_events == 0
        assert not spool_file.exists()

    # Heartbeat triggered automatic FIFO flush of the 2 critical events (and 0 telemetry frames were spooled)
    assert [path for path, _ in delivered] == [
        "/api/v1/hardware/heartbeat",
        "/api/v1/hardware/fire-alarm",
        "/api/v1/hardware/access",
    ]
    assert delivered[1][1]["sensor_triggered"] is True
    assert delivered[1][1]["smoke_level_ppm"] == 580.0
    assert delivered[2][1]["event_type"] == "DOOR_OPEN"
    assert delivered[2][1]["biometric_id"] == "BIO-1001"


# ---------------------------------------------------------------------------
# 7. Reliability Fixes: systemd Spool Path, Spool Concurrency, Boot Fire,
#    UART Partial-Line Buffering & Non-Blocking Sensor Reads
# ---------------------------------------------------------------------------


def test_systemd_service_allows_writable_spool_directory() -> None:
    service_path = Path(__file__).resolve().parents[1] / "systemd" / "varguard-edge.service"
    content = service_path.read_text(encoding="utf-8")
    assert "ProtectSystem=strict" in content
    assert "ReadWritePaths=/dev /opt/varguard/rpi-edge/data" in content
    assert "StateDirectory=varguard-edge" in content


async def test_critical_event_spool_preserves_concurrent_fire_enqueue_during_flush(tmp_path: Path) -> None:
    spool_file = tmp_path / "critical_events_spool.jsonl"
    first_flush_started = asyncio.Event()
    release_first_flush = asyncio.Event()
    delivered: list[tuple[str, dict[str, Any]]] = []
    fail_second_event = True

    async def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8"))
        if request.url.path == "/api/v1/hardware/access":
            first_flush_started.set()
            await release_first_flush.wait()
            delivered.append((request.url.path, body))
            return httpx.Response(200, json={"status": "accepted"})

        if request.url.path == "/api/v1/hardware/fire-alarm" and fail_second_event:
            raise httpx.ConnectError("transient outage on fire event", request=request)

        delivered.append((request.url.path, body))
        return httpx.Response(200, json={"status": "accepted"})

    settings = make_settings(
        http_max_retries=0,
        http_retry_backoff_seconds=0.05,
        event_spool_path=str(spool_file),
    )

    async with VARGuardEdgeClient(settings, transport=httpx.MockTransport(handler)) as client:
        # Seed one older access event in the spool
        await client._enqueue_critical_event(
            "/api/v1/hardware/access",
            AccessEventFrame(
                panel_id="PANEL-01",
                event_type="DOOR_OPEN",
                biometric_id="BIO-1001",
                auth_method="FINGERPRINT",
            ).model_dump(mode="json"),
        )
        assert client.pending_critical_events == 1

        # Start flushing the older event; it pauses mid-HTTP-POST
        flush_task = asyncio.create_task(client.flush_critical_events())
        await asyncio.wait_for(first_flush_started.wait(), timeout=2.0)

        # While the flush is mid-flight, a concurrent fire alarm is enqueued
        fire_payload = FireAlarmFrame(
            panel_id="PANEL-01",
            sensor_triggered=True,
            zone="Main Capacitor Compartment",
            smoke_level_ppm=777.0,
            source="rpi-gpio-pin-17",
        ).model_dump(mode="json")
        queued_count = await client._enqueue_critical_event("/api/v1/hardware/fire-alarm", fire_payload)
        assert queued_count == 2

        # Release the first flush; the fire alarm fails transiently during the follow-up pass,
        # so the access event MUST be dropped while the concurrent fire alarm MUST remain on disk!
        release_first_flush.set()
        flushed = await flush_task

        assert flushed == 1
        assert len(delivered) == 1
        assert delivered[0][0] == "/api/v1/hardware/access"
        assert client.pending_critical_events == 1

        # Once backend accepts the fire event, flushing delivers the preserved fire alarm
        fail_second_event = False
        flushed_second = await client.flush_critical_events()
        assert flushed_second == 1
        assert client.pending_critical_events == 0
        assert not spool_file.exists()

    assert [p for p, _ in delivered] == [
        "/api/v1/hardware/access",
        "/api/v1/hardware/fire-alarm",
    ]
    assert delivered[1][1]["smoke_level_ppm"] == 777.0


async def test_concurrent_flush_and_send_critical_event_never_drops_fire_event(tmp_path: Path) -> None:
    spool_file = tmp_path / "critical_events_spool_send.jsonl"
    access_flush_started = asyncio.Event()
    release_access_flush = asyncio.Event()
    delivered: list[tuple[str, dict[str, Any]]] = []
    fail_fire = True

    async def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8"))
        if request.url.path == "/api/v1/hardware/access":
            access_flush_started.set()
            await release_access_flush.wait()
            delivered.append((request.url.path, body))
            return httpx.Response(200, json={"status": "accepted"})

        if request.url.path == "/api/v1/hardware/fire-alarm" and fail_fire:
            raise httpx.ConnectError("transient outage during concurrent fire send", request=request)

        delivered.append((request.url.path, body))
        return httpx.Response(200, json={"status": "accepted"})

    settings = make_settings(
        http_max_retries=0,
        http_retry_backoff_seconds=0.05,
        event_spool_path=str(spool_file),
    )

    async with VARGuardEdgeClient(settings, transport=httpx.MockTransport(handler)) as client:
        # Seed an older access event on disk
        await client._enqueue_critical_event(
            "/api/v1/hardware/access",
            AccessEventFrame(
                panel_id="PANEL-01",
                event_type="DOOR_OPEN",
                biometric_id="BIO-1001",
                auth_method="FINGERPRINT",
            ).model_dump(mode="json"),
        )
        assert client.pending_critical_events == 1

        # Start flush_critical_events() and wait until it is mid-flight on the access event
        flush_task = asyncio.create_task(client.flush_critical_events())
        await asyncio.wait_for(access_flush_started.wait(), timeout=2.0)

        # Concurrently invoke _send_critical_event() with a brand-new fire alarm
        fire_payload = FireAlarmFrame(
            panel_id="PANEL-01",
            sensor_triggered=True,
            zone="Main Capacitor Compartment",
            smoke_level_ppm=888.0,
            source="rpi-gpio-pin-17",
        ).model_dump(mode="json")
        send_fire_task = asyncio.create_task(
            client._send_critical_event("/api/v1/hardware/fire-alarm", fire_payload)
        )
        await asyncio.sleep(0.02)

        # Release the in-flight access flush; fire send fails transiently and MUST remain spooled
        release_access_flush.set()
        flushed_count, fire_result = await asyncio.gather(flush_task, send_fire_task)

        assert flushed_count == 1
        assert fire_result is None
        assert len(delivered) == 1
        assert delivered[0][0] == "/api/v1/hardware/access"
        assert client.pending_critical_events == 1
        assert spool_file.is_file()

        # Once connectivity recovers, flush_critical_events() delivers the preserved fire alarm
        fail_fire = False
        flushed_after_recovery = await client.flush_critical_events()
        assert flushed_after_recovery == 1
        assert client.pending_critical_events == 0
        assert not spool_file.exists()

    assert [p for p, _ in delivered] == [
        "/api/v1/hardware/access",
        "/api/v1/hardware/fire-alarm",
    ]
    assert delivered[1][1]["sensor_triggered"] is True
    assert delivered[1][1]["smoke_level_ppm"] == 888.0


async def test_boot_time_active_fire_triggers_after_debounce() -> None:
    recorded: list[tuple[str, dict[str, Any]]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8"))
        recorded.append((request.url.path, body))
        return httpx.Response(200, json={"status": "accepted"})

    settings = make_settings(door_debounce_seconds=0.0, fire_debounce_seconds=0.05)
    sensors = create_mock_sensor_bundle(settings, seed=19)
    assert isinstance(sensors.fire, MockFireAlarmSensor)

    # Fire relay is ALREADY HIGH before VARGuardEdgeBridge boots (e.g. RPi reboot during fire)
    sensors.fire.set_alarm(True, smoke_level_ppm=640.0)

    async with VARGuardEdgeClient(settings, transport=httpx.MockTransport(handler)) as client:
        bridge = VARGuardEdgeBridge(settings, sensors, client)

        # First poll starts the debounce window (does not fire immediately while debounce=0.05s)
        events_first = await bridge.poll_gpio_and_biometrics()
        assert events_first == []

        await asyncio.sleep(0.06)

        # Second poll after debounce window MUST transmit the active fire alarm
        events_second = await bridge.poll_gpio_and_biometrics()
        assert len(events_second) == 1
        assert events_second[0]["type"] == "fire"

    fire_bodies = [body for path, body in recorded if path == "/api/v1/hardware/fire-alarm"]
    assert len(fire_bodies) == 1
    assert fire_bodies[0]["sensor_triggered"] is True
    assert fire_bodies[0]["smoke_level_ppm"] == 640.0


def test_serial_biometric_reader_buffers_partial_uart_lines() -> None:
    class FakeNonBlockingSerial:
        def __init__(self) -> None:
            self._wire_buf = bytearray()
            self.closed = False

        def push(self, data: bytes) -> None:
            self._wire_buf.extend(data)

        @property
        def in_waiting(self) -> int:
            return len(self._wire_buf)

        def read(self, size: int = 1) -> bytes:
            data = bytes(self._wire_buf[:size])
            del self._wire_buf[:size]
            return data

        def close(self) -> None:
            self.closed = True

    fake_serial = FakeNonBlockingSerial()
    driver = SerialBiometricReaderDriver(port="/dev/ttyAMA0", baudrate=57600, serial_port=fake_serial)

    # Partial chunks without '\n' must buffer in _rx_buffer and return None
    fake_serial.push(b"FINGER")
    assert driver.poll_scan() is None
    fake_serial.push(b"PRINT:BIO-10")
    assert driver.poll_scan() is None

    # Complete first line arrives alongside second line and start of third line
    fake_serial.push(b"01\r\nRFID:TAG-42\nPART")
    scan1 = driver.poll_scan()
    assert scan1 is not None
    assert scan1.auth_method == "FINGERPRINT"
    assert scan1.biometric_id == "BIO-1001"

    # Second buffered line is yielded even when in_waiting == 0 (no new UART bytes)
    assert fake_serial.in_waiting == 0
    scan2 = driver.poll_scan()
    assert scan2 is not None
    assert scan2.auth_method == "RFID"
    assert scan2.biometric_id == "TAG-42"

    # Still incomplete third line -> returns None until '\n' arrives
    assert driver.poll_scan() is None
    fake_serial.push(b"IAL\n")
    scan3 = driver.poll_scan()
    assert scan3 is not None
    assert scan3.auth_method == "FINGERPRINT"
    assert scan3.biometric_id == "PARTIAL"

    # Overlong noisy stream without '\n' is discarded safely and does not corrupt subsequent scans
    fake_serial.push(b"X" * (SerialBiometricReaderDriver.MAX_RX_BUFFER_BYTES + 10))
    assert driver.poll_scan() is None
    fake_serial.push(b"PIN:9988\n")
    scan4 = driver.poll_scan()
    assert scan4 is not None
    assert scan4.auth_method == "PIN"
    assert scan4.biometric_id == "9988"

    # Buffer is now empty
    assert driver.poll_scan() is None
    driver.close()
    assert fake_serial.closed is True


async def test_slow_modbus_and_thermal_reads_do_not_stall_gpio_fire_loop() -> None:
    fire_received_at: float | None = None
    telemetry_read_started = asyncio.Event()
    telemetry_read_finished_at: float | None = None
    loop = asyncio.get_running_loop()

    class SlowElectricalMeter(ElectricalMeterSensor):
        def __init__(self) -> None:
            self._inner = MockElectricalMeter(seed=3)

        def read(self) -> ElectricalReading:
            nonlocal telemetry_read_finished_at
            loop.call_soon_threadsafe(telemetry_read_started.set)
            time.sleep(0.35)
            telemetry_read_finished_at = time.monotonic()
            return self._inner.read()

    class SlowThermalSensor(ThermalSensor):
        def __init__(self) -> None:
            self._inner = MockThermalSensor(seed=3)

        def read(self, electrical: ElectricalReading | None = None) -> ThermalReading:
            time.sleep(0.15)
            return self._inner.read(electrical=electrical)

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal fire_received_at
        if request.url.path == "/api/v1/hardware/fire-alarm":
            fire_received_at = time.monotonic()
        return httpx.Response(200, json={"status": "accepted"})

    settings = make_settings(
        telemetry_interval_seconds=2.0,
        heartbeat_interval_seconds=5.0,
        gpio_poll_interval_seconds=0.05,
        fire_debounce_seconds=0.0,
    )
    fire_sensor = MockFireAlarmSensor()
    sensors = SensorBundle(
        electrical=SlowElectricalMeter(),
        thermal=SlowThermalSensor(),
        door_reed=MockDoorReedSensor(initial_open=False),
        biometric=MockBiometricReader(),
        fire=fire_sensor,
    )

    async with VARGuardEdgeClient(settings, transport=httpx.MockTransport(handler)) as client:
        bridge = VARGuardEdgeBridge(settings, sensors, client)
        run_task = asyncio.create_task(bridge.run_forever())
        try:
            # Wait until the blocking 0.35s Modbus read is actively running on a worker thread
            await asyncio.wait_for(telemetry_read_started.wait(), timeout=2.0)

            # Trigger fire while Modbus read is blocked; _gpio_loop MUST transmit before Modbus returns
            fire_triggered_at = time.monotonic()
            fire_sensor.set_alarm(True, smoke_level_ppm=810.0)

            deadline = time.monotonic() + 2.0
            while fire_received_at is None and time.monotonic() < deadline:
                await asyncio.sleep(0.01)

            assert fire_received_at is not None
            assert (fire_received_at - fire_triggered_at) < 0.25
            assert telemetry_read_finished_at is None or fire_received_at < telemetry_read_finished_at
        finally:
            bridge.stop()
            await asyncio.wait_for(run_task, timeout=2.0)
