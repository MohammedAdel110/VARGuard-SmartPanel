"""Comprehensive tests for Unified JWT Login, Strict RBAC, Team Filtering, Self-Service Profile & SQLite Migration."""

from __future__ import annotations

import os
from pathlib import Path
import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.config import Settings, get_settings
from app.database import create_engine_for_url, init_db
from app.security import decode_access_token
from app.seed import seed_database
from tests.conftest import login_and_get_headers

VALID_PNG_BYTES = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc`\x00\x00\x00\x02\x00\x01"
    b"\xe2!\xbc3\x00\x00\x00\x00IEND\xaeB`\x82"
)


@pytest.mark.asyncio
async def test_unified_login_by_email_and_biometric_id_and_never_exposes_password_hash(client, super_admin_headers):
    # Login via biometric_id
    r_bio = await client.post(
        "/api/v1/auth/login",
        json={"identifier": "BIO-0001", "password": "SuperAdmin@2026!"},
    )
    assert r_bio.status_code == 200
    body = r_bio.json()
    assert body["token_type"] == "bearer"
    assert body["access_token"]
    assert body["user"]["biometric_id"] == "BIO-0001"
    assert body["user"]["role"] == "SUPER_ADMIN"
    assert body["user"]["team"] == "Core Operations"
    assert "password_hash" not in body["user"]

    # Login via email (case-insensitive)
    r_email = await client.post(
        "/api/v1/auth/login",
        json={"identifier": "ADMIN@VARGUARD.LOCAL", "password": "Admin@2026!"},
    )
    assert r_email.status_code == 200
    assert r_email.json()["user"]["biometric_id"] == "BIO-1001"
    assert r_email.json()["user"]["role"] == "ADMIN"
    assert "password_hash" not in r_email.json()["user"]

    # Wrong password -> 401
    r_bad = await client.post(
        "/api/v1/auth/login",
        json={"identifier": "BIO-1001", "password": "WrongPassword!"},
    )
    assert r_bad.status_code == 401

    # /auth/me works with Bearer token and never leaks password_hash
    r_me = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {r_email.json()['access_token']}"})
    assert r_me.status_code == 200
    assert r_me.json()["biometric_id"] == "BIO-1001"
    assert "password_hash" not in r_me.json()

    # /auth/me without token -> 401
    r_me_unauth = await client.get("/api/v1/auth/me")
    assert r_me_unauth.status_code == 401

    # Deactivate BIO-1004 -> login returns 403
    all_users = (await client.get("/api/v1/engineers", headers=super_admin_headers)).json()
    assert all("password_hash" not in u for u in all_users)
    youssef = next(u for u in all_users if u["biometric_id"] == "BIO-1004")
    r_deact = await client.patch(
        f"/api/v1/engineers/{youssef['id']}",
        json={"is_active": False},
        headers=super_admin_headers,
    )
    assert r_deact.status_code == 200

    r_inactive_login = await client.post(
        "/api/v1/auth/login",
        json={"identifier": "BIO-1004", "password": "Engineer@2026!"},
    )
    assert r_inactive_login.status_code == 403


@pytest.mark.asyncio
async def test_team_scoped_engineer_visibility_vs_admin_global_visibility(
    client,
    super_admin_headers,
    admin_headers,
    engineer_a_headers,
    engineer_b_headers,
):
    # Unauthenticated GET /engineers -> 401
    assert (await client.get("/api/v1/engineers")).status_code == 401

    # SUPER_ADMIN & ADMIN see all 5 seeded users across all teams
    sa_list = (await client.get("/api/v1/engineers", headers=super_admin_headers)).json()
    adm_list = (await client.get("/api/v1/engineers", headers=admin_headers)).json()
    assert len(sa_list) == 5
    assert len(adm_list) == 5
    assert {u["biometric_id"] for u in sa_list} == {"BIO-0001", "BIO-1001", "BIO-1002", "BIO-1003", "BIO-1004"}

    # Team A ENGINEER (BIO-1002) sees ONLY Team A members (BIO-1001, BIO-1002, BIO-1003)
    eng_a_list = (await client.get("/api/v1/engineers", headers=engineer_a_headers)).json()
    assert {u["biometric_id"] for u in eng_a_list} == {"BIO-1001", "BIO-1002", "BIO-1003"}
    assert all(u["team"] == "Team A" for u in eng_a_list)

    # Team B ENGINEER (BIO-1004) sees ONLY Team B members (BIO-1004)
    eng_b_list = (await client.get("/api/v1/engineers", headers=engineer_b_headers)).json()
    assert {u["biometric_id"] for u in eng_b_list} == {"BIO-1004"}

    # Team A ENGINEER trying to fetch Team B engineer by ID -> 403
    youssef = next(u for u in sa_list if u["biometric_id"] == "BIO-1004")
    r_cross = await client.get(f"/api/v1/engineers/{youssef['id']}", headers=engineer_a_headers)
    assert r_cross.status_code == 403


@pytest.mark.asyncio
async def test_role_hierarchy_enforcement_on_user_mutations(
    client,
    super_admin_headers,
    admin_headers,
    engineer_a_headers,
):
    users = (await client.get("/api/v1/engineers", headers=super_admin_headers)).json()
    super_admin = next(u for u in users if u["biometric_id"] == "BIO-0001")
    admin_user = next(u for u in users if u["biometric_id"] == "BIO-1001")
    eng_user = next(u for u in users if u["biometric_id"] == "BIO-1003")

    # 1. ENGINEER cannot create, patch, upload photo for others, or delete -> 403
    assert (
        await client.post(
            "/api/v1/engineers",
            json={"biometric_id": "BIO-9100", "full_name": "Unauthorized New", "role": "ENGINEER", "team": "Team A"},
            headers=engineer_a_headers,
        )
    ).status_code == 403
    assert (
        await client.patch(
            f"/api/v1/engineers/{eng_user['id']}",
            json={"team": "Team B"},
            headers=engineer_a_headers,
        )
    ).status_code == 403
    assert (
        await client.post(
            f"/api/v1/engineers/{eng_user['id']}/photo",
            files={"file": ("p.png", VALID_PNG_BYTES, "image/png")},
            headers=engineer_a_headers,
        )
    ).status_code == 403
    assert (
        await client.delete(f"/api/v1/engineers/{eng_user['id']}", headers=engineer_a_headers)
    ).status_code == 403

    # 2. ADMIN can create ENGINEER, but CANNOT create ADMIN or SUPER_ADMIN -> 403
    r_admin_create_eng = await client.post(
        "/api/v1/engineers",
        json={
            "biometric_id": "BIO-2010",
            "full_name": "Eng. Team B Recruit",
            "role": "ENGINEER",
            "team": "Team B",
            "password": "NewEng@2026!",
        },
        headers=admin_headers,
    )
    assert r_admin_create_eng.status_code == 201
    created_eng_id = r_admin_create_eng.json()["id"]

    for forbidden_role in ("ADMIN", "SUPER_ADMIN"):
        r_forbid = await client.post(
            "/api/v1/engineers",
            json={
                "biometric_id": f"BIO-FORB-{forbidden_role}",
                "full_name": "Should Fail",
                "role": forbidden_role,
                "team": "Team A",
                "password": "NewEng@2026!",
            },
            headers=admin_headers,
        )
        assert r_forbid.status_code == 403

    # ADMIN can patch/photo/delete an ENGINEER target, but CANNOT promote to ADMIN
    r_admin_promote = await client.patch(
        f"/api/v1/engineers/{created_eng_id}",
        json={"role": "ADMIN"},
        headers=admin_headers,
    )
    assert r_admin_promote.status_code == 403

    r_admin_edit_eng = await client.patch(
        f"/api/v1/engineers/{created_eng_id}",
        json={"team": "Team A"},
        headers=admin_headers,
    )
    assert r_admin_edit_eng.status_code == 200
    assert r_admin_edit_eng.json()["team"] == "Team A"

    # ADMIN CANNOT patch/photo/delete an ADMIN or SUPER_ADMIN target -> 403
    for protected_target in (admin_user, super_admin):
        assert (
            await client.patch(
                f"/api/v1/engineers/{protected_target['id']}",
                json={"full_name": "Tampered"},
                headers=admin_headers,
            )
        ).status_code == 403
        assert (
            await client.post(
                f"/api/v1/engineers/{protected_target['id']}/photo",
                files={"file": ("p.png", VALID_PNG_BYTES, "image/png")},
                headers=admin_headers,
            )
        ).status_code == 403
        assert (
            await client.delete(f"/api/v1/engineers/{protected_target['id']}", headers=admin_headers)
        ).status_code == 403

    # ADMIN can delete ENGINEER
    assert (
        await client.delete(f"/api/v1/engineers/{created_eng_id}", headers=admin_headers)
    ).status_code == 204

    # 3. SUPER_ADMIN can create another ADMIN and SUPER_ADMIN, and cannot delete/demote last SUPER_ADMIN
    assert (
        await client.delete(f"/api/v1/engineers/{super_admin['id']}", headers=super_admin_headers)
    ).status_code == 409
    assert (
        await client.patch(
            f"/api/v1/engineers/{super_admin['id']}",
            json={"role": "ADMIN"},
            headers=super_admin_headers,
        )
    ).status_code == 409

    r_sa_create_admin = await client.post(
        "/api/v1/engineers",
        json={
            "biometric_id": "BIO-3001",
            "full_name": "Eng. Second Admin",
            "role": "ADMIN",
            "team": "Team B",
            "email": "admin2@varguard.local",
            "password": "Admin2@2026!",
        },
        headers=super_admin_headers,
    )
    assert r_sa_create_admin.status_code == 201
    assert r_sa_create_admin.json()["role"] == "ADMIN"
    assert r_sa_create_admin.json()["is_admin"] is True


