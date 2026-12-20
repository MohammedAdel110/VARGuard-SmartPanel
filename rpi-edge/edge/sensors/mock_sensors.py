"""Realistic simulated sensors for running VARGuard Edge Bridge in `--mock` mode.

Produces smooth sinusoidal + bounded noise electrical and thermal telemetry for
the 3-stage Capacitor Bank (CAP-01, CAP-02, CAP-03) and 7% Detuned Filter
Reactor (REACTOR-01), with zero physical GPIO or OS-specific dependencies.
"""

from __future__ import annotations

import math
import random
import time
from collections import deque

from edge.config import EdgeSettings
from edge.sensors.base import (
    BiometricReaderSensor,
    BiometricScanEvent,
    ComponentElectricalReading,
    DoorReedSensor,
    ElectricalMeterSensor,
    ElectricalReading,
    FireAlarmSensor,
    FireSensorReading,
    SensorBundle,
    ThermalReading,
    ThermalSensor,
)


class MockElectricalMeter(ElectricalMeterSensor):
    """Simulates a 400 V / 50 Hz 3-stage PFC capacitor bank with 7% detuned reactor."""

    def __init__(
        self,
        nominal_voltage_v: float = 401.8,
        nominal_frequency_hz: float = 50.0,
        nominal_thd_pct: float = 2.3,
        seed: int | None = None,
    ) -> None:
        self._nominal_voltage_v = nominal_voltage_v
        self._nominal_frequency_hz = nominal_frequency_hz
        self._nominal_thd_pct = nominal_thd_pct
        self._rng = random.Random(seed)
        self._start_ts = time.monotonic()

    def read(self) -> ElectricalReading:
        t = time.monotonic() - self._start_ts

        # Smooth grid drift + small realistic measurement noise
        voltage_v = round(
            self._nominal_voltage_v
            + 2.2 * math.sin(t * 0.18)
            + self._rng.uniform(-0.45, 0.45),
            2,
        )
        frequency_hz = round(
            self._nominal_frequency_hz
            + 0.04 * math.sin(t * 0.11)
            + self._rng.uniform(-0.015, 0.015),
            2,
        )
        thd_pct = round(
            max(0.5, self._nominal_thd_pct + 0.35 * math.sin(t * 0.09) + self._rng.uniform(-0.1, 0.1)),
            2,
        )
        power_factor = round(
            min(1.0, max(0.85, 0.975 + 0.01 * math.cos(t * 0.07) + self._rng.uniform(-0.004, 0.004))),
            3,
        )

        # Stage currents proportional to 25 kVAR / 25 kVAR / 50 kVAR bank steps
        v_scale = voltage_v / 400.0
        cap1_i = round(31.2 * v_scale + self._rng.uniform(-0.35, 0.35), 2)
        cap2_i = round(31.5 * v_scale + self._rng.uniform(-0.35, 0.35), 2)
        cap3_i = round(62.9 * v_scale + self._rng.uniform(-0.6, 0.6), 2)
        total_i = round(cap1_i + cap2_i + cap3_i, 2)

        components = [
            ComponentElectricalReading(
                component_code="CAP-01",
                voltage_v=round(voltage_v + self._rng.uniform(-0.2, 0.2), 2),
                current_a=cap1_i,
                thd_voltage_pct=thd_pct,
                is_energized=True,
            ),
            ComponentElectricalReading(
                component_code="CAP-02",
                voltage_v=round(voltage_v + self._rng.uniform(-0.2, 0.2), 2),
                current_a=cap2_i,
                thd_voltage_pct=thd_pct,
                is_energized=True,
            ),
            ComponentElectricalReading(
                component_code="CAP-03",
                voltage_v=round(voltage_v + self._rng.uniform(-0.2, 0.2), 2),
                current_a=cap3_i,
                thd_voltage_pct=thd_pct,
                is_energized=True,
            ),
            ComponentElectricalReading(
                component_code="REACTOR-01",
                voltage_v=voltage_v,
                current_a=total_i,
                thd_voltage_pct=thd_pct,
                is_energized=True,
            ),
        ]

        return ElectricalReading(
            panel_voltage_v=voltage_v,
            panel_current_a=total_i,
            frequency_hz=frequency_hz,
            power_factor=power_factor,
            thd_voltage_pct=thd_pct,
            components=components,
        )


