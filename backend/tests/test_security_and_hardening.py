"""Security, validation hardening, hardware key & JWT RBAC guards, upload cleanup, and retention tests."""

from __future__ import annotations

import os
from pathlib import Path
import pytest

from app.config import get_settings
from app.models import AccessState, TelemetryReading
from app.services.watchdog import prune_telemetry_readings

VALID_PNG_BYTES = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc`\x00\x00\x00\x02\x00\x01"
    b"\xe2!\xbc3\x00\x00\x00\x00IEND\xaeB`\x82"
)


@pytest.mark.asyncio
async def test_patch_explicit_null_and_blank_strings_return_422_not_500(client, super_admin_headers):
    engineers = (await client.get("/api/v1/engineers", headers=super_admin_headers)).json()
    eng = next(e for e in engineers if e["biometric_id"] == "BIO-1002")
    eng_id = eng["id"]

    # Explicit null on non-nullable engineer fields -> 422
    for bad_payload in (
        {"full_name": None},
        {"biometric_id": None},
        {"role": None},
        {"team": None},
        {"department": None},
        {"is_active": None},
        {"full_name": "   "},
        {"role": "INVALID_ROLE"},
        {"team": "   "},
    ):
        r = await client.patch(
            f"/api/v1/engineers/{eng_id}",
            json=bad_payload,
            headers=super_admin_headers,
        )
        assert r.status_code == 422, f"Expected 422 for {bad_payload}, got {r.status_code}"

    # Nullable fields (email/phone) may still be cleared with null
    r_ok = await client.patch(
        f"/api/v1/engineers/{eng_id}",
        json={"email": None, "phone": None},
        headers=super_admin_headers,
    )
    assert r_ok.status_code == 200
    assert r_ok.json()["email"] is None

    # Explicit null / blank on ComponentDatasheetUpdate -> 422
    comps = (await client.get("/api/v1/components")).json()
    comp_id = comps[0]["id"]
    for bad_comp_payload in (
        {"rated_voltage_v": None},
        {"rated_current_a": None},
        {"expected_life_hours": None},
        {"name": None},
        {"name": "   "},
        {"manufacturer": "   "},
    ):
        r = await client.patch(
            f"/api/v1/components/{comp_id}/datasheet",
            json=bad_comp_payload,
            headers=super_admin_headers,
        )
        assert r.status_code == 422, f"Expected 422 for {bad_comp_payload}, got {r.status_code}"


@pytest.mark.asyncio
async def test_hardware_api_key_and_jwt_admin_guards(client, admin_headers, engineer_a_headers):
    os.environ["HARDWARE_API_KEY"] = "secret-hw-key-123"
    get_settings.cache_clear()

    # Missing X-Hardware-Key -> 401
    r_miss = await client.post("/api/v1/hardware/heartbeat", json={"panel_id": "PANEL-01"})
    assert r_miss.status_code == 401

    # Wrong X-Hardware-Key -> 401
    r_wrong = await client.post(
        "/api/v1/hardware/heartbeat",
        json={"panel_id": "PANEL-01"},
        headers={"X-Hardware-Key": "wrong-key"},
    )
    assert r_wrong.status_code == 401

    # Valid X-Hardware-Key -> 200
    r_good = await client.post(
        "/api/v1/hardware/heartbeat",
        json={"panel_id": "PANEL-01"},
        headers={"X-Hardware-Key": "secret-hw-key-123"},
    )
    assert r_good.status_code == 200

    # JWT Admin guard on engineer creation
    eng_body = {
        "biometric_id": "BIO-9001",
        "full_name": "Eng. Guard Test",
        "role": "ENGINEER",
        "team": "Team A",
        "password": "GuardTest@2026!",
    }
    r_adm_miss = await client.post("/api/v1/engineers", json=eng_body)
    assert r_adm_miss.status_code == 401

    r_eng_forbid = await client.post("/api/v1/engineers", json=eng_body, headers=engineer_a_headers)
    assert r_eng_forbid.status_code == 403

    r_adm_ok = await client.post("/api/v1/engineers", json=eng_body, headers=admin_headers)
    assert r_adm_ok.status_code == 201
    eng_id = r_adm_ok.json()["id"]

    # Hardware POST endpoints require X-Hardware-Key (not JWT Bearer)
    for path, body in (
        ("/api/v1/hardware/telemetry", {"panel_voltage_v": 400.0, "panel_current_a": 50.0}),
        ("/api/v1/hardware/access", {"event_type": "DOOR_CLOSED"}),
        ("/api/v1/hardware/fire-alarm", {"sensor_triggered": False}),
    ):
        r_no_hw = await client.post(path, json=body, headers=admin_headers)
        assert r_no_hw.status_code == 401, f"Expected 401 without X-Hardware-Key on {path}"
        r_with_hw = await client.post(path, json=body, headers={"X-Hardware-Key": "secret-hw-key-123"})
        assert r_with_hw.status_code == 200, f"Expected 200 with X-Hardware-Key on {path}"

    # GET /api/v1/hardware/anomalies requires Admin JWT and does NOT accept X-Hardware-Key alone
    assert (await client.get("/api/v1/hardware/anomalies")).status_code == 401
    assert (
        await client.get("/api/v1/hardware/anomalies", headers={"X-Hardware-Key": "secret-hw-key-123"})
    ).status_code == 401
    assert (
        await client.get("/api/v1/hardware/anomalies", headers=engineer_a_headers)
    ).status_code == 403
    r_anom_admin = await client.get("/api/v1/hardware/anomalies", headers=admin_headers)
    assert r_anom_admin.status_code == 200
    assert isinstance(r_anom_admin.json(), list)

    # JWT Admin guard on Simulator & Maintenance write endpoints
    assert (await client.patch("/api/v1/simulator/settings", json={"time_lapse_multiplier": 2.0})).status_code == 401
    assert (
        await client.patch(
            "/api/v1/simulator/settings",
            json={"time_lapse_multiplier": 2.0},
            headers=engineer_a_headers,
        )
    ).status_code == 403
    assert (
        await client.patch(
            "/api/v1/simulator/settings",
            json={"time_lapse_multiplier": 2.0},
            headers=admin_headers,
        )
    ).status_code == 200

    assert (await client.post("/api/v1/simulator/trigger-maintenance-due")).status_code == 401
    assert (
        await client.post("/api/v1/simulator/trigger-maintenance-due", headers=engineer_a_headers)
    ).status_code == 403
    assert (
        await client.post("/api/v1/simulator/trigger-maintenance-due", headers=admin_headers)
    ).status_code == 200

    assert (await client.patch("/api/v1/maintenance/schedule", json={"interval_days": 60})).status_code == 401
    assert (
        await client.patch("/api/v1/maintenance/schedule", json={"interval_days": 60}, headers=engineer_a_headers)
    ).status_code == 403
    assert (
        await client.patch("/api/v1/maintenance/schedule", json={"interval_days": 60}, headers=admin_headers)
    ).status_code == 200

    maint_payload = {
        "engineer_id": eng_id,
        "signature": "Eng. Guard Test",
        "maintenance_type": "ROUTINE",
        "notes": "Verified thermal scan and torque.",
    }
    assert (await client.post("/api/v1/maintenance/complete", json=maint_payload)).status_code == 401
    assert (
        await client.post("/api/v1/maintenance/complete", json=maint_payload, headers=engineer_a_headers)
    ).status_code == 403
    assert (
        await client.post("/api/v1/maintenance/complete", json=maint_payload, headers=admin_headers)
    ).status_code == 201