@pytest.mark.asyncio
async def test_self_service_profile_updates_and_core_field_rejection(client, engineer_a_headers, test_env):
    uploads_dir: Path = test_env["uploads_dir"]

    # 1. Updating own phone succeeds
    r_phone = await client.patch(
        "/api/v1/profile/me",
        json={"phone": "+20 111 999 8888"},
        headers=engineer_a_headers,
    )
    assert r_phone.status_code == 200
    assert r_phone.json()["phone"] == "+20 111 999 8888"
    old_photo = r_phone.json()["photo_url"]

    # 2. Attempting to mutate ANY core field via PATCH /profile/me -> 403 Forbidden
    for forbidden_payload in (
        {"full_name": "Hacked Name"},
        {"role": "SUPER_ADMIN"},
        {"team": "Core Operations"},
        {"department": "Executive"},
        {"biometric_id": "BIO-0001"},
        {"email": "hacked@varguard.local"},
        {"is_active": False},
        {"is_admin": True},
        {"phone": "+20 100 000 0000", "role": "ADMIN"},
    ):
        r_forbid = await client.patch(
            "/api/v1/profile/me",
            json=forbidden_payload,
            headers=engineer_a_headers,
        )
        assert r_forbid.status_code == 403, f"Expected 403 for {forbidden_payload}, got {r_forbid.status_code}"

    # 3. Self-service photo upload succeeds and cleans up previous avatar
    r_photo = await client.post(
        "/api/v1/profile/me/photo",
        files={"file": ("me.png", VALID_PNG_BYTES, "image/png")},
        headers=engineer_a_headers,
    )
    assert r_photo.status_code == 200
    new_photo = r_photo.json()["photo_url"]
    assert new_photo != old_photo
    assert new_photo.endswith(".png")
    assert (uploads_dir / new_photo.removeprefix("/uploads/")).is_file()

    # 4. Change password: wrong current_password -> 400; valid -> 200 and new login succeeds
    r_bad_pw = await client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "WrongOldPassword", "new_password": "NewSecure@2026!"},
        headers=engineer_a_headers,
    )
    assert r_bad_pw.status_code == 400

    r_ok_pw = await client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "Engineer@2026!", "new_password": "NewSecure@2026!"},
        headers=engineer_a_headers,
    )
    assert r_ok_pw.status_code == 200

    # Old password rejected, new password accepted
    assert (
        await client.post(
            "/api/v1/auth/login",
            json={"identifier": "BIO-1002", "password": "Engineer@2026!"},
        )
    ).status_code == 401
    r_new_login = await client.post(
        "/api/v1/auth/login",
        json={"identifier": "BIO-1002", "password": "NewSecure@2026!"},
    )
    assert r_new_login.status_code == 200