class MockThermalSensor(ThermalSensor):
    """Simulates cabinet ambient, per-component thermal probes, and RPi CPU temp."""

    def __init__(self, base_ambient_c: float = 34.5, seed: int | None = None) -> None:
        self._base_ambient_c = base_ambient_c
        self._rng = random.Random(seed)
        self._start_ts = time.monotonic()

    def read(self, electrical: ElectricalReading | None = None) -> ThermalReading:
        t = time.monotonic() - self._start_ts
        ambient_c = round(
            self._base_ambient_c + 1.2 * math.sin(t * 0.05) + self._rng.uniform(-0.2, 0.2),
            2,
        )
        thd = electrical.thd_voltage_pct if electrical else 2.3
        excess_thd = max(0.0, thd - 5.0)

        component_temps = {
            "CAP-01": round(ambient_c + 4.8 + excess_thd * 1.1 + self._rng.uniform(-0.2, 0.2), 2),
            "CAP-02": round(ambient_c + 5.6 + excess_thd * 1.1 + self._rng.uniform(-0.2, 0.2), 2),
            "CAP-03": round(ambient_c + 7.1 + excess_thd * 1.2 + self._rng.uniform(-0.25, 0.25), 2),
            "REACTOR-01": round(ambient_c + 15.8 + excess_thd * 1.5 + self._rng.uniform(-0.3, 0.3), 2),
        }
        cpu_temp_c = round(46.2 + 1.5 * math.sin(t * 0.08) + self._rng.uniform(-0.3, 0.3), 1)

        return ThermalReading(
            ambient_temp_c=ambient_c,
            component_temps_c=component_temps,
            cpu_temp_c=cpu_temp_c,
        )


class MockDoorReedSensor(DoorReedSensor):
    """Controllable mock reed switch (closed by default)."""

    def __init__(self, initial_open: bool = False) -> None:
        self._open = initial_open

    def set_door_open(self, is_open: bool) -> None:
        self._open = bool(is_open)

    def is_door_open(self) -> bool:
        return self._open


class MockBiometricReader(BiometricReaderSensor):
    """Queue-backed mock biometric scanner for tests and interactive simulation."""

    def __init__(self) -> None:
        self._queue: deque[BiometricScanEvent] = deque()

    def push_scan(self, event: BiometricScanEvent) -> None:
        self._queue.append(event)

    def poll_scan(self) -> BiometricScanEvent | None:
        if not self._queue:
            return None
        return self._queue.popleft()


class MockFireAlarmSensor(FireAlarmSensor):
    """Controllable mock fire/smoke GPIO sensor (safe by default)."""

    def __init__(self, zone: str = "Main Capacitor Compartment", source: str = "mock-gpio-pin-17") -> None:
        self._triggered = False
        self._zone = zone
        self._smoke_ppm = 0.0
        self._source = source

    def set_alarm(self, triggered: bool, smoke_level_ppm: float | None = None) -> None:
        self._triggered = bool(triggered)
        if smoke_level_ppm is not None:
            self._smoke_ppm = float(smoke_level_ppm)
        else:
            self._smoke_ppm = 420.0 if self._triggered else 0.0

    def read(self) -> FireSensorReading:
        return FireSensorReading(
            sensor_triggered=self._triggered,
            zone=self._zone,
            smoke_level_ppm=self._smoke_ppm,
            source=self._source,
        )


def create_mock_sensor_bundle(settings: EdgeSettings, seed: int | None = None) -> SensorBundle:
    """Create a cross-platform mock sensor bundle ready for immediate execution."""
    return SensorBundle(
        electrical=MockElectricalMeter(seed=seed),
        thermal=MockThermalSensor(seed=seed),
        door_reed=MockDoorReedSensor(initial_open=False),
        biometric=MockBiometricReader(),
        fire=MockFireAlarmSensor(
            zone=settings.fire_zone,
            source=f"{settings.source}-mock-gpio-{settings.gpio_fire_pin}",
        ),
    )