@pytest.mark.asyncio
async def test_whitespace_only_signatures_and_notes_return_422(client, admin_headers):
    engineers = (await client.get("/api/v1/engineers", headers=admin_headers)).json()
    eng_id = engineers[0]["id"]
    comps = (await client.get("/api/v1/components")).json()
    comp_id = comps[0]["id"]

    # FireResetRequest: whitespace-only or <2 non-whitespace chars in notes -> 422
    for bad_notes in ("   ", "\t\n  ", " a "):
        r_fire = await client.post(
            "/api/v1/fire/reset",
            json={"engineer_id": eng_id, "notes": bad_notes, "confirm_safe": True},
            headers=admin_headers,
        )
        assert r_fire.status_code == 422, f"Expected 422 for fire reset notes={bad_notes!r}"

    # ComponentReplaceRequest: whitespace-only signature or notes -> 422
    for bad_payload in (
        {"engineer_id": eng_id, "signature": "   ", "notes": "Valid replacement notes."},
        {"engineer_id": eng_id, "signature": " x ", "notes": "Valid replacement notes."},
        {"engineer_id": eng_id, "signature": "Eng. Valid", "notes": "   "},
        {"engineer_id": eng_id, "signature": "Eng. Valid", "notes": " . "},
    ):
        r_rep = await client.post(
            f"/api/v1/components/{comp_id}/replace",
            json=bad_payload,
            headers=admin_headers,
        )
        assert r_rep.status_code == 422, f"Expected 422 for replace payload={bad_payload!r}"

    # MaintenanceCompleteRequest: whitespace-only signature or notes -> 422
    for bad_payload in (
        {"engineer_id": eng_id, "signature": "   ", "notes": "Valid maintenance notes."},
        {"engineer_id": eng_id, "signature": " a ", "notes": "Valid maintenance notes."},
        {"engineer_id": eng_id, "signature": "Eng. Valid", "notes": "   "},
        {"engineer_id": eng_id, "signature": "Eng. Valid", "notes": " z "},
    ):
        r_maint = await client.post(
            "/api/v1/maintenance/complete",
            json=bad_payload,
            headers=admin_headers,
        )
        assert r_maint.status_code == 422, f"Expected 422 for maintenance payload={bad_payload!r}"


@pytest.mark.asyncio
async def test_live_access_state_syncs_on_open_engineer_photo_and_profile_update(
    client,
    test_env,
    super_admin_headers,
):
    uploads_dir: Path = test_env["uploads_dir"]
    engineers = (await client.get("/api/v1/engineers", headers=super_admin_headers)).json()
    ahmed = next(e for e in engineers if e["biometric_id"] == "BIO-1001")
    old_photo_url = ahmed["photo_url"]

    # Open the panel as Ahmed
    r_open = await client.post(
        "/api/v1/hardware/access",
        json={"event_type": "DOOR_OPEN", "biometric_id": "BIO-1001", "auth_method": "FINGERPRINT"},
    )
    assert r_open.status_code == 200
    assert r_open.json()["door_state"] == "OPEN"

    state_before = (await client.get("/api/v1/access/state", headers=super_admin_headers)).json()
    assert state_before["opened_by_engineer_id"] == ahmed["id"]
    assert state_before["opened_by_photo_url"] == old_photo_url

    # Replace Ahmed's photo while panel is OPEN -> AccessState must immediately point to new photo
    r_photo = await client.post(
        f"/api/v1/engineers/{ahmed['id']}/photo",
        files={"file": ("new_avatar.png", VALID_PNG_BYTES, "image/png")},
        headers=super_admin_headers,
    )
    assert r_photo.status_code == 200
    new_photo_url = r_photo.json()["photo_url"]
    assert new_photo_url != old_photo_url

    old_file = uploads_dir / old_photo_url.removeprefix("/uploads/")
    new_file = uploads_dir / new_photo_url.removeprefix("/uploads/")
    assert not old_file.exists()
    assert new_file.is_file()

    state_after_photo = (await client.get("/api/v1/access/state", headers=super_admin_headers)).json()
    assert state_after_photo["opened_by_photo_url"] == new_photo_url

    # Transition door to DOOR_AJAR and update engineer full_name + role -> AccessState must sync too
    async with test_env["session_factory"]() as db:
        st = await db.get(AccessState, 1)
        assert st is not None
        st.door_state = "DOOR_AJAR"
        await db.commit()

    r_patch = await client.patch(
        f"/api/v1/engineers/{ahmed['id']}",
        json={"full_name": "Eng. Ahmed H. Updated", "role": "SUPER_ADMIN"},
        headers=super_admin_headers,
    )
    assert r_patch.status_code == 200

    state_after_patch = (await client.get("/api/v1/access/state", headers=super_admin_headers)).json()
    assert state_after_patch["door_state"] == "DOOR_AJAR"
    assert state_after_patch["opened_by_name"] == "Eng. Ahmed H. Updated"
    assert state_after_patch["opened_by_role"] == "SUPER_ADMIN"
    assert state_after_patch["opened_by_photo_url"] == new_photo_url


