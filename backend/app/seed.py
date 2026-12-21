"""Idempotent database seeder for VoltGuard Smart Panel.

Seeds realistic Engineers (English + Arabic UTF-8 with clean SVG avatars),
3 Power Capacitors + 1 Detuned Reactor with real datasheet parameters,
and realistic initial telemetry, access, maintenance, and notification history.
"""

from __future__ import annotations

import json
import logging
import math
from datetime import timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.models import (
    AccessLog,
    AccessState,
    Component,
    Engineer,
    FireAlarmState,
    HardwareStatus,
    MaintenanceLog,
    MaintenanceSchedule,
    Notification,
    TelemetryReading,
    utcnow,
)
from app.security import ROLE_ADMIN, ROLE_ENGINEER, ROLE_SUPER_ADMIN, hash_password
from app.services.storage import save_fallback_avatar

logger = logging.getLogger("voltguard.seed")


SEED_ENGINEER_SPECS = [
    {
        "biometric_id": "BIO-0001",
        "full_name": "Eng. Khaled Al-Mansoor",
        "role": ROLE_SUPER_ADMIN,
        "team": "Core Operations",
        "department": "Core Operations",
        "email": "superadmin@varguard.local",
        "phone": "+20 100 555 0001",
        "password": "SuperAdmin@2026!",
    },
    {
        "biometric_id": "BIO-1001",
        "full_name": "Eng. Ahmed Hassan",
        "role": ROLE_ADMIN,
        "team": "Team A",
        "department": "Power Systems & PFC",
        "email": "admin@varguard.local",
        "phone": "+20 100 555 0101",
        "password": "Admin@2026!",
    },
    {
        "biometric_id": "BIO-1002",
        "full_name": "Eng. Sara Al-Mansoor",
        "role": ROLE_ENGINEER,
        "team": "Team A",
        "department": "Reliability Engineering",
        "email": "sara.mansoor@varguard.local",
        "phone": "+20 100 555 0102",
        "password": "Engineer@2026!",
    },
    {
        "biometric_id": "BIO-1003",
        "full_name": "م. عمر خالد",
        "role": ROLE_ENGINEER,
        "team": "Team A",
        "department": "LV Distribution Operations",
        "email": "omar.khaled@varguard.local",
        "phone": "+20 100 555 0103",
        "password": "Engineer@2026!",
    },
    {
        "biometric_id": "BIO-1004",
        "full_name": "Eng. Youssef Tarek",
        "role": ROLE_ENGINEER,
        "team": "Team B",
        "department": "Harmonics & Metering",
        "email": "youssef.tarek@varguard.local",
        "phone": "+20 100 555 0104",
        "password": "Engineer@2026!",
    },
]


async def bootstrap_production_admin(db: AsyncSession) -> Engineer | None:
    """Bootstrap an initial production SUPER_ADMIN from environment variables when none exists.

    Never uses hardcoded passwords. Requires INITIAL_SUPERADMIN_PASSWORD (>= 8 chars).
    """
    settings = get_settings()
    existing_sa_count = int(
        (
            await db.execute(
                select(func.count(Engineer.id)).where(Engineer.role == ROLE_SUPER_ADMIN)
            )
        ).scalar()
        or 0
    )
    if existing_sa_count > 0:
        return None

    bootstrap_pw = settings.initial_superadmin_password.strip()
    if not bootstrap_pw:
        logger.warning(
            "No SUPER_ADMIN account exists and demo seeding is disabled (APP_ENV=%s). "
            "Set INITIAL_SUPERADMIN_PASSWORD (>= 8 chars) to bootstrap an initial Super Admin account.",
            settings.app_env,
        )
        return None

    if len(bootstrap_pw) < 8:
        raise RuntimeError(
            "INITIAL_SUPERADMIN_PASSWORD must be at least 8 characters long."
        )

    bio_id = settings.initial_superadmin_biometric_id.strip() or "BIO-0001"
    email = settings.initial_superadmin_email.strip().lower() or "superadmin@varguard.local"
    full_name = settings.initial_superadmin_name.strip() or "System Super Administrator"

    avatar_url = save_fallback_avatar(full_name)
    admin = Engineer(
        biometric_id=bio_id,
        full_name=full_name,
        role=ROLE_SUPER_ADMIN,
        team="Core Operations",
        department="Core Operations",
        email=email,
        phone=None,
        photo_url=avatar_url,
        password_hash=hash_password(bootstrap_pw),
        is_admin=True,
        is_active=True,
    )
    db.add(admin)
    await db.flush()
    logger.info(
        "Bootstrapped initial SUPER_ADMIN account (biometric_id=%s, email=%s) from INITIAL_SUPERADMIN_PASSWORD.",
        bio_id,
        email,
    )
    return admin


