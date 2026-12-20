"""Tests for real Web Push (pywebpush) delivery, 404/410 cleanup, and VAPID key generation."""

from __future__ import annotations

import json
from types import SimpleNamespace
from typing import Any

import pytest
from py_vapid import Vapid
from pywebpush import WebPushException
from sqlalchemy import select

from app.config import get_settings
from app.models import Component, PushSubscription
from app.services import notifications as notif_module
from scripts.generate_vapid import generate_vapid_keypair


@pytest.mark.asyncio
async def test_web_push_dispatches_critical_notifications_and_cleans_expired_subs(
    client,
    test_env,
    admin_headers,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    pub_key, priv_key = generate_vapid_keypair()

    # Confirm generated keys are accepted by py-vapid
    vapid = Vapid.from_string(priv_key)
    assert vapid is not None

    monkeypatch.setenv("WEB_PUSH_ENABLED", "true")
    monkeypatch.setenv("VAPID_PUBLIC_KEY", pub_key)
    monkeypatch.setenv("VAPID_PRIVATE_KEY", priv_key)
    monkeypatch.setenv("VAPID_SUBJECT", "mailto:admin@varguard.app")
    get_settings.cache_clear()

    # 1. Verify /push-config exposes public key and never leaks private key
    cfg_resp = await client.get("/api/v1/notifications/push-config")
    assert cfg_resp.status_code == 200
    cfg = cfg_resp.json()
    assert cfg == {"enabled": True, "vapid_public_key": pub_key}
    assert priv_key not in json.dumps(cfg)

    # 2. Register 3 push subscriptions: 1 healthy, 1 returning HTTP 410, 1 returning HTTP 404
    subs = [
        {
            "endpoint": "https://fcm.googleapis.com/fcm/send/healthy-device-001",
            "p256dh": "BHealthyKeyPaddingForTesting1234567890",
            "auth": "AuthSecretHealthy01",
            "device_label": "Android Pixel",
        },
        {
            "endpoint": "https://fcm.googleapis.com/fcm/send/expired-410-device",
            "p256dh": "BExpired410KeyPaddingForTesting1234567",
            "auth": "AuthSecretExpired410",
            "device_label": "Old Browser 410",
        },
        {
            "endpoint": "https://fcm.googleapis.com/fcm/send/expired-404-device",
            "p256dh": "BExpired404KeyPaddingForTesting1234567",
            "auth": "AuthSecretExpired404",
            "device_label": "Old Browser 404",
        },
    ]
    for sub in subs:
        r = await client.post("/api/v1/notifications/subscribe", json=sub, headers=admin_headers)
        assert r.status_code == 201

    sent_calls: list[dict[str, Any]] = []

    def fake_pywebpush_send(**kwargs: Any) -> None:
        endpoint = kwargs["subscription_info"]["endpoint"]
        sent_calls.append(kwargs)
        if "expired-410" in endpoint:
            raise WebPushException("Subscription gone", response=SimpleNamespace(status_code=410, text="Gone"))
        if "expired-404" in endpoint:
            raise WebPushException("Subscription missing", response=SimpleNamespace(status_code=404, text="Not Found"))

    monkeypatch.setattr(notif_module, "pywebpush_send", fake_pywebpush_send)

    # 3. Trigger Fire Alarm (CRITICAL) -> dispatches to all 3 subs, auto-cleans 410 & 404
    r_fire = await client.post(
        "/api/v1/hardware/fire-alarm",
        json={
            "panel_id": "PANEL-01",
            "sensor_triggered": True,
            "zone": "Main Capacitor Compartment",
            "smoke_level_ppm": 620.0,
            "source": "test-fire-pin",
        },
    )
    assert r_fire.status_code == 200
    assert len(sent_calls) == 3

    fire_payload = json.loads(sent_calls[0]["data"])
    assert fire_payload["category"] == "FIRE"
    assert fire_payload["severity"] == "CRITICAL"
    assert fire_payload["url"] == "/mobile?tab=safety"
    assert "FIRE ALARM" in fire_payload["title"]
    assert fire_payload["message"]
    assert sent_calls[0]["vapid_private_key"] == priv_key
    assert sent_calls[0]["vapid_claims"] == {"sub": "mailto:admin@varguard.app"}
    assert sent_calls[0]["headers"] == {"Urgency": "high"}
    assert sent_calls[0]["ttl"] == 86400

    # Verify expired 404 & 410 subscriptions were removed from DB, healthy remains
    async with test_env["session_factory"]() as db:
        remaining = list((await db.execute(select(PushSubscription))).scalars().all())
    assert len(remaining) == 1
    assert remaining[0].endpoint == subs[0]["endpoint"]

    # 4. Trigger Unauthorized Access (CRITICAL) -> dispatches to remaining healthy sub
    sent_calls.clear()
    r_unauth = await client.post(
        "/api/v1/hardware/access",
        json={
            "panel_id": "PANEL-01",
            "event_type": "UNAUTHORIZED_ATTEMPT",
            "biometric_id": "BIO-INTRUDER",
            "auth_method": "FINGERPRINT",
        },
    )
    assert r_unauth.status_code == 200
    assert len(sent_calls) == 1
    sec_payload = json.loads(sent_calls[0]["data"])
    assert sec_payload["category"] == "SECURITY"
    assert sec_payload["severity"] == "CRITICAL"
    assert sec_payload["url"] == "/mobile?tab=alerts"
    assert "Unauthorized" in sec_payload["title"]

    # 5. Trigger Health Critical (SoH drops below 30%) -> dispatches to remaining healthy sub
    sent_calls.clear()
    async with test_env["session_factory"]() as db:
        cap1 = (await db.execute(select(Component).where(Component.code == "CAP-01"))).scalar_one()
        cap1.soh_percent = 30.05
        cap1.consumed_life_hours = cap1.expected_life_hours * 0.6995
        cap1.last_alerted_threshold = 50
        await db.commit()

    await client.patch(
        "/api/v1/simulator/settings",
        json={"time_lapse_multiplier": 100000.0},
        headers=admin_headers,
    )
    r_tel = await client.post(
        "/api/v1/hardware/telemetry",
        json={
            "panel_id": "PANEL-01",
            "source": "test-health",
            "sample_interval_seconds": 30.0,
            "panel_voltage_v": 445.0,
            "panel_current_a": 120.0,
            "frequency_hz": 50.0,
            "power_factor": 0.94,
            "ambient_temp_c": 48.0,
            "thd_voltage_pct": 8.5,
            "components": [
                {
                    "component_code": "CAP-01",
                    "voltage_v": 445.0,
                    "current_a": 45.0,
                    "temperature_c": 65.0,
                    "thd_voltage_pct": 8.5,
                    "is_energized": True,
                }
            ],
        },
    )
    assert r_tel.status_code == 200
    health_pushes = [json.loads(c["data"]) for c in sent_calls if json.loads(c["data"])["category"] == "HEALTH"]
    assert len(health_pushes) >= 1
    assert health_pushes[0]["severity"] == "CRITICAL"
    assert health_pushes[0]["url"] == "/mobile?tab=assets"
    assert "CAP-01" in health_pushes[0]["title"]


@pytest.mark.asyncio
async def test_web_push_skips_when_disabled(client, admin_headers, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("WEB_PUSH_ENABLED", "false")
    monkeypatch.setenv("VAPID_PUBLIC_KEY", "")
    monkeypatch.setenv("VAPID_PRIVATE_KEY", "")
    get_settings.cache_clear()

    cfg = (await client.get("/api/v1/notifications/push-config")).json()
    assert cfg == {"enabled": False, "vapid_public_key": None}

    called = False

    def fail_if_called(**_kwargs: Any) -> None:
        nonlocal called
        called = True

    monkeypatch.setattr(notif_module, "pywebpush_send", fail_if_called)

    await client.post(
        "/api/v1/notifications/subscribe",
        json={
            "endpoint": "https://fcm.googleapis.com/fcm/send/disabled-test",
            "p256dh": "BDisabledKeyPaddingForTesting1234567890",
            "auth": "AuthSecretDisabled01",
        },
        headers=admin_headers,
    )
    await client.post(
        "/api/v1/hardware/access",
        json={
            "panel_id": "PANEL-01",
            "event_type": "UNAUTHORIZED_ATTEMPT",
            "biometric_id": "BIO-9999",
            "auth_method": "FINGERPRINT",
        },
    )
    assert called is False