@pytest.mark.asyncio
async def test_push_subscription_rejects_non_https_and_private_endpoints(client, engineer_a_headers):
    for bad_endpoint in (
        "http://push.example.com/sub/1",
        "file:///etc/passwd",
        "https://localhost/push/1",
        "https://127.0.0.1/push/1",
        "https://192.168.1.50/push/1",
        "https://10.0.0.5/push/1",
        "https://panel.local/push/1",
    ):
        r = await client.post(
            "/api/v1/notifications/subscribe",
            json={"endpoint": bad_endpoint, "p256dh": "valid-p256dh-key", "auth": "valid-auth"},
            headers=engineer_a_headers,
        )
        assert r.status_code == 422, f"Expected 422 for {bad_endpoint}, got {r.status_code}"

    # Valid public HTTPS push endpoint succeeds for authenticated engineer
    r_ok = await client.post(
        "/api/v1/notifications/subscribe",
        json={
            "endpoint": "https://fcm.googleapis.com/fcm/send/example-token-12345",
            "p256dh": "valid-p256dh-key",
            "auth": "valid-auth",
            "device_label": "Eng. Sara Pixel",
        },
        headers=engineer_a_headers,
    )
    assert r_ok.status_code == 201


@pytest.mark.asyncio
async def test_security_headers_and_orphaned_upload_cleanup(client, test_env, admin_headers):
    uploads_dir: Path = test_env["uploads_dir"]

    # Check X-Content-Type-Options: nosniff header
    r_health = await client.get("/health")
    assert r_health.headers.get("x-content-type-options") == "nosniff"

    # Create engineer -> gets initial SVG file
    r_create = await client.post(
        "/api/v1/engineers",
        json={"biometric_id": "BIO-CLEANUP", "full_name": "Eng. Cleanup Test", "role": "ENGINEER", "team": "Team A"},
        headers=admin_headers,
    )
    assert r_create.status_code == 201
    eng = r_create.json()
    svg_name = eng["photo_url"].removeprefix("/uploads/")
    assert (uploads_dir / svg_name).is_file()

    # Replace photo -> old SVG must be deleted, new PNG exists
    r_up = await client.post(
        f"/api/v1/engineers/{eng['id']}/photo",
        files={"file": ("avatar.png", VALID_PNG_BYTES, "image/png")},
        headers=admin_headers,
    )
    assert r_up.status_code == 200
    png_name = r_up.json()["photo_url"].removeprefix("/uploads/")
    assert not (uploads_dir / svg_name).exists()
    assert (uploads_dir / png_name).is_file()

    # Delete engineer -> uploaded PNG must be cleaned up
    r_del = await client.delete(f"/api/v1/engineers/{eng['id']}", headers=admin_headers)
    assert r_del.status_code == 204
    assert not (uploads_dir / png_name).exists()


@pytest.mark.asyncio
async def test_telemetry_retention_pruning_keeps_latest_rows(test_env):
    async with test_env["session_factory"]() as db:
        # Seeder created 20 rows; prune down to latest 5
        deleted = await prune_telemetry_readings(db, max_rows=5)
        assert deleted == 15

        # Calling again deletes 0
        deleted_again = await prune_telemetry_readings(db, max_rows=5)
        assert deleted_again == 0

        from sqlalchemy import func, select
        remaining = int((await db.execute(select(func.count(TelemetryReading.id)))).scalar() or 0)
        assert remaining == 5


@pytest.mark.asyncio
async def test_production_startup_refuses_default_jwt_or_weak_hardware_key_and_disables_demo_seed(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
):
    from sqlalchemy import func, select
    from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

    from app.config import DEFAULT_JWT_SECRET_KEY
    from app.database import create_engine_for_url, init_db
    from app.main import create_app
    from app.models import Engineer
    from app.seed import seed_database

    # 1. Default JWT_SECRET_KEY in production -> refused
    monkeypatch.setenv("UPLOADS_DIR", str(tmp_path / "uploads"))
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("JWT_SECRET_KEY", DEFAULT_JWT_SECRET_KEY)
    monkeypatch.setenv("HARDWARE_API_KEY", "prod-hardware-key-123456")
    get_settings.cache_clear()
    with pytest.raises(RuntimeError, match="JWT_SECRET_KEY"):
        create_app()

    # 2. Short JWT_SECRET_KEY (< 32 chars) in production -> refused
    monkeypatch.setenv("JWT_SECRET_KEY", "too-short-jwt-key-2026")
    get_settings.cache_clear()
    with pytest.raises(RuntimeError, match="JWT_SECRET_KEY"):
        create_app()

    # 3. Empty HARDWARE_API_KEY in production -> refused
    monkeypatch.setenv("JWT_SECRET_KEY", "a" * 48)
    monkeypatch.setenv("HARDWARE_API_KEY", "")
    get_settings.cache_clear()
    with pytest.raises(RuntimeError, match="HARDWARE_API_KEY"):
        create_app()

    # 4. Weak HARDWARE_API_KEY (< 16 chars) in production -> refused
    monkeypatch.setenv("HARDWARE_API_KEY", "short-hw-key")
    get_settings.cache_clear()
    with pytest.raises(RuntimeError, match="HARDWARE_API_KEY"):
        create_app()

    # 5. Strong production keys -> app boots cleanly and does NOT seed hardcoded demo accounts
    monkeypatch.setenv("JWT_SECRET_KEY", "prod-strong-jwt-secret-key-at-least-32-chars-2026")
    monkeypatch.setenv("HARDWARE_API_KEY", "prod-strong-hardware-key-2026")
    monkeypatch.delenv("SEED_DEMO_DATA", raising=False)
    monkeypatch.delenv("INITIAL_SUPERADMIN_PASSWORD", raising=False)
    get_settings.cache_clear()

    prod_app = create_app()
    assert prod_app is not None
    assert get_settings().should_seed_demo_data is False

    prod_db = tmp_path / "prod_empty.db"
    eng = create_engine_for_url(f"sqlite+aiosqlite:///{prod_db.as_posix()}")
    await init_db(eng)
    sf = async_sessionmaker(bind=eng, class_=AsyncSession, expire_on_commit=False)
    async with sf() as db:
        await seed_database(db)
        user_count = int((await db.execute(select(func.count(Engineer.id)))).scalar() or 0)
        assert user_count == 0

    # 6. Providing INITIAL_SUPERADMIN_PASSWORD bootstraps ONLY the initial SUPER_ADMIN (no demo accounts)
    monkeypatch.setenv("INITIAL_SUPERADMIN_PASSWORD", "ProdBootstrap#2026!")
    get_settings.cache_clear()
    async with sf() as db:
        await seed_database(db)
        users = list((await db.execute(select(Engineer))).scalars().all())
        assert len(users) == 1
        assert users[0].role == "SUPER_ADMIN"
        assert users[0].is_active is True

    await eng.dispose()


@pytest.mark.asyncio
async def test_hardware_endpoints_fail_closed_in_production(client, monkeypatch: pytest.MonkeyPatch):
    # Even if HARDWARE_API_KEY were somehow empty in production, _verify_key MUST fail closed (401)
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("JWT_SECRET_KEY", "prod-strong-jwt-secret-key-at-least-32-chars-2026")
    monkeypatch.setenv("HARDWARE_API_KEY", "")
    get_settings.cache_clear()

    for path, body in (
        ("/api/v1/hardware/heartbeat", {"panel_id": "PANEL-01"}),
        ("/api/v1/hardware/telemetry", {"panel_voltage_v": 400.0, "panel_current_a": 50.0}),
        ("/api/v1/hardware/access", {"event_type": "DOOR_CLOSED"}),
        ("/api/v1/hardware/fire-alarm", {"sensor_triggered": False}),
    ):
        resp = await client.post(path, json=body)
        assert resp.status_code == 401, f"Expected fail-closed 401 on {path}, got {resp.status_code}"

    # With a strong production key configured: missing/wrong -> 401, valid -> 200
    prod_hw_key = "prod-hardware-key-strong-2026"
    monkeypatch.setenv("HARDWARE_API_KEY", prod_hw_key)
    get_settings.cache_clear()

    assert (await client.post("/api/v1/hardware/heartbeat", json={"panel_id": "PANEL-01"})).status_code == 401
    assert (
        await client.post(
            "/api/v1/hardware/heartbeat",
            json={"panel_id": "PANEL-01"},
            headers={"X-Hardware-Key": "wrong-key-value"},
        )
    ).status_code == 401
    assert (
        await client.post(
            "/api/v1/hardware/heartbeat",
            json={"panel_id": "PANEL-01"},
            headers={"X-Hardware-Key": prod_hw_key},
        )
    ).status_code == 200


@pytest.mark.asyncio
async def test_protected_get_endpoints_require_jwt_and_public_kiosk_strips_pii(
    client,
    engineer_a_headers,
    admin_headers,
):
    # Open door & trigger+acknowledge fire so live state actually contains PII in DB
    await client.post(
        "/api/v1/hardware/access",
        json={"event_type": "DOOR_OPEN", "biometric_id": "BIO-1001", "auth_method": "FINGERPRINT"},
    )
    await client.post(
        "/api/v1/hardware/fire-alarm",
        json={"panel_id": "PANEL-01", "sensor_triggered": True, "zone": "Bay B2", "smoke_level_ppm": 410.0},
    )
    await client.post(
        "/api/v1/fire/acknowledge",
        json={"notes": "Acknowledged by admin."},
        headers=admin_headers,
    )

    # Protected GET endpoints MUST return 401 without JWT and 200 with valid JWT
    protected_paths = (
        "/api/v1/access/state",
        "/api/v1/access/logs",
        "/api/v1/maintenance/logs",
        "/api/v1/notifications",
        "/api/v1/fire/events",
        "/api/v1/engineers",
    )
    for path in protected_paths:
        r_unauth = await client.get(path)
        assert r_unauth.status_code == 401, f"Expected 401 without JWT on {path}, got {r_unauth.status_code}"

        r_auth = await client.get(path, headers=engineer_a_headers)
        assert r_auth.status_code == 200, f"Expected 200 with JWT on {path}, got {r_auth.status_code}"

    # Public /api/v1/system/snapshot works for /kiosk with sanitized non-PII data
    r_pub_snap = await client.get("/api/v1/system/snapshot")
    assert r_pub_snap.status_code == 200
    pub_snap = r_pub_snap.json()
    assert len(pub_snap["components"]) == 4
    assert pub_snap["latest_telemetry"] is not None
    assert pub_snap["access"]["door_state"] == "OPEN"
    assert pub_snap["access"]["door_open"] is True
    assert pub_snap["access"]["opened_by_name"] is None
    assert pub_snap["access"]["opened_by_engineer_id"] is None
    assert pub_snap["access"]["opened_by_photo_url"] is None
    assert pub_snap["fire_alarm"]["state"] == "ACKNOWLEDGED"
    assert pub_snap["fire_alarm"]["acknowledged_by_name"] is None
    assert pub_snap["fire_alarm"]["acknowledged_by_engineer_id"] is None
    assert pub_snap["recent_access_logs"] == []
    assert pub_snap["unread_notifications"] == 0

    import json as _json
    raw_pub = _json.dumps(pub_snap)
    assert "BIO-1001" not in raw_pub
    assert "BIO-0001" not in raw_pub
    assert "admin@varguard.local" not in raw_pub
    assert "Ahmed Hassan" not in raw_pub

    # Authenticated /api/v1/system/snapshot includes full operational details
    r_auth_snap = await client.get("/api/v1/system/snapshot", headers=admin_headers)
    assert r_auth_snap.status_code == 200
    auth_snap = r_auth_snap.json()
    assert auth_snap["access"]["opened_by_name"] == "Eng. Ahmed Hassan"
    assert auth_snap["fire_alarm"]["acknowledged_by_name"] == "Eng. Ahmed Hassan"
    assert len(auth_snap["recent_access_logs"]) >= 1

    # Public /api/v1/fire/state strips personal names, authenticated includes them
    r_pub_fire = await client.get("/api/v1/fire/state")
    assert r_pub_fire.status_code == 200
    assert r_pub_fire.json()["state"] == "ACKNOWLEDGED"
    assert r_pub_fire.json()["acknowledged_by_name"] is None

    r_auth_fire = await client.get("/api/v1/fire/state", headers=admin_headers)
    assert r_auth_fire.status_code == 200
    assert r_auth_fire.json()["acknowledged_by_name"] == "Eng. Ahmed Hassan"


