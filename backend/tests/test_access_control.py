"""Integration tests for Access Control: server clock, timezone, 3s debouncing, redundant close & door-ajar."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import pytest

from app.models import AccessState, utcnow
from app.services.access_control import format_clock_time
from app.services.watchdog import run_watchdog_tick


@pytest.mark.asyncio
async def test_authorized_open_debouncing_close_duration_and_redundant_closed(client, test_env, admin_headers):
    # 0. Redundant DOOR_CLOSED when already CLOSED is ignored cleanly without spamming notifications
    before_notifs = len((await client.get("/api/v1/notifications?category=ACCESS", headers=admin_headers)).json())
    r_redundant = await client.post(
        "/api/v1/hardware/access",
        json={"event_type": "DOOR_CLOSED"},
    )
    assert r_redundant.status_code == 200
    assert r_redundant.json()["status"] == "ignored_already_closed"
    assert r_redundant.json()["door_state"] == "CLOSED"
    after_notifs = len((await client.get("/api/v1/notifications?category=ACCESS", headers=admin_headers)).json())
    assert after_notifs == before_notifs

    # 1. Eng. Ahmed opens panel
    r_open = await client.post(
        "/api/v1/hardware/access",
        json={
            "event_type": "DOOR_OPEN",
            "biometric_id": "BIO-1001",
            "auth_method": "FINGERPRINT",
        },
    )
    assert r_open.status_code == 200
    body = r_open.json()
    assert body["debounced"] is False
    assert body["door_state"] == "OPEN"
    assert body["engineer_name"] == "Eng. Ahmed Hassan"

    # 2. Reed switch bounces immediately (< 3s) -> MUST be debounced!
    r_bounce = await client.post(
        "/api/v1/hardware/access",
        json={
            "event_type": "DOOR_OPEN",
            "biometric_id": "BIO-1001",
            "auth_method": "FINGERPRINT",
        },
    )
    assert r_bounce.status_code == 200
    assert r_bounce.json()["debounced"] is True

    # 3. Simulate 18m 11s elapsed on authoritative server clock, then close panel
    async with test_env["session_factory"]() as db:
        st = await db.get(AccessState, 1)
        assert st is not None
        st.opened_at = utcnow() - timedelta(minutes=18, seconds=11)
        st.last_event_at = st.opened_at
        await db.commit()

    r_close = await client.post(
        "/api/v1/hardware/access",
        json={"event_type": "DOOR_CLOSED"},
    )
    assert r_close.status_code == 200
    close_body = r_close.json()
    assert close_body["debounced"] is False
    assert close_body["door_state"] == "CLOSED"
    assert 1090 <= close_body["open_duration_seconds"] <= 1093
    assert "18m 1" in close_body["message"]

    # 4. Duplicate DOOR_CLOSED immediately (< 3s) -> MUST be debounced!
    r_close_bounce = await client.post(
        "/api/v1/hardware/access",
        json={"event_type": "DOOR_CLOSED"},
    )
    assert r_close_bounce.status_code == 200
    assert r_close_bounce.json()["debounced"] is True

    # Verify notification metadata includes engineer photo & role
    notifs = (await client.get("/api/v1/notifications?category=ACCESS", headers=admin_headers)).json()
    open_notif = next(n for n in notifs if n["metadata"].get("event_type") == "AUTHORIZED_OPEN")
    assert open_notif["metadata"]["engineer_photo_url"].startswith("/uploads/")
    assert open_notif["metadata"]["engineer_role"] == "ADMIN"


def test_facility_local_timezone_formatting_africa_cairo(test_env):
    # 10:14:08 UTC in December (Africa/Cairo = UTC+2) -> 12:14:08 PM
    utc_sample = datetime(2026, 12, 19, 10, 14, 8, tzinfo=timezone.utc)
    assert format_clock_time(utc_sample) == "12:14:08 PM"


@pytest.mark.asyncio
async def test_unauthorized_attempt_and_arabic_utf8_engineer_access(client, admin_headers):
    r_unauth = await client.post(
        "/api/v1/hardware/access",
        json={
            "event_type": "DOOR_OPEN",
            "biometric_id": "BIO-INTRUDER-999",
            "auth_method": "FACE",
        },
    )
    assert r_unauth.status_code == 200
    assert r_unauth.json()["event_type"] == "UNAUTHORIZED_ATTEMPT"
    assert r_unauth.json()["door_state"] == "CLOSED"

    sec_notifs = (await client.get("/api/v1/notifications?category=SECURITY", headers=admin_headers)).json()
    assert any("BIO-INTRUDER-999" in n["message"] for n in sec_notifs)

    r_ar = await client.post(
        "/api/v1/hardware/access",
        json={
            "event_type": "DOOR_OPEN",
            "biometric_id": "BIO-1003",
            "auth_method": "FINGERPRINT",
        },
    )
    assert r_ar.status_code == 200
    assert r_ar.json()["engineer_name"] == "م. عمر خالد"
    assert "م. عمر خالد" in r_ar.json()["message"]


@pytest.mark.asyncio
async def test_door_ajar_watchdog_uses_server_clock_despite_rpi_drift(client, test_env, admin_headers):
    r_set = await client.patch(
        "/api/v1/simulator/settings",
        json={"door_ajar_threshold_seconds": 15},
        headers=admin_headers,
    )
    assert r_set.status_code == 200

    # RPi sends a wildly drifted timestamp from 3 hours ago; server MUST use server utcnow()!
    drifted_ts = utcnow() - timedelta(hours=3)
    await client.post(
        "/api/v1/hardware/access",
        json={
            "event_type": "DOOR_OPEN",
            "biometric_id": "BIO-1002",
            "timestamp": drifted_ts.isoformat(),
        },
    )

    server_base = utcnow()

    # 10s after server open -> still OPEN (NOT prematurely DOOR_AJAR from RPi drift!)
    async with test_env["session_factory"]() as db:
        res1 = await run_watchdog_tick(db, now=server_base + timedelta(seconds=10))
        assert res1["door_ajar_triggered"] is False

    # 20s after server open -> triggers DOOR_AJAR
    async with test_env["session_factory"]() as db:
        res2 = await run_watchdog_tick(db, now=server_base + timedelta(seconds=20))
        assert res2["door_ajar_triggered"] is True

    # 30s after server open -> does NOT duplicate ajar alert for the same open session
    async with test_env["session_factory"]() as db:
        res3 = await run_watchdog_tick(db, now=server_base + timedelta(seconds=30))
        assert res3["door_ajar_triggered"] is False

    state = (await client.get("/api/v1/access/state", headers=admin_headers)).json()
    assert state["door_state"] == "DOOR_AJAR"
    assert state["ajar_alert_sent"] is True
