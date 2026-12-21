"""Production Raspberry Pi GPIO, Modbus RTU, and Serial hardware driver scaffold.

Designed for Raspberry Pi 4 / 5 running Raspberry Pi OS (Bookworm+).
Hardware libraries (`gpiozero`, `pymodbus`, `pyserial`) are imported lazily ONLY
when `VARGUARD_MODE=hardware` is activated, so Windows/Linux development hosts
can import this module and run `--mock` mode or pytest without errors.
"""

from __future__ import annotations

import logging
import platform
from pathlib import Path
from typing import Any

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

logger = logging.getLogger("varguard.edge.rpi_gpio")


class HardwareDriverUnavailableError(RuntimeError):
    """Raised when `--hardware` mode is started on a host missing RPi GPIO/serial drivers."""


def _import_gpiozero():
    try:
        from gpiozero import DigitalInputDevice  # type: ignore[import-not-found]
    except ImportError as exc:
        raise HardwareDriverUnavailableError(
            "Raspberry Pi GPIO driver 'gpiozero' is not installed on this host. "
            "Install `gpiozero` + `lgpio` on Raspberry Pi OS, or run with `--mock`."
        ) from exc
    return DigitalInputDevice


def read_rpi_cpu_temp_c() -> float | None:
    """Read Raspberry Pi SoC temperature from Linux thermal sysfs if present."""
    thermal_file = Path("/sys/class/thermal/thermal_zone0/temp")
    try:
        if thermal_file.exists():
            raw = thermal_file.read_text(encoding="utf-8").strip()
            return round(float(raw) / 1000.0, 1)
    except Exception:
        pass
    return None


class RpiFireAlarmGpioSensor(FireAlarmSensor):
    """Reads Fire Alarm dry-contact relay / smoke detector output on a BCM GPIO pin."""

    def __init__(self, pin: int, active_high: bool, zone: str, bounce_time: float = 0.2) -> None:
        DigitalInputDevice = _import_gpiozero()
        # pull_up=False when active_high (expects external 3.3V signal when triggered)
        self._device = DigitalInputDevice(
            pin=pin,
            pull_up=not active_high,
            bounce_time=bounce_time,
        )
        self._pin = pin
        self._zone = zone

    def read(self) -> FireSensorReading:
        triggered = bool(self._device.is_active)
        return FireSensorReading(
            sensor_triggered=triggered,
            zone=self._zone,
            smoke_level_ppm=None,  # Dry-contact digital relay; analog smoke ppm optional
            source=f"rpi-gpio-pin-{self._pin}",
        )

    def close(self) -> None:
        self._device.close()


class RpiDoorReedGpioSensor(DoorReedSensor):
    """Reads cabinet magnetic reed switch on a BCM GPIO pin with hardware bounce filter."""

    def __init__(self, pin: int, open_high: bool = True, bounce_time: float = 0.15) -> None:
        DigitalInputDevice = _import_gpiozero()
        self._device = DigitalInputDevice(
            pin=pin,
            pull_up=not open_high,
            bounce_time=bounce_time,
        )

    def is_door_open(self) -> bool:
        return bool(self._device.is_active)

    def close(self) -> None:
        self._device.close()