@pytest.mark.asyncio
async def test_websocket_live_sanitizes_unauthenticated_and_serves_full_authenticated(
    client,
    test_env,
    admin_headers,
    monkeypatch: pytest.MonkeyPatch,
):
    import json as _json
    from starlette.testclient import TestClient
    from starlette.websockets import WebSocketDisconnect

    # Seed live PII into AccessState & FireAlarmState
    await client.post(
        "/api/v1/hardware/access",
        json={"event_type": "DOOR_OPEN", "biometric_id": "BIO-1001", "auth_method": "FINGERPRINT"},
    )
    await client.post(
        "/api/v1/hardware/fire-alarm",
        json={"panel_id": "PANEL-01", "sensor_triggered": True, "zone": "Bay B2", "smoke_level_ppm": 390.0},
    )
    await client.post(
        "/api/v1/fire/acknowledge",
        json={"notes": "Silenced."},
        headers=admin_headers,
    )

    token = admin_headers["Authorization"].removeprefix("Bearer ").strip()

    with TestClient(test_env["app"]) as sync_client:
        # 1. Unauthenticated /ws/live -> sanitized kiosk snapshot (telemetry + fire + door, zero PII)
        with sync_client.websocket_connect("/ws/live") as ws_public:
            msg = ws_public.receive_json()
            assert msg["event"] == "snapshot"
            snap = msg["data"]
            assert len(snap["components"]) == 4
            assert snap["latest_telemetry"] is not None
            assert snap["fire_alarm"]["state"] == "ACKNOWLEDGED"
            assert snap["fire_alarm"]["acknowledged_by_name"] is None
            assert snap["access"]["door_state"] == "OPEN"
            assert snap["access"]["door_open"] is True
            assert snap["access"]["opened_by_name"] is None
            assert snap["recent_access_logs"] == []

            serialized = _json.dumps(snap)
            assert "biometric_id" not in serialized
            assert "email" not in serialized
            assert "BIO-1001" not in serialized
            assert "Ahmed Hassan" not in serialized

        # 2. Authenticated /ws/live?token=<jwt> -> full snapshot including engineer names & access logs
        with sync_client.websocket_connect(f"/ws/live?token={token}") as ws_auth:
            msg_auth = ws_auth.receive_json()
            assert msg_auth["event"] == "snapshot"
            auth_snap = msg_auth["data"]
            assert auth_snap["access"]["opened_by_name"] == "Eng. Ahmed Hassan"
            assert auth_snap["fire_alarm"]["acknowledged_by_name"] == "Eng. Ahmed Hassan"
            assert len(auth_snap["recent_access_logs"]) >= 1

        # 3. WS_REQUIRE_AUTH=true rejects unauthenticated connections cleanly
        monkeypatch.setenv("WS_REQUIRE_AUTH", "true")
        get_settings.cache_clear()
        with pytest.raises((WebSocketDisconnect, Exception)):
            with sync_client.websocket_connect("/ws/live") as ws_blocked:
                ws_blocked.receive_json()

        # Authenticated connection still succeeds when WS_REQUIRE_AUTH=true
        with sync_client.websocket_connect(f"/ws/live?token={token}") as ws_allowed:
            msg_allowed = ws_allowed.receive_json()
            assert msg_allowed["event"] == "snapshot"


@pytest.mark.asyncio
async def test_login_rate_limiting_returns_429_with_retry_after(client, monkeypatch: pytest.MonkeyPatch):
    from app.routers.auth import login_rate_limiter

    monkeypatch.setenv("LOGIN_RATE_LIMIT_MAX_ATTEMPTS", "5")
    monkeypatch.setenv("LOGIN_RATE_LIMIT_WINDOW_SECONDS", "60")
    get_settings.cache_clear()
    login_rate_limiter.reset()

    for attempt in range(5):
        resp = await client.post(
            "/api/v1/auth/login",
            json={"identifier": "BIO-1001", "password": f"WrongPass-{attempt}!"},
        )
        assert resp.status_code == 401, f"Attempt {attempt + 1} expected 401, got {resp.status_code}"

    # 6th attempt from same IP MUST return 429 Too Many Requests with Retry-After header
    r_limited = await client.post(
        "/api/v1/auth/login",
        json={"identifier": "BIO-1001", "password": "Admin@2026!"},
    )
    assert r_limited.status_code == 429
    assert "retry-after" in {k.lower() for k in r_limited.headers.keys()}
    assert int(r_limited.headers["Retry-After"]) >= 1


