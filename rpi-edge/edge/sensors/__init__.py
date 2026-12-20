"""Hardware & mock sensor driver abstractions for VARGuard Edge Bridge."""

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

__all__ = [
    "BiometricReaderSensor",
    "BiometricScanEvent",
    "ComponentElectricalReading",
    "DoorReedSensor",
    "ElectricalMeterSensor",
    "ElectricalReading",
    "FireAlarmSensor",
    "FireSensorReading",
    "SensorBundle",
    "ThermalReading",
    "ThermalSensor",
]
