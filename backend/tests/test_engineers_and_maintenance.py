"""Integration tests for Engineer Profiles, Photo Upload validation, Last-Admin guard, and Maintenance."""

from __future__ import annotations

import pytest


# Minimal valid 1x1 PNG bytes
VALID_PNG_BYTES = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc`\x00\x00\x00\x02\x00\x01"
    b"\xe2!\xbc3\x00\x00\x00\x00IEND\xaeB`\x82"
)


@pytest.mark.asyncio
async def test_engineer_photo_validation_and_last_super_admin_protection(client, super_admin_headers):
    # Create a new Arabic-named engineer -> gets automatic SVG fallback avatar
    r_create = await client.post(
        "/api/v1/engineers",
        json={
            "biometric_id": "BIO-2001",
            "full_name": "م. فاطمة الزهراء",
            "role": "ENGINEER",
            "team": "Team A",
            "department": "Safety & Compliance",
            "password": "Fatima@2026!",
        },
        headers=super_admin_headers,
    )
    assert r_create.status_code == 201
    eng = r_create.json()
    assert eng["photo_url"].startswith("/uploads/avatar_")
    assert eng["photo_url"].endswith(".svg")

    # 1. Valid PNG upload succeeds
    r_ok = await client.post(
        f"/api/v1/engineers/{eng['id']}/photo",
        files={"file": ("portrait.png", VALID_PNG_BYTES, "image/png")},
        headers=super_admin_headers,
    )
    assert r_ok.status_code == 200
    assert r_ok.json()["photo_url"].endswith(".png")

    # 2. Unsupported MIME rejected (HTTP 400)
    r_bad_mime = await client.post(
        f"/api/v1/engineers/{eng['id']}/photo",
        files={"file": ("doc.txt", b"hello world", "text/plain")},
        headers=super_admin_headers,
    )
    assert r_bad_mime.status_code == 400

    # 3. Spoofed MIME / invalid magic bytes rejected (HTTP 400)
    r_spoof = await client.post(
        f"/api/v1/engineers/{eng['id']}/photo",
        files={"file": ("fake.png", b"not actually a png file", "image/png")},
        headers=super_admin_headers,
    )
    assert r_spoof.status_code == 400

    # 4. Oversized > 2MB image rejected (HTTP 413)
    oversized = b"\x89PNG\r\n\x1a\n" + (b"\x00" * (2 * 1024 * 1024 + 100))
    r_big = await client.post(
        f"/api/v1/engineers/{eng['id']}/photo",
        files={"file": ("huge.png", oversized, "image/png")},
        headers=super_admin_headers,
    )
    assert r_big.status_code == 413

    # 5. Last SUPER_ADMIN protection: seeded DB has 1 SUPER_ADMIN (BIO-0001)
    all_engs = (await client.get("/api/v1/engineers", headers=super_admin_headers)).json()
    super_admins = [e for e in all_engs if e["role"] == "SUPER_ADMIN" and e["is_active"]]
    assert len(super_admins) == 1

    # Deleting the LAST remaining SUPER_ADMIN MUST fail (HTTP 409)
    r_del_last = await client.delete(
        f"/api/v1/engineers/{super_admins[0]['id']}",
        headers=super_admin_headers,
    )
    assert r_del_last.status_code == 409

    # Demoting the LAST remaining SUPER_ADMIN MUST also fail (HTTP 409)
    r_demote = await client.patch(
        f"/api/v1/engineers/{super_admins[0]['id']}",
        json={"role": "ADMIN"},
        headers=super_admin_headers,
    )
    assert r_demote.status_code == 409


@pytest.mark.asyncio
async def test_maintenance_due_reminder_and_completion_logbook(client, admin_headers):
    # Trigger maintenance due via simulator endpoint
    r_due = await client.post("/api/v1/simulator/trigger-maintenance-due", headers=admin_headers)
    assert r_due.status_code == 200
    assert r_due.json()["status"] == "OVERDUE"

    notifs = (await client.get("/api/v1/notifications?category=MAINTENANCE", headers=admin_headers)).json()
    assert any("Maintenance Due" in n["title"] for n in notifs)

    # Complete maintenance with engineer signature
    engineers = (await client.get("/api/v1/engineers", headers=admin_headers)).json()
    eng = engineers[0]
    r_done = await client.post(
        "/api/v1/maintenance/complete",
        json={
            "engineer_id": eng["id"],
            "signature": eng["full_name"],
            "maintenance_type": "ROUTINE",
            "notes": "Tightened all busbars, inspected capacitor cans, zero swelling.",
            "checklist": ["Torque check", "Thermal scan", "Fan filter cleaned"],
        },
        headers=admin_headers,
    )
    assert r_done.status_code == 201
    assert r_done.json()["schedule"]["status"] == "OK"
    assert r_done.json()["schedule"]["operating_hours_since_maintenance"] == 0.0

    logs = (await client.get("/api/v1/maintenance/logs", headers=admin_headers)).json()
    assert logs[0]["signature"] == eng["full_name"]
    assert "Torque check" in logs[0]["checklist"]