@pytest.mark.asyncio
async def test_proxy_safe_rate_limiter_pair_ip_cap_reset_and_memory_cap(
    client,
    monkeypatch: pytest.MonkeyPatch,
):
    from starlette.requests import Request
    from app.routers.auth import LoginRateLimiter, _extract_client_ip, login_rate_limiter

    def _make_req(peer_host: str, headers: dict[str, str] | None = None) -> Request:
        raw_headers = [(k.lower().encode(), v.encode()) for k, v in (headers or {}).items()]
        scope = {
            "type": "http",
            "method": "POST",
            "path": "/api/v1/auth/login",
            "headers": raw_headers,
            "client": (peer_host, 12345),
        }
        return Request(scope)

    # Loopback trusts CF-Connecting-IP (preferred) or first X-Forwarded-For IP
    assert _extract_client_ip(
        _make_req("127.0.0.1", {"CF-Connecting-IP": "198.51.100.10", "X-Forwarded-For": "203.0.113.5, 10.0.0.1"})
    ) == "198.51.100.10"
    assert _extract_client_ip(
        _make_req("::1", {"X-Forwarded-For": "203.0.113.7, 10.0.0.2"})
    ) == "203.0.113.7"
    # Non-loopback peer CANNOT spoof proxy headers
    assert _extract_client_ip(
        _make_req("192.168.1.50", {"CF-Connecting-IP": "198.51.100.10", "X-Forwarded-For": "203.0.113.5"})
    ) == "192.168.1.50"

    # End-to-end: Cloudflare Tunnel users with different CF-Connecting-IPs don't lock each other out
    monkeypatch.setenv("LOGIN_RATE_LIMIT_MAX_ATTEMPTS", "2")
    monkeypatch.setenv("LOGIN_RATE_LIMIT_WINDOW_SECONDS", "60")
    get_settings.cache_clear()
    login_rate_limiter.reset()

    for _ in range(2):
        r = await client.post(
            "/api/v1/auth/login",
            json={"identifier": "BIO-1001", "password": "BadPassword!"},
            headers={"CF-Connecting-IP": "198.51.100.21"},
        )
        assert r.status_code == 401

    # Same CF IP + same identifier is locked out (429)
    assert (
        await client.post(
            "/api/v1/auth/login",
            json={"identifier": "BIO-1001", "password": "Admin@2026!"},
            headers={"CF-Connecting-IP": "198.51.100.21"},
        )
    ).status_code == 429

    # Different CF IP can still log in cleanly!
    r_other_cf = await client.post(
        "/api/v1/auth/login",
        json={"identifier": "BIO-1001", "password": "Admin@2026!"},
        headers={"CF-Connecting-IP": "198.51.100.22"},
    )
    assert r_other_cf.status_code == 200

    # End-to-end: X-Forwarded-For isolation behind loopback proxy (attacker 429 does NOT block another engineer IP)
    for _ in range(2):
        r_xff_bad = await client.post(
            "/api/v1/auth/login",
            json={"identifier": "BIO-1001", "password": "BadPassword!"},
            headers={"X-Forwarded-For": "203.0.113.50, 10.0.0.1"},
        )
        assert r_xff_bad.status_code == 401
    assert (
        await client.post(
            "/api/v1/auth/login",
            json={"identifier": "BIO-1001", "password": "Admin@2026!"},
            headers={"X-Forwarded-For": "203.0.113.50, 10.0.0.1"},
        )
    ).status_code == 429
    r_xff_other = await client.post(
        "/api/v1/auth/login",
        json={"identifier": "BIO-1001", "password": "Admin@2026!"},
        headers={"X-Forwarded-For": "203.0.113.51, 10.0.0.1"},
    )
    assert r_xff_other.status_code == 200

    # Successful login clears (client_ip, identifier) failure bucket
    r_one_fail = await client.post(
        "/api/v1/auth/login",
        json={"identifier": "BIO-1002", "password": "Wrong!"},
        headers={"CF-Connecting-IP": "198.51.100.30"},
    )
    assert r_one_fail.status_code == 401
    r_ok = await client.post(
        "/api/v1/auth/login",
        json={"identifier": "BIO-1002", "password": "Engineer@2026!"},
        headers={"CF-Connecting-IP": "198.51.100.30"},
    )
    assert r_ok.status_code == 200
    # After clearing, another single failure does NOT trigger the 2-attempt cap
    r_after_clear = await client.post(
        "/api/v1/auth/login",
        json={"identifier": "BIO-1002", "password": "WrongAgain!"},
        headers={"CF-Connecting-IP": "198.51.100.30"},
    )
    assert r_after_clear.status_code == 401

    # Credential spraying across different accounts hits the higher per-IP cap (max_attempts * 3 = 6)
    spray_ip = "198.51.100.40"
    for idx in range(6):
        r_spray = await client.post(
            "/api/v1/auth/login",
            json={"identifier": f"spray-{idx}@varguard.local", "password": "Wrong!"},
            headers={"CF-Connecting-IP": spray_ip},
        )
        assert r_spray.status_code == 401
    r_spray_blocked = await client.post(
        "/api/v1/auth/login",
        json={"identifier": "BIO-1001", "password": "Admin@2026!"},
        headers={"CF-Connecting-IP": spray_ip},
    )
    assert r_spray_blocked.status_code == 429

    # Memory cap eviction
    bounded = LoginRateLimiter(max_keys=5)
    for i in range(20):
        bounded.record_failure(f"198.51.100.{i + 1}", f"user-{i}", now=1000.0 + i)
    assert len(bounded._pair_failures) <= 5
    assert len(bounded._ip_failures) <= 5


@pytest.mark.asyncio
async def test_password_change_and_admin_reset_invalidate_old_jwts_and_return_fresh_token(
    client,
    test_env,
    super_admin_headers,
):
    from app.models import Engineer
    from tests.conftest import login_and_get_headers

    old_headers = await login_and_get_headers(client, "BIO-1002", "Engineer@2026!")
    me_before = await client.get("/api/v1/auth/me", headers=old_headers)
    assert me_before.status_code == 200
    eng_id = me_before.json()["id"]

    async with test_env["session_factory"]() as db:
        eng_before = await db.get(Engineer, eng_id)
        assert eng_before is not None
        tv_initial = int(eng_before.token_version)

    # Self-service password change increments token_version, returns fresh access_token,
    # and invalidates old token immediately (401)
    r_chg = await client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "Engineer@2026!", "new_password": "RotatedPass@2026!"},
        headers=old_headers,
    )
    assert r_chg.status_code == 200
    body = r_chg.json()
    assert body["status"] == "ok"
    assert body["access_token"]
    fresh_headers = {"Authorization": f"Bearer {body['access_token']}"}

    async with test_env["session_factory"]() as db:
        eng_after_chg = await db.get(Engineer, eng_id)
        assert eng_after_chg is not None
        assert int(eng_after_chg.token_version) == tv_initial + 1

    assert (await client.get("/api/v1/auth/me", headers=old_headers)).status_code == 401
    assert (await client.get("/api/v1/auth/me", headers=fresh_headers)).status_code == 200

    # Admin password reset increments token_version again and invalidates the fresh token immediately
    r_reset = await client.patch(
        f"/api/v1/engineers/{eng_id}",
        json={"password": "AdminReset@2026!"},
        headers=super_admin_headers,
    )
    assert r_reset.status_code == 200

    async with test_env["session_factory"]() as db:
        eng_after_reset = await db.get(Engineer, eng_id)
        assert eng_after_reset is not None
        assert int(eng_after_reset.token_version) == tv_initial + 2

    assert (await client.get("/api/v1/auth/me", headers=fresh_headers)).status_code == 401


