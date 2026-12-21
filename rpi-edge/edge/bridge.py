"""VARGuard Edge Bridge runtime: independent telemetry, heartbeat, and debounced GPIO loops."""

from __future__ import annotations

import asyncio
import logging
import time
from datetime import datetime, timezone
from typing import Any, Callable

from edge.client import (
    AccessEventFrame,
    ComponentTelemetryFrame,
    FireAlarmFrame,
    HeartbeatFrame,
    TelemetryFrame,
    VARGuardEdgeClient,
)
from edge.config import EdgeSettings
from edge.sensors.base import BiometricScanEvent, ElectricalReading, SensorBundle, ThermalReading

logger = logging.getLogger("varguard.edge.bridge")


class EdgeDebouncer:
    """Monotonic edge-transition debouncer for digital GPIO pins (reed switch & fire relay).

    A state change is committed only after the candidate state remains stable
    for at least `debounce_seconds`. Setting `debounce_seconds <= 0` commits
    transitions immediately.
    """

    def __init__(
        self,
        initial_state: bool,
        debounce_seconds: float,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._stable_state = bool(initial_state)
        self._debounce_seconds = max(0.0, float(debounce_seconds))
        self._clock = clock
        self._pending_state: bool | None = None
        self._pending_since: float | None = None

    @property
    def state(self) -> bool:
        return self._stable_state

    def update(self, raw_state: bool) -> bool | None:
        """Feed a new pin reading. Returns the new stable state ONLY when a transition commits."""
        val = bool(raw_state)
        now = self._clock()

        if val == self._stable_state:
            # Returned to stable state before debounce completed -> cancel transient glitch
            self._pending_state = None
            self._pending_since = None
            return None

        if self._debounce_seconds <= 0.0:
            self._stable_state = val
            self._pending_state = None
            self._pending_since = None
            return self._stable_state

        if self._pending_state != val:
            self._pending_state = val
            self._pending_since = now
            return None

        assert self._pending_since is not None
        if (now - self._pending_since) >= self._debounce_seconds:
            self._stable_state = val
            self._pending_state = None
            self._pending_since = None
            return self._stable_state

        return None


class VARGuardEdgeBridge:
    """Orchestrates independent telemetry, heartbeat, and debounced GPIO/biometric tasks."""

    def __init__(
        self,
        settings: EdgeSettings,
        sensors: SensorBundle,
        client: VARGuardEdgeClient,
    ) -> None:
        self._settings = settings
        self._sensors = sensors
        self._client = client
        self._started_monotonic = time.monotonic()
        self._stop_event = asyncio.Event()

        # Initialize door debouncer from initial pin state so boot never emits false door events.
        self._door_debouncer = EdgeDebouncer(
            initial_state=self._sensors.door_reed.is_door_open(),
            debounce_seconds=settings.door_debounce_seconds,
        )
        # Always initialize fire debouncer to False so if the Raspberry Pi reboots while the
        # fire relay is ALREADY HIGH, it immediately triggers and transmits the fire alarm
        # after the debounce window.
        self._fire_debouncer = EdgeDebouncer(
            initial_state=False,
            debounce_seconds=settings.fire_debounce_seconds,
        )
        self._last_biometric_scan: BiometricScanEvent | None = None
        self._last_biometric_at: float = 0.0

    def _assemble_telemetry_frame(
        self,
        electrical: ElectricalReading,
        thermal: ThermalReading,
    ) -> TelemetryFrame:
        comp_frames = [
            ComponentTelemetryFrame(
                component_code=item.component_code,
                voltage_v=item.voltage_v,
                current_a=item.current_a,
                temperature_c=thermal.component_temps_c.get(
                    item.component_code, thermal.ambient_temp_c + 5.0
                ),
                thd_voltage_pct=item.thd_voltage_pct,
                is_energized=item.is_energized,
            )
            for item in electrical.components
        ]

        return TelemetryFrame(
            panel_id=self._settings.panel_id,
            source=self._settings.source,
            timestamp=datetime.now(timezone.utc),
            sample_interval_seconds=self._settings.telemetry_interval_seconds,
            panel_voltage_v=electrical.panel_voltage_v,
            panel_current_a=electrical.panel_current_a,
            frequency_hz=electrical.frequency_hz,
            power_factor=electrical.power_factor,
            ambient_temp_c=thermal.ambient_temp_c,
            thd_voltage_pct=electrical.thd_voltage_pct,
            components=comp_frames,
        )

    def _assemble_heartbeat_frame(self, thermal: ThermalReading) -> HeartbeatFrame:
        uptime_seconds = max(0, int(time.monotonic() - self._started_monotonic))
        return HeartbeatFrame(
            panel_id=self._settings.panel_id,
            source=self._settings.source,
            firmware_version=self._settings.firmware_version,
            uptime_seconds=uptime_seconds,
            cpu_temp_c=thermal.cpu_temp_c,
            timestamp=datetime.now(timezone.utc),
        )

    def build_telemetry_frame(self) -> TelemetryFrame:
        electrical = self._sensors.electrical.read()
        thermal = self._sensors.thermal.read(electrical=electrical)
        return self._assemble_telemetry_frame(electrical, thermal)

    def build_heartbeat_frame(self) -> HeartbeatFrame:
        thermal = self._sensors.thermal.read()
        return self._assemble_heartbeat_frame(thermal)

    async def _build_telemetry_frame_async(self) -> TelemetryFrame:
        electrical = await asyncio.to_thread(self._sensors.electrical.read)
        thermal = await asyncio.to_thread(self._sensors.thermal.read, electrical)
        return self._assemble_telemetry_frame(electrical, thermal)

    async def _build_heartbeat_frame_async(self) -> HeartbeatFrame:
        thermal = await asyncio.to_thread(self._sensors.thermal.read)
        return self._assemble_heartbeat_frame(thermal)

    async def poll_gpio_and_biometrics(self) -> list[dict[str, Any]]:
        """Poll biometric reader, door reed switch, and fire pin with edge debouncing."""
        dispatched: list[dict[str, Any]] = []

        # 1. Biometric reader scan
        scan = self._sensors.biometric.poll_scan()
        if scan is not None:
            if scan.authorized_hint is False:
                frame = AccessEventFrame(
                    panel_id=self._settings.panel_id,
                    event_type="UNAUTHORIZED_ATTEMPT",
                    biometric_id=scan.biometric_id,
                    auth_method=scan.auth_method,
                    timestamp=scan.timestamp,
                )
                res = await self._client.send_access_event(frame)
                if res is not None:
                    dispatched.append({"type": "access", "response": res})
            else:
                self._last_biometric_scan = scan
                self._last_biometric_at = time.monotonic()

        # 2. Door reed switch transition (debounced)
        door_transition = self._door_debouncer.update(self._sensors.door_reed.is_door_open())
        if door_transition is not None:
            if door_transition:
                # Associate recent biometric scan (within 15s window) if present, then consume it
                recent_scan = (
                    self._last_biometric_scan
                    if self._last_biometric_scan is not None
                    and (time.monotonic() - self._last_biometric_at) <= 15.0
                    else None
                )
                self._last_biometric_scan = None
                self._last_biometric_at = 0.0
                frame = AccessEventFrame(
                    panel_id=self._settings.panel_id,
                    event_type="DOOR_OPEN",
                    biometric_id=recent_scan.biometric_id if recent_scan else None,
                    auth_method=recent_scan.auth_method if recent_scan else "FINGERPRINT",
                    timestamp=datetime.now(timezone.utc),
                )
            else:
                frame = AccessEventFrame(
                    panel_id=self._settings.panel_id,
                    event_type="DOOR_CLOSED",
                    timestamp=datetime.now(timezone.utc),
                )
            res = await self._client.send_access_event(frame)
            if res is not None:
                dispatched.append({"type": "access", "response": res})

        # 3. Fire alarm GPIO transition (debounced)
        fire_reading = self._sensors.fire.read()
        fire_transition = self._fire_debouncer.update(fire_reading.sensor_triggered)
        if fire_transition is not None:
            fire_frame = FireAlarmFrame(
                panel_id=self._settings.panel_id,
                sensor_triggered=fire_transition,
                zone=fire_reading.zone,
                smoke_level_ppm=fire_reading.smoke_level_ppm,
                source=fire_reading.source,
                timestamp=datetime.now(timezone.utc),
            )
            res = await self._client.send_fire_alarm(fire_frame)
            if res is not None:
                dispatched.append({"type": "fire", "response": res})

        return dispatched

    async def run_once(self) -> dict[str, Any]:
        """Execute one heartbeat, one telemetry frame, and one GPIO/biometric poll."""
        hb_frame = await self._build_heartbeat_frame_async()
        hb_res = await self._client.send_heartbeat(hb_frame)

        tel_frame = await self._build_telemetry_frame_async()
        tel_res = await self._client.send_telemetry(tel_frame)

        events = await self.poll_gpio_and_biometrics()
        return {
            "heartbeat": hb_res,
            "telemetry": tel_res,
            "events": events,
        }

    async def _telemetry_loop(self) -> None:
        while not self._stop_event.is_set():
            try:
                frame = await self._build_telemetry_frame_async()
                res = await self._client.send_telemetry(frame)
                if res is not None:
                    logger.info(
                        "Telemetry sent | V=%.1fV I=%.1fA THD=%.1f%% | components=%d",
                        frame.panel_voltage_v,
                        frame.panel_current_a,
                        frame.thd_voltage_pct or 0.0,
                        len(frame.components),
                    )
            except Exception as exc:
                logger.exception("Error in telemetry loop: %s", exc)

            try:
                await asyncio.wait_for(
                    self._stop_event.wait(),
                    timeout=self._settings.telemetry_interval_seconds,
                )
            except asyncio.TimeoutError:
                pass

    async def _heartbeat_loop(self) -> None:
        while not self._stop_event.is_set():
            try:
                frame = await self._build_heartbeat_frame_async()
                res = await self._client.send_heartbeat(frame)
                if res is not None:
                    logger.debug(
                        "Heartbeat OK | uptime=%ss cpu=%s°C",
                        frame.uptime_seconds,
                        frame.cpu_temp_c,
                    )
            except Exception as exc:
                logger.exception("Error in heartbeat loop: %s", exc)

            try:
                await asyncio.wait_for(
                    self._stop_event.wait(),
                    timeout=self._settings.heartbeat_interval_seconds,
                )
            except asyncio.TimeoutError:
                pass

    async def _gpio_loop(self) -> None:
        while not self._stop_event.is_set():
            try:
                await self.poll_gpio_and_biometrics()
            except Exception as exc:
                logger.exception("Error in GPIO/biometric loop: %s", exc)

            try:
                await asyncio.wait_for(
                    self._stop_event.wait(),
                    timeout=self._settings.gpio_poll_interval_seconds,
                )
            except asyncio.TimeoutError:
                pass

    def stop(self) -> None:
        """Signal all background edge loops to terminate gracefully."""
        self._stop_event.set()

    async def run_forever(self) -> None:
        """Run independent telemetry, heartbeat, and GPIO tasks until stopped."""
        logger.info(
            "Starting VARGuard Edge Bridge | mode=%s panel=%s backend=%s telemetry=%.1fs heartbeat=%.1fs",
            self._settings.mode,
            self._settings.panel_id,
            self._settings.backend_url,
            self._settings.telemetry_interval_seconds,
            self._settings.heartbeat_interval_seconds,
        )
        tasks = [
            asyncio.create_task(self._heartbeat_loop(), name="varguard-heartbeat"),
            asyncio.create_task(self._telemetry_loop(), name="varguard-telemetry"),
            asyncio.create_task(self._gpio_loop(), name="varguard-gpio"),
        ]
        try:
            await self._stop_event.wait()
        finally:
            for task in tasks:
                task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
            logger.info("VARGuard Edge Bridge stopped cleanly.")