class ModbusElectricalMeterDriver(ElectricalMeterSensor):
    """RS-485 Modbus RTU scaffold for 3-phase power quality analyzers (e.g. Schneider PM / SDM630).

    Replace register addresses in `read()` with your panel meter's Modbus register map.
    """

    def __init__(self, port: str, baudrate: int = 9600, slave_id: int = 1) -> None:
        try:
            from pymodbus.client import ModbusSerialClient  # type: ignore[import-not-found]
        except ImportError as exc:
            raise HardwareDriverUnavailableError(
                "Modbus driver 'pymodbus' is not installed. Install `pymodbus` & `pyserial` "
                "on Raspberry Pi OS, or run in `--mock` mode."
            ) from exc

        self._slave_id = slave_id
        self._client = ModbusSerialClient(port=port, baudrate=baudrate, timeout=1.5)
        if not self._client.connect():
            raise HardwareDriverUnavailableError(
                f"Unable to open RS-485 Modbus serial port '{port}' at {baudrate} baud."
            )

    def read(self) -> ElectricalReading:
        # Holding register scaffold (adjust addresses & scaling to match your exact meter datasheet):
        # 0x0000: Line Voltage (V * 10), 0x0002: Total Current (A * 10),
        # 0x0004: Frequency (Hz * 100), 0x0006: Power Factor (* 1000), 0x0008: THD-V (% * 10)
        res = self._client.read_input_registers(address=0, count=10, slave=self._slave_id)
        if res.isError():
            raise RuntimeError(f"Modbus read error from slave {self._slave_id}: {res}")

        regs = res.registers
        voltage_v = round(regs[0] / 10.0, 2)
        total_current_a = round(regs[2] / 10.0, 2)
        frequency_hz = round(regs[4] / 100.0, 2) or 50.0
        power_factor = min(1.0, max(0.0, round(regs[6] / 1000.0, 3)))
        thd_pct = min(100.0, max(0.0, round(regs[8] / 10.0, 2)))

        # Default proportional split across bank stages when using a single incomer meter;
        # wire per-stage CT registers here if individual stage CTs are installed.
        cap1_i = round(total_current_a * 0.25, 2)
        cap2_i = round(total_current_a * 0.25, 2)
        cap3_i = round(total_current_a * 0.50, 2)

        return ElectricalReading(
            panel_voltage_v=voltage_v,
            panel_current_a=total_current_a,
            frequency_hz=frequency_hz,
            power_factor=power_factor,
            thd_voltage_pct=thd_pct,
            components=[
                ComponentElectricalReading("CAP-01", voltage_v, cap1_i, thd_pct, cap1_i > 0.5),
                ComponentElectricalReading("CAP-02", voltage_v, cap2_i, thd_pct, cap2_i > 0.5),
                ComponentElectricalReading("CAP-03", voltage_v, cap3_i, thd_pct, cap3_i > 0.5),
                ComponentElectricalReading("REACTOR-01", voltage_v, total_current_a, thd_pct, total_current_a > 0.5),
            ],
        )

    def close(self) -> None:
        self._client.close()


class OneWireThermalDriver(ThermalSensor):
    """Reads 1-Wire DS18B20 probes (`/sys/bus/w1/devices/28-*`) + Raspberry Pi CPU temp."""

    W1_DEVICES_DIR = Path("/sys/bus/w1/devices")

    def _read_ds18b20_probes(self) -> list[float]:
        temps: list[float] = []
        if not self.W1_DEVICES_DIR.exists():
            return temps
        for probe_dir in sorted(self.W1_DEVICES_DIR.glob("28-*")):
            w1_file = probe_dir / "w1_slave"
            try:
                content = w1_file.read_text(encoding="utf-8")
                if "YES" in content and "t=" in content:
                    raw_milli = content.split("t=")[-1].strip()
                    temps.append(round(float(raw_milli) / 1000.0, 2))
            except Exception as exc:
                logger.warning("Failed reading 1-Wire probe %s: %s", probe_dir.name, exc)
        return temps

    def read(self, electrical: ElectricalReading | None = None) -> ThermalReading:
        probes = self._read_ds18b20_probes()
        ambient_c = probes[0] if probes else 35.0
        comp_temps = {
            "CAP-01": probes[1] if len(probes) > 1 else round(ambient_c + 4.5, 2),
            "CAP-02": probes[2] if len(probes) > 2 else round(ambient_c + 5.0, 2),
            "CAP-03": probes[3] if len(probes) > 3 else round(ambient_c + 6.0, 2),
            "REACTOR-01": probes[4] if len(probes) > 4 else round(ambient_c + 14.0, 2),
        }
        return ThermalReading(
            ambient_temp_c=ambient_c,
            component_temps_c=comp_temps,
            cpu_temp_c=read_rpi_cpu_temp_c(),
        )


