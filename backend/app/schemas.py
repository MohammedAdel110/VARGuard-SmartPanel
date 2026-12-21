"""Strict Pydantic v2 schemas for VARGuard Smart Panel API & Hardware Contract."""

from __future__ import annotations

import ipaddress
import math
from datetime import datetime
from typing import Any, Literal
from urllib.parse import urlparse

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


# Physical bounds for Low-Voltage Power Factor Correction Panels
MAX_VOLTAGE_V = 1500.0
MAX_CURRENT_A = 2000.0
MIN_TEMP_C = -40.0
MAX_TEMP_C = 200.0
MIN_FREQ_HZ = 40.0
MAX_FREQ_HZ = 70.0


def _ensure_finite(v: float | None, field_name: str = "value") -> float | None:
    if v is None:
        return None
    if not math.isfinite(v):
        raise ValueError(f"{field_name} must be a finite number (NaN/Infinity rejected)")
    return v


def _strip_optional_non_empty(v: str | None, field_name: str) -> str | None:
    if v is None:
        return None
    s = v.strip()
    if not s:
        raise ValueError(f"{field_name} cannot be blank or whitespace-only")
    return s


def _strip_min_non_empty(v: str, min_length: int = 2) -> str:
    s = v.strip()
    if len(s) < min_length:
        raise ValueError(f"Field cannot be blank and must be at least {min_length} non-whitespace characters")
    return s


# ---------------------------------------------------------------------------
# Hardware Contract Schemas
# ---------------------------------------------------------------------------


class HeartbeatPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    panel_id: str = Field(default="PANEL-01", min_length=1, max_length=64)
    source: str = Field(default="rpi-edge", min_length=1, max_length=64)
    firmware_version: str | None = Field(default="1.0.0", max_length=32)
    uptime_seconds: int | None = Field(default=None, ge=0, le=315_360_000)
    cpu_temp_c: float | None = Field(default=None, ge=-20.0, le=125.0)
    timestamp: datetime | None = None

    @field_validator("cpu_temp_c")
    @classmethod
    def check_cpu_temp(cls, v: float | None) -> float | None:
        return _ensure_finite(v, "cpu_temp_c")


class ComponentTelemetryItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    component_code: str = Field(..., min_length=1, max_length=32)
    voltage_v: float = Field(..., ge=0.0, le=MAX_VOLTAGE_V)
    current_a: float = Field(..., ge=0.0, le=MAX_CURRENT_A)
    temperature_c: float = Field(default=38.0, ge=MIN_TEMP_C, le=MAX_TEMP_C)
    thd_voltage_pct: float = Field(default=2.0, ge=0.0, le=100.0)
    is_energized: bool = True

    @field_validator("voltage_v", "current_a", "temperature_c", "thd_voltage_pct")
    @classmethod
    def check_finite_floats(cls, v: float) -> float:
        res = _ensure_finite(v)
        assert res is not None
        return res


class TelemetryPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    panel_id: str = Field(default="PANEL-01", min_length=1, max_length=64)
    source: str = Field(default="rpi-edge", min_length=1, max_length=64)
    timestamp: datetime | None = None
    sample_interval_seconds: float = Field(default=1.0, gt=0.0, le=3600.0)
    panel_voltage_v: float = Field(..., ge=0.0, le=MAX_VOLTAGE_V)
    panel_current_a: float = Field(..., ge=0.0, le=MAX_CURRENT_A)
    frequency_hz: float | None = Field(default=50.0, ge=MIN_FREQ_HZ, le=MAX_FREQ_HZ)
    power_factor: float | None = Field(default=0.98, ge=0.0, le=1.0)
    ambient_temp_c: float | None = Field(default=35.0, ge=MIN_TEMP_C, le=MAX_TEMP_C)
    thd_voltage_pct: float | None = Field(default=2.0, ge=0.0, le=100.0)
    components: list[ComponentTelemetryItem] = Field(default_factory=list)

    @field_validator(
        "sample_interval_seconds",
        "panel_voltage_v",
        "panel_current_a",
        "frequency_hz",
        "power_factor",
        "ambient_temp_c",
        "thd_voltage_pct",
    )
    @classmethod
    def check_finite(cls, v: float | None) -> float | None:
        return _ensure_finite(v)


class AccessEventPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    panel_id: str = Field(default="PANEL-01", min_length=1, max_length=64)
    event_type: Literal["DOOR_OPEN", "DOOR_CLOSED", "UNAUTHORIZED_ATTEMPT"]
    biometric_id: str | None = Field(default=None, max_length=64)
    auth_method: Literal["FINGERPRINT", "FACE", "PIN", "RFID", "MANUAL_SIM"] | None = Field(
        default="FINGERPRINT"
    )
    timestamp: datetime | None = None


class FireAlarmPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    panel_id: str = Field(default="PANEL-01", min_length=1, max_length=64)
    sensor_triggered: bool
    zone: str = Field(default="Main Capacitor Compartment", min_length=1, max_length=120)
    smoke_level_ppm: float | None = Field(default=None, ge=0.0, le=50000.0)
    source: str = Field(default="rpi-gpio", min_length=1, max_length=64)
    timestamp: datetime | None = None

    @field_validator("smoke_level_ppm")
    @classmethod
    def check_smoke(cls, v: float | None) -> float | None:
        return _ensure_finite(v, "smoke_level_ppm")


# ---------------------------------------------------------------------------
# Fire Safety Actions
# ---------------------------------------------------------------------------


class FireAcknowledgeRequest(BaseModel):
    engineer_id: int | None = Field(default=None, ge=1)
    notes: str | None = Field(default=None, max_length=500)


class FireResetRequest(BaseModel):
    engineer_id: int | None = Field(default=None, ge=1)
    notes: str = Field(default="Area inspected and verified safe.", min_length=2, max_length=500)
    confirm_safe: bool = Field(default=True)

    @field_validator("notes")
    @classmethod
    def strip_non_empty_notes(cls, v: str) -> str:
        return _strip_min_non_empty(v, 2)


# ---------------------------------------------------------------------------
# Authentication, Profile Self-Service & Engineers (RBAC)
# ---------------------------------------------------------------------------

RoleLiteral = Literal["SUPER_ADMIN", "ADMIN", "ENGINEER"]


class LoginRequest(BaseModel):
    identifier: str = Field(..., min_length=2, max_length=160)
    password: str = Field(..., min_length=1, max_length=128)

    @field_validator("identifier")
    @classmethod
    def strip_identifier(cls, v: str) -> str:
        s = v.strip()
        if len(s) < 2:
            raise ValueError("Identifier cannot be blank")
        return s


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(..., min_length=1, max_length=128)
    new_password: str = Field(..., min_length=6, max_length=128)

    @field_validator("new_password")
    @classmethod
    def validate_new_password(cls, v: str) -> str:
        if len(v.strip()) < 6:
            raise ValueError("New password must be at least 6 non-whitespace characters")
        return v


class ProfileSelfUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    phone: str | None = Field(default=None, max_length=40)

    @field_validator("phone")
    @classmethod
    def normalize_phone(cls, v: str | None) -> str | None:
        if v is None:
            return None
        s = v.strip()
        return s or None


class EngineerCreate(BaseModel):
    biometric_id: str = Field(..., min_length=2, max_length=64)
    full_name: str = Field(..., min_length=2, max_length=160)
    role: RoleLiteral = "ENGINEER"
    team: str = Field(default="Team A", min_length=2, max_length=120)
    department: str = Field(default="Electrical Maintenance", min_length=2, max_length=120)
    email: str | None = Field(default=None, max_length=160)
    phone: str | None = Field(default=None, max_length=40)
    password: str = Field(default="Engineer@2026!", min_length=6, max_length=128)
    is_active: bool = True

    @field_validator("biometric_id", "full_name", "team", "department")
    @classmethod
    def strip_non_empty(cls, v: str) -> str:
        s = v.strip()
        if len(s) < 2:
            raise ValueError("Field cannot be blank and must be at least 2 characters")
        return s

    @field_validator("password")
    @classmethod
    def validate_password(cls, v: str) -> str:
        if len(v.strip()) < 6:
            raise ValueError("Password must be at least 6 non-whitespace characters")
        return v

    @field_validator("email", "phone")
    @classmethod
    def clean_optional_contact(cls, v: str | None) -> str | None:
        if v is None:
            return None
        s = v.strip()
        return s or None


