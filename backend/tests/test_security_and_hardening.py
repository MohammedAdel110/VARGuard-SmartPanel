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

    state_before = (await client.get("/api/v1/access/state")).json()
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

    state_after_photo = (await client.get("/api/v1/access/state")).json()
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

    state_after_patch = (await client.get("/api/v1/access/state")).json()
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