@pytest.mark.asyncio
async def test_operational_endpoints_rbac_and_fire_step1_attribution(
    client,
    admin_headers,
    engineer_a_headers,
):
    comps = (await client.get("/api/v1/components")).json()
    comp_id = comps[0]["id"]

    # Protected operational endpoints: 401 unauth, 403 ENGINEER, 200/201 ADMIN
    assert (await client.patch(f"/api/v1/components/{comp_id}/datasheet", json={"rated_voltage_v": 440.0})).status_code == 401
    assert (
        await client.patch(
            f"/api/v1/components/{comp_id}/datasheet",
            json={"rated_voltage_v": 440.0},
            headers=engineer_a_headers,
        )
    ).status_code == 403
    assert (
        await client.patch(
            f"/api/v1/components/{comp_id}/datasheet",
            json={"rated_voltage_v": 440.0},
            headers=admin_headers,
        )
    ).status_code == 200

    assert (
        await client.post(
            f"/api/v1/components/{comp_id}/replace",
            json={"signature": "Eng. Sara", "notes": "Attempting replace as engineer"},
            headers=engineer_a_headers,
        )
    ).status_code == 403

    assert (
        await client.patch(
            "/api/v1/maintenance/schedule",
            json={"interval_days": 60},
            headers=engineer_a_headers,
        )
    ).status_code == 403

    assert (
        await client.post(
            "/api/v1/maintenance/complete",
            json={"signature": "Eng. Sara", "maintenance_type": "ROUTINE", "notes": "Engineer attempt"},
            headers=engineer_a_headers,
        )
    ).status_code == 403

    assert (
        await client.patch(
            "/api/v1/simulator/settings",
            json={"time_lapse_multiplier": 5.0},
            headers=engineer_a_headers,
        )
    ).status_code == 403
    assert (
        await client.patch(
            "/api/v1/simulator/settings",
            json={"time_lapse_multiplier": 5.0},
            headers=admin_headers,
        )
    ).status_code == 200

    # Fire Step 1 (Acknowledge) allowed for ENGINEER and auto-attributes logged-in user
    # Hardware fire trigger works without JWT
    r_trig = await client.post(
        "/api/v1/hardware/fire-alarm",
        json={"panel_id": "PANEL-01", "sensor_triggered": True, "zone": "Bay B2", "smoke_level_ppm": 500.0},
    )
    assert r_trig.status_code == 200

    # Unauthenticated ack -> 401
    assert (await client.post("/api/v1/fire/acknowledge", json={"notes": "No auth"})).status_code == 401

    # ENGINEER ack -> 200 and auto-attributes BIO-1002 (Eng. Sara Al-Mansoor)
    r_ack = await client.post(
        "/api/v1/fire/acknowledge",
        json={"notes": "Silencing siren and dispatching fire team."},
        headers=engineer_a_headers,
    )
    assert r_ack.status_code == 200
    assert r_ack.json()["state"] == "ACKNOWLEDGED"
    assert r_ack.json()["acknowledged_by_name"] == "Eng. Sara Al-Mansoor"

    # Clear physical sensor
    await client.post(
        "/api/v1/hardware/fire-alarm",
        json={"panel_id": "PANEL-01", "sensor_triggered": False, "smoke_level_ppm": 0.0},
    )

    # Fire Step 2 (Safe Reset): ENGINEER -> 403, ADMIN -> 200
    assert (
        await client.post(
            "/api/v1/fire/reset",
            json={"notes": "Engineer trying reset", "confirm_safe": True},
            headers=engineer_a_headers,
        )
    ).status_code == 403

    r_reset = await client.post(
        "/api/v1/fire/reset",
        json={"notes": "Admin verified compartment safe.", "confirm_safe": True},
        headers=admin_headers,
    )
    assert r_reset.status_code == 200
    assert r_reset.json()["state"] == "NORMAL"
    assert r_reset.json()["last_reset_by_name"] == "Eng. Ahmed Hassan"

    # Kiosk read-only telemetry & simulator biometric roster stay accessible without JWT
    assert (await client.get("/api/v1/system/snapshot")).status_code == 200
    roster_res = await client.get("/api/v1/simulator/biometric-roster")
    assert roster_res.status_code == 200
    assert len(roster_res.json()) == 5