class SerialBiometricReaderDriver(BiometricReaderSensor):
    """Non-blocking UART serial hook for fingerprint/RFID access controller modules."""

    MAX_RX_BUFFER_BYTES = 4096

    def __init__(self, port: str, baudrate: int = 57600, serial_port: Any | None = None) -> None:
        if serial_port is not None:
            self._serial = serial_port
        else:
            try:
                import serial  # type: ignore[import-not-found]
            except ImportError as exc:
                raise HardwareDriverUnavailableError(
                    "Serial driver 'pyserial' is not installed. Install `pyserial` on Raspberry Pi OS, "
                    "or run in `--mock` mode."
                ) from exc

            self._serial = serial.Serial(port=port, baudrate=baudrate, timeout=0)
        self._rx_buffer = bytearray()

    def poll_scan(self) -> BiometricScanEvent | None:
        waiting = getattr(self._serial, "in_waiting", None)
        if isinstance(waiting, int):
            chunk = self._serial.read(waiting) if waiting > 0 else b""
        else:
            chunk = self._serial.read(256)

        if chunk:
            self._rx_buffer.extend(chunk)

        while True:
            newline_idx = self._rx_buffer.find(b"\n")
            if newline_idx == -1:
                if len(self._rx_buffer) > self.MAX_RX_BUFFER_BYTES:
                    logger.warning(
                        "UART biometric rx buffer exceeded %d bytes without newline; discarding partial frame.",
                        self.MAX_RX_BUFFER_BYTES,
                    )
                    self._rx_buffer.clear()
                return None

            raw_line = bytes(self._rx_buffer[:newline_idx])
            del self._rx_buffer[: newline_idx + 1]

            line = raw_line.decode("utf-8", errors="ignore").strip()
            if not line:
                continue

            # Expected line protocol from MCU/reader: "FINGERPRINT:BIO-1001" or "BIO-1001"
            if ":" in line:
                method_raw, bio_id = line.split(":", 1)
                bio_id_clean = bio_id.strip()
                if not bio_id_clean:
                    continue
                method_upper = method_raw.strip().upper()
                method = (
                    method_upper
                    if method_upper in ("FINGERPRINT", "FACE", "PIN", "RFID")
                    else "FINGERPRINT"
                )
                return BiometricScanEvent(biometric_id=bio_id_clean, auth_method=method)  # type: ignore[arg-type]
            return BiometricScanEvent(biometric_id=line, auth_method="FINGERPRINT")

    def close(self) -> None:
        self._serial.close()


def create_hardware_sensor_bundle(settings: EdgeSettings) -> SensorBundle:
    """Instantiate physical Raspberry Pi GPIO/Modbus/Serial sensor drivers.

    Raises `HardwareDriverUnavailableError` with clear guidance when run on a
    non-Linux/non-Pi host or when optional hardware libraries are missing.
    """
    if platform.system().lower() != "linux":
        raise HardwareDriverUnavailableError(
            f"Physical Raspberry Pi hardware mode requires Linux/Raspberry Pi OS (detected {platform.system()}). "
            "Run with `--mock` on Windows/macOS development machines."
        )

    fire_sensor = RpiFireAlarmGpioSensor(
        pin=settings.gpio_fire_pin,
        active_high=settings.gpio_fire_active_high,
        zone=settings.fire_zone,
    )
    door_sensor = RpiDoorReedGpioSensor(
        pin=settings.gpio_door_reed_pin,
        open_high=settings.gpio_door_open_high,
    )
    electrical_sensor = ModbusElectricalMeterDriver(
        port=settings.modbus_port,
        baudrate=settings.modbus_baudrate,
        slave_id=settings.modbus_slave_id,
    )
    thermal_sensor = OneWireThermalDriver()
    biometric_sensor = SerialBiometricReaderDriver(
        port=settings.biometric_port,
        baudrate=settings.biometric_baudrate,
    )

    return SensorBundle(
        electrical=electrical_sensor,
        thermal=thermal_sensor,
        door_reed=door_sensor,
        biometric=biometric_sensor,
        fire=fire_sensor,
    )