class EngineerUpdate(BaseModel):
    biometric_id: str | None = Field(default=None, min_length=2, max_length=64)
    full_name: str | None = Field(default=None, min_length=2, max_length=160)
    role: RoleLiteral | None = None
    team: str | None = Field(default=None, min_length=2, max_length=120)
    department: str | None = Field(default=None, min_length=2, max_length=120)
    email: str | None = Field(default=None, max_length=160)
    phone: str | None = Field(default=None, max_length=40)
    password: str | None = Field(default=None, min_length=6, max_length=128)
    is_active: bool | None = None

    @field_validator("biometric_id", "full_name", "team", "department")
    @classmethod
    def strip_non_blank(cls, v: str | None) -> str | None:
        if v is None:
            return None
        s = v.strip()
        if len(s) < 2:
            raise ValueError("Field cannot be blank and must be at least 2 non-whitespace characters")
        return s

    @field_validator("password")
    @classmethod
    def validate_optional_password(cls, v: str | None) -> str | None:
        if v is None:
            return None
        if len(v.strip()) < 6:
            raise ValueError("Password must be at least 6 non-whitespace characters")
        return v

    @field_validator("email", "phone")
    @classmethod
    def clean_optional_contact(cls, v: str | None) -> str | None:
        if v is None:
            return None
        s = v.strip()
        return s or None

    @model_validator(mode="after")
    def reject_explicit_null_non_nullable(self) -> EngineerUpdate:
        non_nullable = ("biometric_id", "full_name", "role", "team", "department", "is_active")
        for field_name in non_nullable:
            if field_name in self.model_fields_set and getattr(self, field_name) is None:
                raise ValueError(f"Field '{field_name}' cannot be null")
        return self


