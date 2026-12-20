"""Abstract sensor interfaces for VARGuard Raspberry Pi Edge Bridge.

Decouples edge bridge orchestration and HTTP transport from physical hardware
drivers (Modbus meters, 1-Wire thermal probes, GPIO reed/fire pins, UART
biometric readers) so the exact same bridge runs in `--mock` mode on any OS
and in `--hardware` mode on Raspberry Pi OS.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Literal

AuthMethod = Literal["FINGERPRINT", "FACE", "PIN", "RFID", "MANUAL_SIM"]


@dataclass(frozen=True)
class ComponentElectricalReading:
    component_code: str
    voltage_v: float
    current_a: float
    thd_voltage_pct: float
    is_energized: bool = True


@dataclass(frozen=True)
class ElectricalReading:
    panel_voltage_v: float
    panel_current_a: float
    frequency_hz: float
    power_factor: float
    thd_voltage_pct: float
    components: list[ComponentElectricalReading] = field(default_factory=list)


@dataclass(frozen=True)
class ThermalReading:
    ambient_temp_c: float
    component_temps_c: dict[str, float] = field(default_factory=dict)
    cpu_temp_c: float | None = None


@dataclass(frozen=True)
class BiometricScanEvent:
    biometric_id: str
    auth_method: AuthMethod = "FINGERPRINT"
    authorized_hint: bool | None = None
    timestamp: datetime = field(default_factory=lambda: datetime.now(timezone.utc))


@dataclass(frozen=True)
class FireSensorReading:
    sensor_triggered: bool
    zone: str = "Main Capacitor Compartment"
    smoke_level_ppm: float | None = None
    source: str = "rpi-gpio"


class ElectricalMeterSensor(ABC):
    """Reads panel-level and per-stage electrical telemetry (e.g. RS-485 Modbus meter)."""

    @abstractmethod
    def read(self) -> ElectricalReading:
        raise NotImplementedError

    def close(self) -> None:
        return None


class ThermalSensor(ABC):
    """Reads cabinet ambient temperature, per-component thermal probes, and RPi CPU temp."""

    @abstractmethod
    def read(self, electrical: ElectricalReading | None = None) -> ThermalReading:
        raise NotImplementedError

    def close(self) -> None:
        return None


class DoorReedSensor(ABC):
    """Reads magnetic reed switch indicating whether cabinet door is physically open."""

    @abstractmethod
    def is_door_open(self) -> bool:
        raise NotImplementedError

    def close(self) -> None:
        return None


class BiometricReaderSensor(ABC):
    """Polls biometric/RFID reader for a freshly scanned credential (non-blocking)."""

    @abstractmethod
    def poll_scan(self) -> BiometricScanEvent | None:
        raise NotImplementedError

    def close(self) -> None:
        return None


class FireAlarmSensor(ABC):
    """Reads physical Fire Alarm dry-contact relay / smoke detector GPIO pin."""

    @abstractmethod
    def read(self) -> FireSensorReading:
        raise NotImplementedError

    def close(self) -> None:
        return None


@dataclass
class SensorBundle:
    """Complete set of sensors attached to a VARGuard edge node."""

    electrical: ElectricalMeterSensor
    thermal: ThermalSensor
    door_reed: DoorReedSensor
    biometric: BiometricReaderSensor
    fire: FireAlarmSensor

    def close(self) -> None:
        for sensor in (self.electrical, self.thermal, self.door_reed, self.biometric, self.fire):
            try:
                sensor.close()
            except Exception:
                pass