@pytest.mark.asyncio
async def test_ws_instant_revocation_and_strict_explicit_token_rejection(
    client,
    test_env,
    super_admin_headers,
):
    from starlette.testclient import TestClient
    from starlette.websockets import WebSocketDisconnect
    from app.ws.manager import ConnectionManager
    from tests.conftest import login_and_get_headers

    # 1. Unit test ConnectionManager.disconnect_user closes only target user's sockets with 4401
    closed_events: list[tuple[str, int, str]] = []

    class TrackedSocket:
        def __init__(self, label: str) -> None:
            self.label = label

        async def accept(self) -> None:
            pass

        async def close(self, code: int = 1000, reason: str = "") -> None:
            closed_events.append((self.label, code, reason))

    mgr = ConnectionManager()
    s_user1 = TrackedSocket("u1")
    s_user2 = TrackedSocket("u2")
    s_kiosk = TrackedSocket("kiosk")
    await mgr.connect(s_user1, authenticated=True, user_id=10)  # type: ignore[arg-type]
    await mgr.connect(s_user2, authenticated=True, user_id=20)  # type: ignore[arg-type]
    await mgr.connect(s_kiosk, authenticated=False)  # type: ignore[arg-type]

    closed_count = await mgr.disconnect_user(10, reason="Deactivated")
    assert closed_count == 1
    assert closed_events == [("u1", 4401, "Deactivated")]
    assert mgr.active_count == 2

    # 2. Explicit invalid/empty/revoked tokens on /ws/live MUST be rejected with 4401 (no silent downgrade)
    eng_headers = await login_and_get_headers(client, "BIO-1004", "Engineer@2026!")
    eng_token = eng_headers["Authorization"].removeprefix("Bearer ").strip()
    eng_id = (await client.get("/api/v1/auth/me", headers=eng_headers)).json()["id"]

    with TestClient(test_env["app"]) as sync_client:
        for bad_url, hdrs in (
            ("/ws/live?token=not-a-valid-jwt", {}),
            ("/ws/live?token=", {}),
            ("/ws/live", {"Authorization": "Bearer tampered.jwt.token"}),
        ):
            with pytest.raises(WebSocketDisconnect) as exc_info:
                with sync_client.websocket_connect(bad_url, headers=hdrs) as ws:
                    ws.receive_json()
            assert exc_info.value.code == 4401

        # Password-change revoked JWT (stale token_version) MUST be rejected with 4401 (no silent downgrade)
        r_pw = await client.post(
            "/api/v1/auth/change-password",
            json={"current_password": "Engineer@2026!", "new_password": "WsRotated@2026!"},
            headers=eng_headers,
        )
        assert r_pw.status_code == 200
        fresh_eng_token = r_pw.json()["access_token"]

        with pytest.raises(WebSocketDisconnect) as exc_revoked:
            with sync_client.websocket_connect(f"/ws/live?token={eng_token}") as ws:
                ws.receive_json()
        assert exc_revoked.value.code == 4401

        # Fresh token after password change connects cleanly
        with sync_client.websocket_connect(f"/ws/live?token={fresh_eng_token}") as ws_fresh:
            assert ws_fresh.receive_json()["event"] == "snapshot"

        # Deactivate engineer -> fresh token is rejected on /ws/live with 4401
        r_deact = await client.patch(
            f"/api/v1/engineers/{eng_id}",
            json={"is_active": False},
            headers=super_admin_headers,
        )
        assert r_deact.status_code == 200

        with pytest.raises(WebSocketDisconnect) as exc_deact:
            with sync_client.websocket_connect(f"/ws/live?token={fresh_eng_token}") as ws:
                ws.receive_json()
        assert exc_deact.value.code == 4401

        # Truly anonymous /ws/live still works as sanitized public kiosk
        with sync_client.websocket_connect("/ws/live") as ws_kiosk:
            msg = ws_kiosk.receive_json()
            assert msg["event"] == "snapshot"


@pytest.mark.asyncio
async def test_biometric_id_masking_and_opaque_seed_avatars(
    client,
    super_admin_headers,
    admin_headers,
    engineer_a_headers,
):
    # Trigger an access event so both AccessLog and Notification contain biometric_id in DB
    r_open = await client.post(
        "/api/v1/hardware/access",
        json={"event_type": "DOOR_OPEN", "biometric_id": "BIO-1001", "auth_method": "FINGERPRINT"},
    )
    assert r_open.status_code == 200

    # ENGINEER sees masked biometric_id (None) in access logs & stripped from notification metadata
    eng_logs = (await client.get("/api/v1/access/logs", headers=engineer_a_headers)).json()
    assert len(eng_logs) >= 1
    assert all(log["biometric_id"] is None for log in eng_logs)

    eng_notifs = (await client.get("/api/v1/notifications", headers=engineer_a_headers)).json()
    assert len(eng_notifs) >= 1
    assert all("biometric_id" not in (n.get("metadata") or {}) for n in eng_notifs)

    # ADMIN & SUPER_ADMIN still see full biometric_id
    for hdrs in (admin_headers, super_admin_headers):
        adm_logs = (await client.get("/api/v1/access/logs", headers=hdrs)).json()
        assert any(log["biometric_id"] == "BIO-1001" for log in adm_logs)
        adm_notifs = (await client.get("/api/v1/notifications?category=ACCESS", headers=hdrs)).json()
        assert any((n.get("metadata") or {}).get("biometric_id") == "BIO-1001" for n in adm_notifs)

    # Seeded avatars must be opaque (no predictable role/name slugs like khaled_superadmin)
    all_users = (await client.get("/api/v1/engineers", headers=super_admin_headers)).json()
    for user in all_users:
        url = (user["photo_url"] or "").lower()
        assert url.startswith("/uploads/avatar_")
        for forbidden_slug in ("superadmin", "khaled", "ahmed_hassan", "sara_almansoor", "bootstrap"):
            assert forbidden_slug not in url, f"Predictable avatar slug leaked: {url}"


