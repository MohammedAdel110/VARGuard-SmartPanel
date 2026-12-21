"""Tests for Hardware Heartbeat Watchdog (>10s Offline/Stale) and WebSocket live snapshot."""

from __future__ import annotations

from datetime import timedelta
import pytest
from starlette.testclient import TestClient

from app.models import utcnow
from app.services.watchdog import run_watchdog_tick


@pytest.mark.asyncio
async def test_heartbeat_staleness_marks_hardware_offline(client, test_env, admin_headers):
    # Send fresh heartbeat -> hardware online
    r_hb = await client.post(
        "/api/v1/hardware/heartbeat",
        json={"panel_id": "PANEL-01", "source": "rpi-edge", "uptime_seconds": 120, "cpu_temp_c": 44.5},
    )
    assert r_hb.status_code == 200
    assert r_hb.json()["hardware_online"] is True

    snap_online = (await client.get("/api/v1/system/snapshot")).json()
    assert snap_online["hardware"]["hardware_online"] is True
    assert snap_online["hardware"]["status_banner"] == "ONLINE"

    # Simulate 15 seconds passing (> 10s default heartbeat timeout)
    future = utcnow() + timedelta(seconds=15)
    async with test_env["session_factory"]() as db:
        res = await run_watchdog_tick(db, now=future)
        assert res["hardware_went_offline"] is True

    snap_offline = (await client.get("/api/v1/system/snapshot")).json()
    assert snap_offline["hardware"]["hardware_online"] is False
    assert snap_offline["hardware"]["status_banner"] == "HARDWARE OFFLINE / STALE DATA"
    assert snap_offline["system_status"] == "HARDWARE_OFFLINE"

    hw_notifs = (await client.get("/api/v1/notifications?category=HARDWARE", headers=admin_headers)).json()
    assert any("HARDWARE OFFLINE / STALE DATA" in n["message"] for n in hw_notifs)


def test_websocket_live_delivers_initial_snapshot_and_pong(test_env):
    with TestClient(test_env["app"]) as sync_client:
        with sync_client.websocket_connect("/ws/live") as ws:
            msg = ws.receive_json()
            assert msg["event"] == "snapshot"
            data = msg["data"]
            assert data["config"]["brandName"] == "VARGuard Smart Panel"
            assert data["config"]["timezone"] == "Africa/Cairo"
            assert len(data["components"]) == 4  # 3 Capacitors + 1 Detuned Reactor
            assert data["fire_alarm"]["state"] == "NORMAL"
            assert data["access"]["door_state"] == "CLOSED"

            ws.send_text("ping")
            pong = ws.receive_json()
            assert pong["event"] == "pong"
            assert pong["data"]["ok"] is True


@pytest.mark.asyncio
async def test_ws_manager_parallel_broadcast_prunes_stalled_client():
    import asyncio
    from app.ws.manager import ConnectionManager

    received: list[dict] = []

    class HealthySocket:
        async def accept(self):
            pass

        async def send_json(self, payload):
            received.append(payload)

    class StalledSocket:
        async def accept(self):
            pass

        async def send_json(self, payload):
            await asyncio.sleep(5.0)

    mgr = ConnectionManager(send_timeout_seconds=0.1)
    healthy = HealthySocket()
    stalled = StalledSocket()
    await mgr.connect(healthy)  # type: ignore[arg-type]
    await mgr.connect(stalled)  # type: ignore[arg-type]
    assert mgr.active_count == 2

    await mgr.broadcast("fire_alarm_update", {"state": "ACTIVE"})
    assert len(received) == 1
    assert received[0]["event"] == "fire_alarm_update"
    assert mgr.active_count == 1  # Stalled socket was pruned cleanly without blocking healthy client


@pytest.mark.asyncio
async def test_heartbeat_always_broadcasts_hardware_status_when_already_online(test_env):
    from app.schemas import HeartbeatPayload
    from app.services.telemetry import record_heartbeat

    broadcasts: list[tuple[str, dict]] = []

    class FakeManager:
        async def broadcast(self, event: str, data: dict) -> None:
            broadcasts.append((event, data))

    fake_mgr = FakeManager()
    async with test_env["session_factory"]() as db:
        await record_heartbeat(
            db,
            HeartbeatPayload(panel_id="PANEL-01", source="rpi-edge", uptime_seconds=10),
            manager=fake_mgr,  # type: ignore[arg-type]
        )
        await record_heartbeat(
            db,
            HeartbeatPayload(panel_id="PANEL-01", source="rpi-edge", uptime_seconds=15),
            manager=fake_mgr,  # type: ignore[arg-type]
        )

    assert len(broadcasts) == 2
    assert broadcasts[0][0] == "hardware_status"
    assert broadcasts[1][0] == "hardware_status"
    assert broadcasts[1][1]["hardware_online"] is True
    assert broadcasts[1][1]["last_heartbeat_at"] is not None
    assert broadcasts[1][1]["uptime_seconds"] == 15