class EngineerOut(BaseModel):
    """Public engineer representation — NEVER exposes password_hash."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    biometric_id: str
    full_name: str
    role: str
    team: str
    department: str
    email: str | None
    phone: str | None
    photo_url: str | None
    is_admin: bool
    is_active: bool
    created_at: datetime
    updated_at: datetime


class TokenResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    user: EngineerOut


class ChangePasswordResponse(BaseModel):
    status: Literal["ok"] = "ok"
    message: str
    access_token: str
    token_type: Literal["bearer"] = "bearer"


# ---------------------------------------------------------------------------
# Components & Datasheet Configuration
# ---------------------------------------------------------------------------


class ComponentBase(BaseModel):
    name: str = Field(..., min_length=2, max_length=160)
    component_type: Literal["CAPACITOR", "DETUNED_REACTOR"]
    manufacturer: str = Field(default="EPCOS / TDK", min_length=1, max_length=120)
    model_number: str = Field(default="B25673A4252A", min_length=1, max_length=120)
    stage_number: int = Field(default=1, ge=1, le=24)

    rated_voltage_v: float = Field(..., gt=0.0, le=MAX_VOLTAGE_V)
    rated_current_a: float = Field(..., gt=0.0, le=MAX_CURRENT_A)
    rated_capacitance_uf: float | None = Field(default=None, gt=0.0, le=100000.0)
    rated_kvar: float | None = Field(default=None, gt=0.0, le=5000.0)
    rated_inductance_mh: float | None = Field(default=None, gt=0.0, le=1000.0)
    detuning_factor_pct: float | None = Field(default=None, gt=0.0, le=25.0)
    expected_life_hours: float = Field(default=130000.0, gt=0.0, le=2_000_000.0)
    rated_temp_c: float = Field(default=45.0, ge=-20.0, le=150.0)
    max_overvoltage_ratio: float = Field(default=1.10, gt=1.0, le=2.0)
    max_overcurrent_ratio: float = Field(default=1.30, gt=1.0, le=3.0)
    voltage_stress_exponent: float = Field(default=7.0, gt=0.5, le=20.0)
    current_stress_exponent: float = Field(default=2.0, gt=0.5, le=10.0)
    thermal_doubling_c: float = Field(default=10.0, ge=2.0, le=30.0)
    harmonic_thd_limit_pct: float = Field(default=5.0, ge=0.0, le=50.0)

    @field_validator("name", "manufacturer", "model_number")
    @classmethod
    def check_strings(cls, v: str) -> str:
        s = v.strip()
        if not s:
            raise ValueError("Field cannot be blank")
        return s

    @field_validator(
        "rated_voltage_v",
        "rated_current_a",
        "rated_capacitance_uf",
        "rated_kvar",
        "rated_inductance_mh",
        "detuning_factor_pct",
        "expected_life_hours",
        "rated_temp_c",
        "max_overvoltage_ratio",
        "max_overcurrent_ratio",
        "voltage_stress_exponent",
        "current_stress_exponent",
        "thermal_doubling_c",
        "harmonic_thd_limit_pct",
    )
    @classmethod
    def check_finite(cls, v: float | None) -> float | None:
        return _ensure_finite(v)

    @model_validator(mode="after")
    def validate_type_specific_datasheet(self) -> ComponentBase:
        if self.component_type == "CAPACITOR" and self.rated_capacitance_uf is None:
            raise ValueError("rated_capacitance_uf is required for CAPACITOR components")
        if self.component_type == "DETUNED_REACTOR" and self.detuning_factor_pct is None:
            raise ValueError("detuning_factor_pct (e.g., 7.0 or 14.0) is required for DETUNED_REACTOR components")
        return self


class ComponentCreate(ComponentBase):
    code: str = Field(..., min_length=2, max_length=32)
    initial_soh_percent: float = Field(default=100.0, ge=0.0, le=100.0)


class ComponentDatasheetUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=160)
    manufacturer: str | None = Field(default=None, min_length=1, max_length=120)
    model_number: str | None = Field(default=None, min_length=1, max_length=120)
    stage_number: int | None = Field(default=None, ge=1, le=24)
    rated_voltage_v: float | None = Field(default=None, gt=0.0, le=MAX_VOLTAGE_V)
    rated_current_a: float | None = Field(default=None, gt=0.0, le=MAX_CURRENT_A)
    rated_capacitance_uf: float | None = Field(default=None, gt=0.0, le=100000.0)
    rated_kvar: float | None = Field(default=None, gt=0.0, le=5000.0)
    rated_inductance_mh: float | None = Field(default=None, gt=0.0, le=1000.0)
    detuning_factor_pct: float | None = Field(default=None, gt=0.0, le=25.0)
    expected_life_hours: float | None = Field(default=None, gt=0.0, le=2_000_000.0)
    rated_temp_c: float | None = Field(default=None, ge=-20.0, le=150.0)
    max_overvoltage_ratio: float | None = Field(default=None, gt=1.0, le=2.0)
    max_overcurrent_ratio: float | None = Field(default=None, gt=1.0, le=3.0)
    voltage_stress_exponent: float | None = Field(default=None, gt=0.5, le=20.0)
    current_stress_exponent: float | None = Field(default=None, gt=0.5, le=10.0)
    thermal_doubling_c: float | None = Field(default=None, ge=2.0, le=30.0)
    harmonic_thd_limit_pct: float | None = Field(default=None, ge=0.0, le=50.0)

    @field_validator("name", "manufacturer", "model_number")
    @classmethod
    def check_strings(cls, v: str | None) -> str | None:
        return _strip_optional_non_empty(v, "string field")

    @field_validator(
        "rated_voltage_v",
        "rated_current_a",
        "rated_capacitance_uf",
        "rated_kvar",
        "rated_inductance_mh",
        "detuning_factor_pct",
        "expected_life_hours",
        "rated_temp_c",
        "max_overvoltage_ratio",
        "max_overcurrent_ratio",
        "voltage_stress_exponent",
        "current_stress_exponent",
        "thermal_doubling_c",
        "harmonic_thd_limit_pct",
    )
    @classmethod
    def check_finite(cls, v: float | None) -> float | None:
        return _ensure_finite(v)

    @model_validator(mode="after")
    def reject_explicit_null_non_nullable(self) -> ComponentDatasheetUpdate:
        non_nullable = (
            "name",
            "manufacturer",
            "model_number",
            "stage_number",
            "rated_voltage_v",
            "rated_current_a",
            "expected_life_hours",
            "rated_temp_c",
            "max_overvoltage_ratio",
            "max_overcurrent_ratio",
            "voltage_stress_exponent",
            "current_stress_exponent",
            "thermal_doubling_c",
            "harmonic_thd_limit_pct",
        )
        for field_name in non_nullable:
            if field_name in self.model_fields_set and getattr(self, field_name) is None:
                raise ValueError(f"Field '{field_name}' cannot be null")
        return self


class ComponentReplaceRequest(BaseModel):
    engineer_id: int | None = Field(default=None, ge=1)
    signature: str = Field(..., min_length=2, max_length=160)
    notes: str = Field(
        default="Replaced component with factory-new unit matching datasheet.",
        min_length=2,
        max_length=500,
    )

    @field_validator("signature", "notes")
    @classmethod
    def strip_non_empty_fields(cls, v: str) -> str:
        return _strip_min_non_empty(v, 2)


class ComponentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    code: str
    name: str
    component_type: str
    manufacturer: str
    model_number: str
    stage_number: int
    rated_voltage_v: float
    rated_current_a: float
    rated_capacitance_uf: float | None
    rated_kvar: float | None
    rated_inductance_mh: float | None
    detuning_factor_pct: float | None
    expected_life_hours: float
    rated_temp_c: float
    max_overvoltage_ratio: float
    max_overcurrent_ratio: float
    voltage_stress_exponent: float
    current_stress_exponent: float
    thermal_doubling_c: float
    harmonic_thd_limit_pct: float
    soh_percent: float
    consumed_life_hours: float
    remaining_useful_life_hours: float
    remaining_useful_life_days: float = 0.0
    stress_status: str
    last_voltage_v: float
    last_current_a: float
    last_temperature_c: float
    last_thd_pct: float
    last_acceleration_factor: float
    is_energized: bool
    installed_at: datetime
    last_replaced_at: datetime | None
    updated_at: datetime


# ---------------------------------------------------------------------------
# Maintenance Schemas
# ---------------------------------------------------------------------------


class MaintenanceScheduleUpdate(BaseModel):
    interval_days: int | None = Field(default=None, ge=1, le=1825)
    interval_operating_hours: float | None = Field(default=None, gt=0.0, le=50000.0)


class MaintenanceCompleteRequest(BaseModel):
    engineer_id: int | None = Field(default=None, ge=1)
    signature: str = Field(..., min_length=2, max_length=160)
    maintenance_type: Literal["ROUTINE", "CORRECTIVE"] = "ROUTINE"
    notes: str = Field(..., min_length=2, max_length=1000)
    checklist: list[str] = Field(default_factory=list)

    @field_validator("signature", "notes")
    @classmethod
    def strip_non_empty_fields(cls, v: str) -> str:
        return _strip_min_non_empty(v, 2)


# ---------------------------------------------------------------------------
# Notifications & Push Subscriptions
# ---------------------------------------------------------------------------


class PushSubscriptionRequest(BaseModel):
    endpoint: str = Field(..., min_length=10, max_length=2048)
    p256dh: str = Field(..., min_length=5, max_length=255)
    auth: str = Field(..., min_length=5, max_length=255)
    device_label: str | None = Field(default=None, max_length=120)

    @field_validator("endpoint")
    @classmethod
    def validate_https_push_endpoint(cls, v: str) -> str:
        url = v.strip()
        parsed = urlparse(url)
        if parsed.scheme.lower() != "https":
            raise ValueError("Push subscription endpoint must use https:// scheme")
        host = (parsed.hostname or "").lower().strip()
        if not host or "." not in host:
            raise ValueError("Push subscription endpoint must contain a valid public hostname")
        if host in ("localhost",) or host.endswith(".local") or host.endswith(".internal"):
            raise ValueError("Push subscription endpoint cannot target local or internal hosts")
        try:
            ip = ipaddress.ip_address(host)
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
                raise ValueError("Push subscription endpoint cannot target private or non-routable IP addresses")
        except ValueError as exc:
            # Raised by ip_address() when host is a DNS domain name; re-raise if our own rejection
            if "cannot target" in str(exc):
                raise
        return url


# ---------------------------------------------------------------------------
# Simulator / Runtime Settings
# ---------------------------------------------------------------------------


class SimulatorSettingsUpdate(BaseModel):
    time_lapse_multiplier: float | None = Field(default=None, ge=0.0, le=1_000_000.0)
    door_ajar_threshold_seconds: int | None = Field(default=None, ge=5, le=86400)
    heartbeat_timeout_seconds: int | None = Field(default=None, ge=3, le=300)
    kiosk_idle_timeout_seconds: int | None = Field(default=None, ge=5, le=3600)

    @field_validator("time_lapse_multiplier")
    @classmethod
    def check_finite_mult(cls, v: float | None) -> float | None:
        return _ensure_finite(v, "time_lapse_multiplier")


class GenericEventEnvelope(BaseModel):
    event: str
    timestamp: datetime
    data: dict[str, Any]