@pytest.mark.asyncio
async def test_fire_reset_attribution_readonly_maintenance_get_headers_and_concurrent_telemetry(
    client,
    test_env,
    super_admin_headers,
    admin_headers,
):
    import asyncio
    from datetime import timedelta
    from sqlalchemy import func, select
    from app.models import Component, MaintenanceSchedule, Notification, utcnow
    from app.schemas import ComponentTelemetryItem, TelemetryPayload
    from app.services.telemetry import process_telemetry

    # 1. Security headers check
    r_health = await client.get("/health")
    assert r_health.headers.get("x-content-type-options") == "nosniff"
    assert r_health.headers.get("referrer-policy") == "no-referrer"
    assert r_health.headers.get("x-frame-options") == "DENY"

    # 2. Fire reset ALWAYS attributes current_user (ignores spoofed engineer_id)
    users = (await client.get("/api/v1/engineers", headers=super_admin_headers)).json()
    super_admin = next(u for u in users if u["biometric_id"] == "BIO-0001")

    await client.post(
        "/api/v1/hardware/fire-alarm",
        json={"panel_id": "PANEL-01", "sensor_triggered": True, "zone": "Bay A1", "smoke_level_ppm": 420.0},
    )
    await client.post(
        "/api/v1/fire/acknowledge",
        json={"notes": "Acknowledged."},
        headers=admin_headers,
    )
    await client.post(
        "/api/v1/hardware/fire-alarm",
        json={"panel_id": "PANEL-01", "sensor_triggered": False, "smoke_level_ppm": 0.0},
    )
    # Admin attempts to attribute reset to SUPER_ADMIN's id -> must still attribute to Admin!
    r_reset = await client.post(
        "/api/v1/fire/reset",
        json={
            "engineer_id": super_admin["id"],
            "notes": "Verified safe by admin.",
            "confirm_safe": True,
        },
        headers=admin_headers,
    )
    assert r_reset.status_code == 200
    assert r_reset.json()["last_reset_by_name"] == "Eng. Ahmed Hassan"
    events = (await client.get("/api/v1/fire/events", headers=admin_headers)).json()
    reset_event = next(e for e in events if e["action"] == "RESET")
    assert reset_event["engineer_name"] == "Eng. Ahmed Hassan"

    # 3. GET /api/v1/maintenance/schedule is strictly read-only (no DB mutation or notification emit)
    async with test_env["session_factory"]() as db:
        sched = await db.get(MaintenanceSchedule, 1)
        assert sched is not None
        sched.next_due_at = utcnow() - timedelta(days=2)
        sched.status = "OK"
        sched.reminder_sent_for_cycle = False
        await db.commit()
        notif_count_before = int((await db.execute(select(func.count(Notification.id)))).scalar() or 0)

    r_sched = await client.get("/api/v1/maintenance/schedule")
    assert r_sched.status_code == 200
    assert r_sched.json()["status"] == "OVERDUE"

    async with test_env["session_factory"]() as db:
        sched_after = await db.get(MaintenanceSchedule, 1)
        assert sched_after is not None
        assert sched_after.status == "OK"
        assert sched_after.reminder_sent_for_cycle is False
        notif_count_after = int((await db.execute(select(func.count(Notification.id)))).scalar() or 0)
        assert notif_count_after == notif_count_before

    # 4. Concurrent telemetry ingestion never loses SoH updates
    await client.patch(
        "/api/v1/simulator/settings",
        json={"time_lapse_multiplier": 36000.0},
        headers=admin_headers,
    )
    async with test_env["session_factory"]() as db:
        cap1_before = (
            await db.execute(select(Component).where(Component.code == "CAP-01"))
        ).scalar_one()
        consumed_before = cap1_before.consumed_life_hours

    async def _send_one():
        async with test_env["session_factory"]() as session:
            await process_telemetry(
                session,
                TelemetryPayload(
                    panel_id="PANEL-01",
                    source="concurrency-test",
                    sample_interval_seconds=1.0,
                    panel_voltage_v=440.0,
                    panel_current_a=32.8,
                    components=[
                        ComponentTelemetryItem(
                            component_code="CAP-01",
                            voltage_v=440.0,
                            current_a=32.8,
                            temperature_c=45.0,
                            thd_voltage_pct=2.0,
                            is_energized=True,
                        )
                    ],
                ),
            )

    await asyncio.gather(*(_send_one() for _ in range(10)))

    async with test_env["session_factory"]() as db:
        cap1_after = (
            await db.execute(select(Component).where(Component.code == "CAP-01"))
        ).scalar_one()
        delta_consumed = cap1_after.consumed_life_hours - consumed_before
        # 10 frames * 1s * 36000x / 3600 = 100.0 hours at nominal AF=1.0 (zero lost updates!)
        assert abs(delta_consumed - 100.0) < 0.5, f"Lost telemetry SoH updates: delta={delta_consumed}"


@pytest.mark.asyncio
async def test_production_biometric_roster_requires_admin_role(
    client,
    super_admin_headers,
    admin_headers,
    engineer_a_headers,
    monkeypatch: pytest.MonkeyPatch,
):
    monkeypatch.setenv("APP_ENV", "production")
    get_settings.cache_clear()

    r_anon = await client.get("/api/v1/simulator/biometric-roster")
    assert r_anon.status_code == 401

    r_eng = await client.get("/api/v1/simulator/biometric-roster", headers=engineer_a_headers)
    assert r_eng.status_code == 403

    r_admin = await client.get("/api/v1/simulator/biometric-roster", headers=admin_headers)
    assert r_admin.status_code == 200
    assert len(r_admin.json()) >= 1

    r_super = await client.get("/api/v1/simulator/biometric-roster", headers=super_admin_headers)
    assert r_super.status_code == 200
    assert len(r_super.json()) >= 1


@pytest.mark.asyncio
async def test_ws_notification_broadcast_strips_biometric_id_for_engineer():
    from app.security import ROLE_ADMIN, ROLE_ENGINEER, ROLE_SUPER_ADMIN
    from app.ws.manager import ConnectionManager

    class CaptureSocket:
        def __init__(self) -> None:
            self.messages: list[dict] = []

        async def accept(self) -> None:
            pass

        async def send_json(self, payload: dict) -> None:
            self.messages.append(payload)

    mgr = ConnectionManager()
    ws_eng = CaptureSocket()
    ws_admin = CaptureSocket()
    ws_super = CaptureSocket()
    ws_public = CaptureSocket()

    await mgr.connect(ws_eng, authenticated=True, user_id=2, role=ROLE_ENGINEER)  # type: ignore[arg-type]
    await mgr.connect(ws_admin, authenticated=True, user_id=1, role=ROLE_ADMIN)  # type: ignore[arg-type]
    await mgr.connect(ws_super, authenticated=True, user_id=0, role=ROLE_SUPER_ADMIN)  # type: ignore[arg-type]
    await mgr.connect(ws_public, authenticated=False)  # type: ignore[arg-type]

    await mgr.broadcast(
        "notification",
        {
            "id": 99,
            "category": "ACCESS",
            "severity": "INFO",
            "title": "Door Opened",
            "message": "Authorized access",
            "metadata": {"biometric_id": "BIO-1001", "auth_method": "FINGERPRINT"},
            "is_read": False,
        },
    )

    assert len(ws_public.messages) == 0
    assert len(ws_eng.messages) == 1
    assert "biometric_id" not in ws_eng.messages[0]["data"]["metadata"]
    assert ws_eng.messages[0]["data"]["metadata"]["auth_method"] == "FINGERPRINT"

    assert len(ws_admin.messages) == 1
    assert ws_admin.messages[0]["data"]["metadata"]["biometric_id"] == "BIO-1001"
    assert len(ws_super.messages) == 1
    assert ws_super.messages[0]["data"]["metadata"]["biometric_id"] == "BIO-1001"
