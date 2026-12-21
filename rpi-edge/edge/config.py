"""Pydantic Settings configuration for VARGuard Raspberry Pi Edge Bridge."""

from __future__ import annotations

from pathlib import Path
from typing import Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

EDGE_ROOT = Path(__file__).resolve().parent.parent


class EdgeSettings(BaseSettings):
    """Validated runtime configuration loaded from environment variables and `.env`."""

    model_config = SettingsConfigDict(
        env_prefix="VARGUARD_",
        env_file=str(EDGE_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    backend_url: str = Field(default="http://127.0.0.1:8000", min_length=7)
    panel_id: str = Field(default="PANEL-01", min_length=1, max_length=64)
    hardware_key: str = Field(default="")
    mode: Literal["mock", "hardware"] = Field(default="mock")
    source: str = Field(default="rpi-edge", min_length=1, max_length=64)
    firmware_version: str = Field(default="1.0.0", min_length=1, max_length=32)

    # Intervals
    telemetry_interval_seconds: float = Field(default=2.0, ge=0.2, le=300.0)
    heartbeat_interval_seconds: float = Field(default=5.0, ge=1.0, le=120.0)
    gpio_poll_interval_seconds: float = Field(default=0.25, ge=0.05, le=5.0)

    # Debounce windows for digital inputs
    door_debounce_seconds: float = Field(default=1.0, ge=0.0, le=10.0)
    fire_debounce_seconds: float = Field(default=0.5, ge=0.0, le=10.0)

    # HTTP reliability
    http_timeout_seconds: float = Field(default=5.0, ge=0.5, le=60.0)
    http_max_retries: int = Field(default=3, ge=0, le=10)
    http_retry_backoff_seconds: float = Field(default=0.5, ge=0.05, le=15.0)

    # Persistent local JSONL spool for critical events (fire alarms & door access) during outages
    event_spool_path: str = Field(default=str(EDGE_ROOT / "data" / "critical_events_spool.jsonl"))
    event_spool_max_items: int = Field(default=1000, ge=10, le=50000)

    # Raspberry Pi BCM GPIO pins (valid BCM range 2..27)
    gpio_fire_pin: int = Field(default=17, ge=2, le=27)
    gpio_fire_active_high: bool = Field(default=True)
    gpio_door_reed_pin: int = Field(default=27, ge=2, le=27)
    gpio_door_open_high: bool = Field(default=True)

    # Serial / RS-485 bus config
    modbus_port: str = Field(default="/dev/ttyUSB0")
    modbus_baudrate: int = Field(default=9600, ge=1200, le=115200)
    modbus_slave_id: int = Field(default=1, ge=1, le=247)
    biometric_port: str = Field(default="/dev/ttyAMA0")
    biometric_baudrate: int = Field(default=57600, ge=1200, le=115200)

    fire_zone: str = Field(default="Main Capacitor Compartment", min_length=1, max_length=120)
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR"] = Field(default="INFO")

    @field_validator("backend_url")
    @classmethod
    def normalize_backend_url(cls, value: str) -> str:
        cleaned = value.strip().rstrip("/")
        if not (cleaned.startswith("http://") or cleaned.startswith("https://")):
            raise ValueError("backend_url must start with http:// or https://")
        return cleaned

    @field_validator("panel_id", "source", "fire_zone")
    @classmethod
    def strip_non_empty(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Configuration value cannot be empty")
        return cleaned