async def seed_database(db: AsyncSession) -> None:
    """Populate singleton state rows and, when enabled, initial demo dataset (idempotent)."""
    settings = get_settings()
    cfg = settings.panel_config
    now = utcnow()

    # 1. Singleton state tables (always required for both development & production)
    if await db.get(AccessState, 1) is None:
        db.add(AccessState(id=1, door_state="CLOSED", ajar_alert_sent=False))

    if await db.get(FireAlarmState, 1) is None:
        db.add(FireAlarmState(id=1, state="NORMAL", sensor_triggered=False, smoke_level_ppm=0.0))

    if await db.get(HardwareStatus, 1) is None:
        db.add(
            HardwareStatus(
                id=1,
                panel_id=str(cfg.get("panelId", "PANEL-01")),
                source="seed-init" if settings.should_seed_demo_data else "boot",
                firmware_version="1.0.0",
                hardware_online=settings.should_seed_demo_data,
                last_heartbeat_at=now if settings.should_seed_demo_data else None,
                uptime_seconds=14280 if settings.should_seed_demo_data else 0,
                cpu_temp_c=46.4 if settings.should_seed_demo_data else None,
                time_lapse_multiplier=1.0,
                door_ajar_threshold_seconds=int(cfg.get("doorAjarThresholdSeconds", 300)),
                heartbeat_timeout_seconds=int(cfg.get("hardwareHeartbeatTimeoutSeconds", 10)),
                kiosk_idle_timeout_seconds=int(cfg.get("kioskIdleTimeoutSeconds", 45)),
            )
        )

    if await db.get(MaintenanceSchedule, 1) is None:
        interval_days = int(cfg.get("maintenanceDefaultIntervalDays", 90))
        interval_hours = float(cfg.get("maintenanceDefaultIntervalHours", 2160.0))
        if settings.should_seed_demo_data:
            db.add(
                MaintenanceSchedule(
                    id=1,
                    interval_days=interval_days,
                    interval_operating_hours=interval_hours,
                    last_maintenance_at=now - timedelta(days=48),
                    next_due_at=now + timedelta(days=max(1, interval_days - 48)),
                    operating_hours_since_maintenance=1142.5,
                    status="OK",
                    reminder_sent_for_cycle=False,
                )
            )
        else:
            db.add(
                MaintenanceSchedule(
                    id=1,
                    interval_days=interval_days,
                    interval_operating_hours=interval_hours,
                    last_maintenance_at=now,
                    next_due_at=now + timedelta(days=interval_days),
                    operating_hours_since_maintenance=0.0,
                    status="OK",
                    reminder_sent_for_cycle=False,
                )
            )

    if not settings.should_seed_demo_data:
        await bootstrap_production_admin(db)
        await db.commit()
        return

    if settings.is_production:
        logger.warning(
            "SECURITY WARNING: Seeding hardcoded demo accounts & sample data in PRODUCTION because SEED_DEMO_DATA=true!"
        )

    # 2. Engineers (RBAC roles, teams, English & Arabic UTF-8 + SVG avatars)
    # Idempotently ensures required seed accounts exist and backfills migrated legacy rows.
    seeded_by_bio: dict[str, Engineer] = {}
    for item in SEED_ENGINEER_SPECS:
        existing_res = await db.execute(
            select(Engineer).where(Engineer.biometric_id == item["biometric_id"])
        )
        existing_eng = existing_res.scalar_one_or_none()
        if existing_eng is None:
            avatar_url = save_fallback_avatar(item["full_name"])
            eng = Engineer(
                biometric_id=item["biometric_id"],
                full_name=item["full_name"],
                role=item["role"],
                team=item["team"],
                department=item["department"],
                email=item["email"],
                phone=item["phone"],
                photo_url=avatar_url,
                password_hash=hash_password(item["password"]),
                is_admin=item["role"] in (ROLE_ADMIN, ROLE_SUPER_ADMIN),
                is_active=True,
            )
            db.add(eng)
            seeded_by_bio[item["biometric_id"]] = eng
        else:
            # Backfill legacy migrated rows that have no password hash yet
            if not existing_eng.password_hash:
                existing_eng.password_hash = hash_password(item["password"])
                existing_eng.role = item["role"]
                existing_eng.team = item["team"]
                existing_eng.is_admin = item["role"] in (ROLE_ADMIN, ROLE_SUPER_ADMIN)
                if not existing_eng.email or existing_eng.email.endswith("@voltguard.local"):
                    existing_eng.email = item["email"]
            seeded_by_bio[item["biometric_id"]] = existing_eng

    # Ensure any other pre-existing custom rows migrated from older DBs also have a valid bcrypt hash
    empty_hash_res = await db.execute(
        select(Engineer).where((Engineer.password_hash == "") | (Engineer.password_hash.is_(None)))
    )
    for legacy_eng in empty_hash_res.scalars().all():
        legacy_eng.password_hash = hash_password("Engineer@2026!")

    await db.flush()
    seeded_engineers: list[Engineer] = [
        seeded_by_bio["BIO-1001"],
        seeded_by_bio["BIO-1002"],
        seeded_by_bio["BIO-1003"],
        seeded_by_bio["BIO-1004"],
    ]

    # 3. Components: 3 Power Capacitors + 1 Detuned Reactor
    comp_count = int((await db.execute(select(func.count(Component.id)))).scalar() or 0)
    if comp_count == 0:
        components = [
            Component(
                code="CAP-01",
                name="Bank Step 1 — 25 kVAR Power Capacitor",
                component_type="CAPACITOR",
                manufacturer="EPCOS / TDK",
                model_number="B25673A4252A (PhaseCap HD)",
                stage_number=1,
                rated_voltage_v=440.0,
                rated_current_a=32.8,
                rated_capacitance_uf=411.0,
                rated_kvar=25.0,
                expected_life_hours=130000.0,
                rated_temp_c=45.0,
                max_overvoltage_ratio=1.10,
                max_overcurrent_ratio=1.30,
                voltage_stress_exponent=7.0,
                current_stress_exponent=2.0,
                thermal_doubling_c=10.0,
                harmonic_thd_limit_pct=5.0,
                soh_percent=98.4,
                consumed_life_hours=2080.0,
                remaining_useful_life_hours=127920.0,
                stress_status="NOMINAL",
                last_voltage_v=402.3,
                last_current_a=31.4,
                last_temperature_c=40.8,
                last_thd_pct=2.3,
                last_acceleration_factor=0.82,
                is_energized=True,
                last_alerted_threshold=100,
                installed_at=now - timedelta(days=95),
            ),
            Component(
                code="CAP-02",
                name="Bank Step 2 — 25 kVAR Power Capacitor",
                component_type="CAPACITOR",
                manufacturer="EPCOS / TDK",
                model_number="B25673A4252A (PhaseCap HD)",
                stage_number=2,
                rated_voltage_v=440.0,
                rated_current_a=32.8,
                rated_capacitance_uf=411.0,
                rated_kvar=25.0,
                expected_life_hours=130000.0,
                rated_temp_c=45.0,
                max_overvoltage_ratio=1.10,
                max_overcurrent_ratio=1.30,
                voltage_stress_exponent=7.0,
                current_stress_exponent=2.0,
                thermal_doubling_c=10.0,
                harmonic_thd_limit_pct=5.0,
                soh_percent=91.7,
                consumed_life_hours=10790.0,
                remaining_useful_life_hours=119210.0,
                stress_status="NOMINAL",
                last_voltage_v=402.1,
                last_current_a=31.8,
                last_temperature_c=42.1,
                last_thd_pct=2.3,
                last_acceleration_factor=0.88,
                is_energized=True,
                last_alerted_threshold=100,
                installed_at=now - timedelta(days=460),
            ),
            Component(
                code="CAP-03",
                name="Bank Step 3 — 50 kVAR Power Capacitor",
                component_type="CAPACITOR",
                manufacturer="Schneider Electric",
                model_number="VarPlusCan MEHV440-50",
                stage_number=3,
                rated_voltage_v=440.0,
                rated_current_a=65.6,
                rated_capacitance_uf=822.0,
                rated_kvar=50.0,
                expected_life_hours=130000.0,
                rated_temp_c=45.0,
                max_overvoltage_ratio=1.10,
                max_overcurrent_ratio=1.30,
                voltage_stress_exponent=7.0,
                current_stress_exponent=2.0,
                thermal_doubling_c=10.0,
                harmonic_thd_limit_pct=5.0,
                soh_percent=74.2,
                consumed_life_hours=33540.0,
                remaining_useful_life_hours=96460.0,
                stress_status="NOMINAL",
                last_voltage_v=402.5,
                last_current_a=63.1,
                last_temperature_c=44.2,
                last_thd_pct=2.4,
                last_acceleration_factor=0.96,
                is_energized=True,
                last_alerted_threshold=100,
                installed_at=now - timedelta(days=1120),
            ),
            Component(
                code="REACTOR-01",
                name="Main 7% Detuned Filter Reactor",
                component_type="DETUNED_REACTOR",
                manufacturer="EPCOS / TDK",
                model_number="B44066D7100M400 (p=7%, 189 Hz)",
                stage_number=4,
                rated_voltage_v=400.0,
                rated_current_a=144.3,
                rated_inductance_mh=0.62,
                rated_kvar=100.0,
                detuning_factor_pct=7.0,
                expected_life_hours=175000.0,
                rated_temp_c=55.0,
                max_overvoltage_ratio=1.10,
                max_overcurrent_ratio=1.30,
                voltage_stress_exponent=2.5,
                current_stress_exponent=2.0,
                thermal_doubling_c=10.0,
                harmonic_thd_limit_pct=8.0,
                soh_percent=96.8,
                consumed_life_hours=5600.0,
                remaining_useful_life_hours=169400.0,
                stress_status="NOMINAL",
                last_voltage_v=402.4,
                last_current_a=126.3,
                last_temperature_c=51.4,
                last_thd_pct=2.3,
                last_acceleration_factor=0.79,
                is_energized=True,
                last_alerted_threshold=100,
                installed_at=now - timedelta(days=280),
            ),
        ]
        db.add_all(components)
        await db.flush()

    # 4. Initial Telemetry History (20 recent points for immediate waveform rendering)
    tel_count = int((await db.execute(select(func.count(TelemetryReading.id)))).scalar() or 0)
    if tel_count == 0:
        panel_id = str(cfg.get("panelId", "PANEL-01"))
        for i in range(20, 0, -1):
            ts = now - timedelta(seconds=i * 2)
            v_val = round(401.5 + 1.4 * math.sin(i * 0.45), 2)
            i_val = round(125.8 + 1.9 * math.cos(i * 0.35), 2)
            db.add(
                TelemetryReading(
                    recorded_at=ts,
                    panel_id=panel_id,
                    source="seed-init",
                    panel_voltage_v=v_val,
                    panel_current_a=i_val,
                    frequency_hz=round(50.0 + 0.03 * math.sin(i * 0.5), 2),
                    power_factor=0.98,
                    ambient_temp_c=37.6,
                    thd_voltage_pct=2.3,
                    components_snapshot_json="[]",
                )
            )

    # 5. Initial Access Logs, Maintenance Logs, and Notifications
    access_count = int((await db.execute(select(func.count(AccessLog.id)))).scalar() or 0)
    if access_count == 0 and seeded_engineers:
        ahmed = seeded_engineers[0]
        sara = seeded_engineers[1]
        t_open = now - timedelta(hours=3, minutes=42)
        t_close = t_open + timedelta(minutes=18, seconds=11)
        db.add_all(
            [
                AccessLog(
                    timestamp=now - timedelta(days=1, hours=2),
                    event_type="AUTHORIZED_OPEN",
                    biometric_id=sara.biometric_id,
                    auth_method="FINGERPRINT",
                    engineer_id=sara.id,
                    engineer_name=sara.full_name,
                    engineer_role=sara.role,
                    engineer_photo_url=sara.photo_url,
                    open_duration_seconds=None,
                    message=f"{sara.full_name} opened the panel for thermal verification.",
                ),
                AccessLog(
                    timestamp=t_open,
                    event_type="AUTHORIZED_OPEN",
                    biometric_id=ahmed.biometric_id,
                    auth_method="FINGERPRINT",
                    engineer_id=ahmed.id,
                    engineer_name=ahmed.full_name,
                    engineer_role=ahmed.role,
                    engineer_photo_url=ahmed.photo_url,
                    open_duration_seconds=None,
                    message=f"{ahmed.full_name} opened the panel at 10:14:08 AM",
                ),
                AccessLog(
                    timestamp=t_close,
                    event_type="PANEL_CLOSED",
                    biometric_id=None,
                    auth_method="REED_SWITCH",
                    engineer_id=ahmed.id,
                    engineer_name=ahmed.full_name,
                    engineer_role=ahmed.role,
                    engineer_photo_url=ahmed.photo_url,
                    open_duration_seconds=1091,
                    message="Panel closed at 10:32:19 AM (Open duration: 18m 11s).",
                ),
            ]
        )

        db.add_all(
            [
                MaintenanceLog(
                    performed_at=now - timedelta(days=48),
                    maintenance_type="ROUTINE",
                    engineer_id=sara.id,
                    engineer_name=sara.full_name,
                    signature="Eng. Sara Al-Mansoor",
                    notes="Quarterly preventive inspection: checked busbar torque, cleaned cabinet intake filters, verified 7% detuned reactor winding temperature within Class H limits.",
                    checklist_json=json.dumps(
                        [
                            "Verified busbar torque & contactor tips",
                            "Thermographic scan of CAP-01/02/03 & REACTOR-01",
                            "Cleaned cabinet ventilation filters",
                            "Tested Fire Alarm relay dry-contact loop",
                        ]
                    ),
                ),
                MaintenanceLog(
                    performed_at=now - timedelta(days=138),
                    maintenance_type="ROUTINE",
                    engineer_id=ahmed.id,
                    engineer_name=ahmed.full_name,
                    signature="Eng. Ahmed Hassan",
                    notes="Semi-annual capacitance & harmonic audit. Measured THD-V at 2.3%; all stages within IEC 60831 tolerance.",
                    checklist_json=json.dumps(
                        [
                            "Capacitance bridge verification",
                            "Harmonic spectrum logging",
                            "Discharge resistor check (<50V in 60s)",
                        ]
                    ),
                ),
            ]
        )

        db.add_all(
            [
                Notification(
                    created_at=t_open,
                    category="ACCESS",
                    severity="INFO",
                    title="Panel Unlocked (Authorized)",
                    message=f"{ahmed.full_name} opened the panel at 10:14:08 AM",
                    metadata_json=json.dumps(
                        {
                            "event_type": "AUTHORIZED_OPEN",
                            "engineer_id": ahmed.id,
                            "engineer_name": ahmed.full_name,
                            "engineer_role": ahmed.role,
                            "engineer_photo_url": ahmed.photo_url,
                        }
                    ),
                    is_read=True,
                ),
                Notification(
                    created_at=t_close,
                    category="ACCESS",
                    severity="INFO",
                    title="Panel Door Secured",
                    message="Panel closed at 10:32:19 AM (Open duration: 18m 11s).",
                    metadata_json=json.dumps(
                        {
                            "event_type": "PANEL_CLOSED",
                            "engineer_id": ahmed.id,
                            "engineer_name": ahmed.full_name,
                            "engineer_photo_url": ahmed.photo_url,
                            "open_duration_seconds": 1091,
                        }
                    ),
                    is_read=True,
                ),
                Notification(
                    created_at=now - timedelta(hours=1),
                    category="MAINTENANCE",
                    severity="INFO",
                    title="System Online — All Subsystems Nominal",
                    message=f"{cfg.get('brandName', 'VARGuard Smart Panel')} initialized and monitoring 3 Capacitors & 1 Detuned Reactor.",
                    metadata_json=json.dumps({"panel_id": cfg.get("panelId", "PANEL-01")}),
                    is_read=False,
                ),
            ]
        )

    await db.commit()
