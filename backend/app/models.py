"""SQLAlchemy 2.0 ORM models for VoltGuard Smart Panel."""

from __future__ import annotations

from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


def utcnow() -> datetime:
    """Return timezone-aware UTC datetime."""
    return datetime.now(timezone.utc)


def ensure_utc(dt: datetime | None) -> datetime | None:
    """Normalize SQLite naive datetimes back to timezone-aware UTC."""
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


class Engineer(Base):
    __tablename__ = "engineers"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    biometric_id: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    full_name: Mapped[str] = mapped_column(String(160), nullable=False)
    role: Mapped[str] = mapped_column(String(32), nullable=False, default="ENGINEER")
    team: Mapped[str] = mapped_column(String(120), nullable=False, default="Team A")
    department: Mapped[str] = mapped_column(String(120), nullable=False, default="Electrical Maintenance")
    email: Mapped[str | None] = mapped_column(String(160), nullable=True)
    phone: Mapped[str | None] = mapped_column(String(40), nullable=True)
    photo_url: Mapped[str | None] = mapped_column(String(255), nullable=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    token_version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    is_admin: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )


class Component(Base):
    __tablename__ = "components"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    code: Mapped[str] = mapped_column(String(32), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    component_type: Mapped[str] = mapped_column(String(32), nullable=False)  # CAPACITOR | DETUNED_REACTOR
    manufacturer: Mapped[str] = mapped_column(String(120), nullable=False, default="EPCOS / TDK")
    model_number: Mapped[str] = mapped_column(String(120), nullable=False, default="B25673A4252A")
    stage_number: Mapped[int] = mapped_column(Integer, nullable=False, default=1)

    # Datasheet parameters
    rated_voltage_v: Mapped[float] = mapped_column(Float, nullable=False)
    rated_current_a: Mapped[float] = mapped_column(Float, nullable=False)
    rated_capacitance_uf: Mapped[float | None] = mapped_column(Float, nullable=True)
    rated_kvar: Mapped[float | None] = mapped_column(Float, nullable=True)
    rated_inductance_mh: Mapped[float | None] = mapped_column(Float, nullable=True)
    detuning_factor_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    expected_life_hours: Mapped[float] = mapped_column(Float, nullable=False, default=130000.0)
    rated_temp_c: Mapped[float] = mapped_column(Float, nullable=False, default=45.0)
    max_overvoltage_ratio: Mapped[float] = mapped_column(Float, nullable=False, default=1.10)
    max_overcurrent_ratio: Mapped[float] = mapped_column(Float, nullable=False, default=1.30)
    voltage_stress_exponent: Mapped[float] = mapped_column(Float, nullable=False, default=7.0)
    current_stress_exponent: Mapped[float] = mapped_column(Float, nullable=False, default=2.0)
    thermal_doubling_c: Mapped[float] = mapped_column(Float, nullable=False, default=10.0)
    harmonic_thd_limit_pct: Mapped[float] = mapped_column(Float, nullable=False, default=5.0)

    # Live Health & Telemetry State
    soh_percent: Mapped[float] = mapped_column(Float, nullable=False, default=100.0)
    consumed_life_hours: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    remaining_useful_life_hours: Mapped[float] = mapped_column(Float, nullable=False, default=130000.0)
    stress_status: Mapped[str] = mapped_column(String(24), nullable=False, default="NOMINAL")
    last_voltage_v: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    last_current_a: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    last_temperature_c: Mapped[float] = mapped_column(Float, nullable=False, default=35.0)
    last_thd_pct: Mapped[float] = mapped_column(Float, nullable=False, default=2.0)
    last_acceleration_factor: Mapped[float] = mapped_column(Float, nullable=False, default=1.0)
    is_energized: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    last_alerted_threshold: Mapped[int] = mapped_column(Integer, nullable=False, default=100)

    installed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    last_replaced_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )


class TelemetryReading(Base):
    __tablename__ = "telemetry_readings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True, nullable=False)
    panel_id: Mapped[str] = mapped_column(String(64), nullable=False)
    source: Mapped[str] = mapped_column(String(64), nullable=False, default="simulator")
    panel_voltage_v: Mapped[float] = mapped_column(Float, nullable=False)
    panel_current_a: Mapped[float] = mapped_column(Float, nullable=False)
    frequency_hz: Mapped[float | None] = mapped_column(Float, nullable=True)
    power_factor: Mapped[float | None] = mapped_column(Float, nullable=True)
    ambient_temp_c: Mapped[float | None] = mapped_column(Float, nullable=True)
    thd_voltage_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    components_snapshot_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")


class TelemetryAnomaly(Base):
    __tablename__ = "telemetry_anomalies"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True, nullable=False)
    endpoint: Mapped[str] = mapped_column(String(120), nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    raw_payload: Mapped[str] = mapped_column(Text, nullable=False, default="")


class AccessState(Base):
    __tablename__ = "access_state"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    door_state: Mapped[str] = mapped_column(String(24), nullable=False, default="CLOSED")
    opened_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    opened_by_engineer_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("engineers.id", ondelete="SET NULL"), nullable=True
    )
    opened_by_name: Mapped[str | None] = mapped_column(String(160), nullable=True)
    opened_by_role: Mapped[str | None] = mapped_column(String(120), nullable=True)
    opened_by_photo_url: Mapped[str | None] = mapped_column(String(255), nullable=True)
    last_event_type: Mapped[str | None] = mapped_column(String(32), nullable=True)
    last_event_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    ajar_alert_sent: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )


class AccessLog(Base):
    __tablename__ = "access_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True, nullable=False)
    event_type: Mapped[str] = mapped_column(String(32), nullable=False)
    biometric_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    auth_method: Mapped[str | None] = mapped_column(String(32), nullable=True)
    engineer_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("engineers.id", ondelete="SET NULL"), nullable=True
    )
    engineer_name: Mapped[str | None] = mapped_column(String(160), nullable=True)
    engineer_role: Mapped[str | None] = mapped_column(String(120), nullable=True)
    engineer_photo_url: Mapped[str | None] = mapped_column(String(255), nullable=True)
    open_duration_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)
    message: Mapped[str] = mapped_column(Text, nullable=False)


class FireAlarmState(Base):
    __tablename__ = "fire_alarm_state"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    state: Mapped[str] = mapped_column(String(24), nullable=False, default="NORMAL")  # NORMAL | ACTIVE | ACKNOWLEDGED
    sensor_triggered: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    zone: Mapped[str | None] = mapped_column(String(120), nullable=True)
    smoke_level_ppm: Mapped[float | None] = mapped_column(Float, nullable=True)
    source: Mapped[str | None] = mapped_column(String(64), nullable=True)
    triggered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    acknowledged_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    acknowledged_by_engineer_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("engineers.id", ondelete="SET NULL"), nullable=True
    )
    acknowledged_by_name: Mapped[str | None] = mapped_column(String(160), nullable=True)
    last_reset_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_reset_by_name: Mapped[str | None] = mapped_column(String(160), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )


class FireAlarmEvent(Base):
    __tablename__ = "fire_alarm_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True, nullable=False)
    action: Mapped[str] = mapped_column(String(32), nullable=False)
    zone: Mapped[str | None] = mapped_column(String(120), nullable=True)
    smoke_level_ppm: Mapped[float | None] = mapped_column(Float, nullable=True)
    engineer_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("engineers.id", ondelete="SET NULL"), nullable=True
    )
    engineer_name: Mapped[str | None] = mapped_column(String(160), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)


class MaintenanceSchedule(Base):
    __tablename__ = "maintenance_schedule"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    interval_days: Mapped[int] = mapped_column(Integer, nullable=False, default=90)
    interval_operating_hours: Mapped[float] = mapped_column(Float, nullable=False, default=2160.0)
    last_maintenance_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    next_due_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    operating_hours_since_maintenance: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="OK")  # OK | DUE_SOON | OVERDUE
    reminder_sent_for_cycle: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )


class MaintenanceLog(Base):
    __tablename__ = "maintenance_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    performed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True, nullable=False)
    maintenance_type: Mapped[str] = mapped_column(String(32), nullable=False, default="ROUTINE")
    engineer_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("engineers.id", ondelete="SET NULL"), nullable=True
    )
    engineer_name: Mapped[str] = mapped_column(String(160), nullable=False)
    signature: Mapped[str] = mapped_column(String(160), nullable=False)
    component_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("components.id", ondelete="SET NULL"), nullable=True
    )
    component_code: Mapped[str | None] = mapped_column(String(32), nullable=True)
    notes: Mapped[str] = mapped_column(Text, nullable=False)
    checklist_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")


class Notification(Base):
    __tablename__ = "notifications"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True, nullable=False)
    category: Mapped[str] = mapped_column(String(24), nullable=False)  # ACCESS | SECURITY | HEALTH | MAINTENANCE | FIRE | HARDWARE
    severity: Mapped[str] = mapped_column(String(16), nullable=False)  # INFO | WARNING | CRITICAL
    title: Mapped[str] = mapped_column(String(180), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    metadata_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    is_read: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)


class PushSubscription(Base):
    __tablename__ = "push_subscriptions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    endpoint: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    p256dh: Mapped[str] = mapped_column(String(255), nullable=False)
    auth: Mapped[str] = mapped_column(String(255), nullable=False)
    device_label: Mapped[str | None] = mapped_column(String(120), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class HardwareStatus(Base):
    __tablename__ = "hardware_status"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    panel_id: Mapped[str] = mapped_column(String(64), nullable=False, default="PANEL-01")
    source: Mapped[str | None] = mapped_column(String(64), nullable=True)
    firmware_version: Mapped[str | None] = mapped_column(String(32), nullable=True)
    hardware_online: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    last_heartbeat_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    uptime_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)
    cpu_temp_c: Mapped[float | None] = mapped_column(Float, nullable=True)
    time_lapse_multiplier: Mapped[float] = mapped_column(Float, nullable=False, default=1.0)
    door_ajar_threshold_seconds: Mapped[int] = mapped_column(Integer, nullable=False, default=300)
    heartbeat_timeout_seconds: Mapped[int] = mapped_column(Integer, nullable=False, default=10)
    kiosk_idle_timeout_seconds: Mapped[int] = mapped_column(Integer, nullable=False, default=45)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )
