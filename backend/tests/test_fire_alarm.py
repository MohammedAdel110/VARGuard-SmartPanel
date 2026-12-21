"""Integration tests for safety-critical Fire Alarm persistence, rising-edge re-trigger, ack & reset."""

from __future__ import annotations

import pytest
from app.models import FireAlarmState


@pytest.mark.asyncio
async def test_fire_alarm_full_safety_protocol_and_rising_edge_retrigger(client, test_env, admin_headers):
    engineers = (await client.get("/api/v1/engineers", headers=admin_headers)).json()
    ahmed = next(e for e in engineers if e["biometric_id"] == "BIO-1001")
    ahmed_id = ahmed["id"]

    # 1. Fire pin triggers HIGH
    r_trig = await client.post(
        "/api/v1/hardware/fire-alarm",
        json={
            "panel_id": "PANEL-01",
            "sensor_triggered": True,
            "zone": "Main Capacitor Compartment",
            "smoke_level_ppm": 450.0,
            "source": "rpi-gpio-17",
        },
    )
    assert r_trig.status_code == 200
    assert r_trig.json()["fire_state"] == "ACTIVE"
    assert r_trig.json()["can_reset"] is False

    # 2. Verify persisted in SQLite in a fresh independent session (survives restart)
    async with test_env["session_factory"]() as fresh_db:
        persisted = await fresh_db.get(FireAlarmState, 1)
        assert persisted is not None
        assert persisted.state == "ACTIVE"
        assert persisted.sensor_triggered is True

    # 3. Safety check: CANNOT reset before acknowledging
    r_bad_reset1 = await client.post(
        "/api/v1/fire/reset",
        json={"engineer_id": ahmed_id, "notes": "Trying early reset", "confirm_safe": True},
        headers=admin_headers,
    )
    assert r_bad_reset1.status_code == 409

    # 4. Authenticated user acknowledges the emergency (auto-attributed to BIO-1001)
    r_ack = await client.post(
        "/api/v1/fire/acknowledge",
        json={"notes": "Dispatching team with CO2 extinguisher."},
        headers=admin_headers,
    )
    assert r_ack.status_code == 200
    assert r_ack.json()["state"] == "ACKNOWLEDGED"
    assert r_ack.json()["acknowledged_by_name"] == "Eng. Ahmed Hassan"
    assert r_ack.json()["can_reset"] is False  # Sensor still HIGH!

    # 5. CRITICAL FIX CHECK: Continuous polling with sensor_triggered=True after acknowledge
    #    MUST NOT falsely re-trigger ACTIVE or spam RE_TRIGGERED events!
    for ppm in (460.0, 470.0):
        r_poll = await client.post(
            "/api/v1/hardware/fire-alarm",
            json={
                "panel_id": "PANEL-01",
                "sensor_triggered": True,
                "zone": "Main Capacitor Compartment",
                "smoke_level_ppm": ppm,
            },
        )
        assert r_poll.status_code == 200
        assert r_poll.json()["fire_state"] == "ACKNOWLEDGED"
        assert r_poll.json()["smoke_level_ppm"] == ppm

    events_mid = (await client.get("/api/v1/fire/events", headers=admin_headers)).json()
    assert not any(e["action"] == "RE_TRIGGERED" for e in events_mid)

    # 6. Safety check: CANNOT reset while physical sensor pin is still HIGH
    r_bad_reset2 = await client.post(
        "/api/v1/fire/reset",
        json={"engineer_id": ahmed_id, "notes": "Still smoking", "confirm_safe": True},
        headers=admin_headers,
    )
    assert r_bad_reset2.status_code == 409

    # 7. Sensor clears to SAFE (False) -> alarm MUST remain latched in ACKNOWLEDGED
    r_safe1 = await client.post(
        "/api/v1/hardware/fire-alarm",
        json={
            "panel_id": "PANEL-01",
            "sensor_triggered": False,
            "smoke_level_ppm": 0.0,
        },
    )
    assert r_safe1.status_code == 200
    assert r_safe1.json()["state"] == "ACKNOWLEDGED"
    assert r_safe1.json()["sensor_triggered"] is False
    assert r_safe1.json()["can_reset"] is True

    # 8. Rising edge (False -> True) while ACKNOWLEDGED MUST re-trigger ACTIVE!
    r_retrig = await client.post(
        "/api/v1/hardware/fire-alarm",
        json={
            "panel_id": "PANEL-01",
            "sensor_triggered": True,
            "zone": "Main Capacitor Compartment",
            "smoke_level_ppm": 520.0,
        },
    )
    assert r_retrig.status_code == 200
    assert r_retrig.json()["fire_state"] == "ACTIVE"

    # Acknowledge again
    r_ack2 = await client.post(
        "/api/v1/fire/acknowledge",
        json={"notes": "Isolated main breaker."},
        headers=admin_headers,
    )
    assert r_ack2.status_code == 200
    assert r_ack2.json()["state"] == "ACKNOWLEDGED"

    # Physical sensor returns to SAFE again
    r_safe2 = await client.post(
        "/api/v1/hardware/fire-alarm",
        json={
            "panel_id": "PANEL-01",
            "sensor_triggered": False,
            "smoke_level_ppm": 0.0,
        },
    )
    assert r_safe2.status_code == 200
    assert r_safe2.json()["can_reset"] is True

    # 9. Explicit reset now succeeds and clears back to NORMAL
    r_reset = await client.post(
        "/api/v1/fire/reset",
        json={"engineer_id": ahmed_id, "notes": "Busbar repaired and verified safe.", "confirm_safe": True},
        headers=admin_headers,
    )
    assert r_reset.status_code == 200
    assert r_reset.json()["state"] == "NORMAL"
    assert r_reset.json()["last_reset_by_name"] == "Eng. Ahmed Hassan"

    # Verify full audit trail logged
    events = (await client.get("/api/v1/fire/events", headers=admin_headers)).json()
    actions = [e["action"] for e in events]
    assert {"TRIGGERED", "ACKNOWLEDGED", "RE_TRIGGERED", "SENSOR_CLEARED", "RESET"}.issubset(set(actions))