@pytest.mark.asyncio
async def test_sqlite_auto_migration_from_legacy_engineers_table(tmp_path: Path):
    """Verify startup auto-migration safely upgrades a legacy pre-RBAC SQLite DB."""
    legacy_db = tmp_path / "legacy.db"
    eng = create_engine_for_url(f"sqlite+aiosqlite:///{legacy_db.as_posix()}")

    # Create a legacy pre-RBAC engineers table (missing team & password_hash, free-text role)
    async with eng.begin() as conn:
        await conn.execute(
            text(
                """
                CREATE TABLE engineers (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    biometric_id VARCHAR(64) NOT NULL UNIQUE,
                    full_name VARCHAR(160) NOT NULL,
                    role VARCHAR(120) NOT NULL,
                    department VARCHAR(120) NOT NULL,
                    email VARCHAR(160),
                    phone VARCHAR(40),
                    photo_url VARCHAR(255),
                    is_admin BOOLEAN NOT NULL DEFAULT 0,
                    is_active BOOLEAN NOT NULL DEFAULT 1,
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
        )
        await conn.execute(
            text(
                """
                INSERT INTO engineers (biometric_id, full_name, role, department, email, is_admin, is_active)
                VALUES ('BIO-1001', 'Eng. Ahmed Hassan', 'Lead Electrical Engineer', 'Power Systems', 'ahmed.hassan@voltguard.local', 1, 1)
                """
            )
        )

    # Run init_db (auto-migration) + seed_database
    await init_db(eng)
    sf = async_sessionmaker(bind=eng, class_=AsyncSession, expire_on_commit=False)
    async with sf() as db:
        await seed_database(db)

    async with eng.begin() as conn:
        cols = {row[1] for row in (await conn.execute(text("PRAGMA table_info(engineers)"))).fetchall()}
        assert "team" in cols
        assert "password_hash" in cols
        assert "token_version" in cols
        rows = (await conn.execute(text("SELECT biometric_id, role, team, password_hash FROM engineers"))).fetchall()
        by_bio = {r[0]: r for r in rows}
        assert "BIO-0001" in by_bio
        assert by_bio["BIO-0001"][1] == "SUPER_ADMIN"
        assert by_bio["BIO-1001"][1] == "ADMIN"
        assert by_bio["BIO-1001"][2] == "Team A"
        assert by_bio["BIO-1001"][3].startswith("$2")

    await eng.dispose()


@pytest.mark.asyncio
async def test_deactivated_engineer_active_token_revoked_on_every_request(
    client,
    super_admin_headers,
):
    """Deactivating a user immediately revokes their already-issued JWT on every request."""
    # 1. Engineer logs in while active and obtains a valid Bearer token
    eng_headers = await login_and_get_headers(client, "BIO-1004", "Engineer@2026!")

    r_me_before = await client.get("/api/v1/auth/me", headers=eng_headers)
    assert r_me_before.status_code == 200
    eng_id = r_me_before.json()["id"]
    assert (await client.get("/api/v1/engineers", headers=eng_headers)).status_code == 200
    assert (
        await client.patch("/api/v1/profile/me", json={"phone": "+20 100 123 4567"}, headers=eng_headers)
    ).status_code == 200

    # 2. Super Admin deactivates the engineer
    r_deact = await client.patch(
        f"/api/v1/engineers/{eng_id}",
        json={"is_active": False},
        headers=super_admin_headers,
    )
    assert r_deact.status_code == 200
    assert r_deact.json()["is_active"] is False

    # 3. Every subsequent request with the previously valid token is immediately rejected (403)
    for method, path, kwargs in (
        ("GET", "/api/v1/auth/me", {}),
        ("GET", "/api/v1/engineers", {}),
        ("PATCH", "/api/v1/profile/me", {"json": {"phone": "+20 100 000 0000"}}),
        ("POST", "/api/v1/notifications/read-all", {}),
        ("POST", "/api/v1/fire/acknowledge", {"json": {"notes": "Should be rejected"}}),
    ):
        resp = await client.request(method, path, headers=eng_headers, **kwargs)
        assert resp.status_code == 403, f"Expected 403 on {method} {path}, got {resp.status_code}"
        assert "inactive" in resp.json()["detail"].lower()

    # 4. Also verify active ADMIN token is immediately rejected on admin-only routes once deactivated
    admin_headers = await login_and_get_headers(client, "BIO-1001", "Admin@2026!")
    admin_id = (await client.get("/api/v1/auth/me", headers=admin_headers)).json()["id"]
    assert (await client.get("/api/v1/hardware/anomalies", headers=admin_headers)).status_code == 200

    r_deact_admin = await client.patch(
        f"/api/v1/engineers/{admin_id}",
        json={"is_active": False},
        headers=super_admin_headers,
    )
    assert r_deact_admin.status_code == 200
    assert (await client.get("/api/v1/hardware/anomalies", headers=admin_headers)).status_code == 403
    assert (
        await client.patch(
            "/api/v1/simulator/settings",
            json={"time_lapse_multiplier": 2.0},
            headers=admin_headers,
        )
    ).status_code == 403


@pytest.mark.asyncio
async def test_jwt_expire_hours_default_720_and_configurable(client):
    """JWT expiry defaults to 720h (30 days) and honors JWT_EXPIRE_HOURS env override."""
    prev_val = os.environ.pop("JWT_EXPIRE_HOURS", None)
    try:
        # Unset env + no .env file -> defaults to 720 hours (30 days)
        assert Settings(_env_file=None).jwt_expire_hours == 720

        # Custom override -> reflected in issued JWT exp - iat
        os.environ["JWT_EXPIRE_HOURS"] = "48"
        get_settings.cache_clear()
        r_48 = await client.post(
            "/api/v1/auth/login",
            json={"identifier": "BIO-1002", "password": "Engineer@2026!"},
        )
        assert r_48.status_code == 200
        claims_48 = decode_access_token(r_48.json()["access_token"])
        assert claims_48["exp"] - claims_48["iat"] == 48 * 3600

        os.environ["JWT_EXPIRE_HOURS"] = "720"
        get_settings.cache_clear()
        r_720 = await client.post(
            "/api/v1/auth/login",
            json={"identifier": "BIO-1002", "password": "Engineer@2026!"},
        )
        assert r_720.status_code == 200
        claims_720 = decode_access_token(r_720.json()["access_token"])
        assert claims_720["exp"] - claims_720["iat"] == 720 * 3600
    finally:
        if prev_val is None:
            os.environ.pop("JWT_EXPIRE_HOURS", None)
        else:
            os.environ["JWT_EXPIRE_HOURS"] = prev_val
        get_settings.cache_clear()
