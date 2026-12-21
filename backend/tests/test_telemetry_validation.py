"""Integration tests for strict telemetry validation, unmatched codes, time-lapse pause, and health updates."""

from __future__ import annotations

from datetime import timedelta
import pytest

from app.models import utcnow


@pytest.mark.asyncio
async def test_rejects_negative_and_out_of_bounds_telemetry_and_logs_anomaly(client, admin_headers):
    r1 = await client.post(
        "/api/v1/hardware/telemetry",
        json={"panel_voltage_v": -10.0, "panel_current_a": 50.0},
    )
    assert r1.status_code == 422
    assert r1.json()["error"] == "validation_error"

    r2 = await client.post(
        "/api/v1/hardware/telemetry",
        json={"panel_voltage_v": 9999.0, "panel_current_a": 50.0},
    )
    assert r2.status_code == 422

    r3 = await client.post(
        "/api/v1/hardware/telemetry",
        content='{"panel_voltage_v": NaN, "panel_current_a": 50.0}',
        headers={"Content-Type": "application/json"},
    )
    assert r3.status_code == 422

    r4 = await client.post(
        "/api/v1/hardware/telemetry",
        content='{"panel_voltage_v": 400.0, "panel_current_a": Infinity}',
        headers={"Content-Type": "application/json"},
    )
    assert r4.status_code == 422

    anomalies = (await client.get("/api/v1/hardware/anomalies", headers=admin_headers)).json()
    assert len(anomalies) >= 4
    assert all(a["endpoint"] == "/api/v1/hardware/telemetry" for a in anomalies[:4])


@pytest.mark.asyncio
async def test_unmatched_component_codes_reported_and_time_lapse_zero_pauses_aging(client, admin_headers):
    # Pause aging completely (time_lapse_multiplier = 0.0)
    r_pause = await client.patch(
        "/api/v1/simulator/settings",
        json={"time_lapse_multiplier": 0.0},
        headers=admin_headers,
    )
    assert r_pause.status_code == 200

    sched_before = (await client.get("/api/v1/maintenance/schedule")).json()
    hrs_before = sched_before["operating_hours_since_maintenance"]

    # Send telemetry with one valid component, one unknown code, and a drifted device timestamp
    drifted_device_ts = (utcnow() - timedelta(hours=2)).isoformat()
    res = await client.post(
        "/api/v1/hardware/telemetry",
        json={
            "panel_id": "PANEL-01",
            "source": "rpi-edge",
            "timestamp": drifted_device_ts,
            "sample_interval_seconds": 3600.0,
            "panel_voltage_v": 402.0,
            "panel_current_a": 120.0,
            "components": [
                {"component_code": "CAP-01", "voltage_v": 402.0, "current_a": 31.0, "temperature_c": 41.0},
                {"component_code": "CAP-UNKNOWN-99", "voltage_v": 402.0, "current_a": 15.0, "temperature_c": 40.0},
            ],
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["unmatched_components"] == ["CAP-UNKNOWN-99"]
    assert len(data["components"]) == 1
    assert data["components"][0]["component_code"] == "CAP-01"

    # Operating hours did NOT advance while time_lapse_multiplier == 0.0
    sched_after = (await client.get("/api/v1/maintenance/schedule")).json()
    assert sched_after["operating_hours_since_maintenance"] == hrs_before

    # Hardware heartbeat remained online despite drifted device timestamp (server clock authority)
    snap = (await client.get("/api/v1/system/snapshot")).json()
    assert snap["hardware"]["hardware_online"] is True


@pytest.mark.asyncio
async def test_time_lapse_aging_triggers_health_threshold_and_explicit_replacement_resets(client, admin_headers):
    r_cfg = await client.patch(
        "/api/v1/simulator/settings",
        json={"time_lapse_multiplier": 500000.0},
        headers=admin_headers,
    )
    assert r_cfg.status_code == 200

    for _ in range(4):
        res = await client.post(
            "/api/v1/hardware/telemetry",
            json={
                "panel_id": "PANEL-01",
                "source": "simulator",
                "sample_interval_seconds": 10.0,
                "panel_voltage_v": 495.0,
                "panel_current_a": 140.0,
                "frequency_hz": 50.0,
                "power_factor": 0.96,
                "ambient_temp_c": 52.0,
                "thd_voltage_pct": 6.5,
                "components": [
                    {
                        "component_code": "CAP-03",
                        "voltage_v": 495.0,
                        "current_a": 78.0,
                        "temperature_c": 58.0,
                        "thd_voltage_pct": 6.5,
                        "is_energized": True,
                    }
                ],
            },
        )
        assert res.status_code == 200

    comps = (await client.get("/api/v1/components")).json()
    cap3 = next(c for c in comps if c["code"] == "CAP-03")
    assert cap3["soh_percent"] < 70.0

    notifs = (await client.get("/api/v1/notifications?category=HEALTH", headers=admin_headers)).json()
    assert any("CAP-03" in n["title"] for n in notifs)

    engineers = (await client.get("/api/v1/engineers", headers=admin_headers)).json()
    eng_id = engineers[0]["id"]
    rep = await client.post(
        f"/api/v1/components/{cap3['id']}/replace",
        json={
            "engineer_id": eng_id,
            "signature": engineers[0]["full_name"],
            "notes": "Installed brand new Schneider VarPlusCan 50 kVAR capacitor.",
        },
        headers=admin_headers,
    )
    assert rep.status_code == 200
    assert rep.json()["soh_percent"] == 100.0
