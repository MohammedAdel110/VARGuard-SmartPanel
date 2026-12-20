"""Tests verifying FastAPI single-port SPA & PWA asset serving without intercepting APIs."""

from __future__ import annotations

from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient

from app.main import create_app


@pytest.mark.asyncio
async def test_spa_and_pwa_assets_served_without_breaking_api_or_404(tmp_path: Path) -> None:
    dist = tmp_path / "dist"
    assets = dist / "assets"
    assets.mkdir(parents=True, exist_ok=True)

    (dist / "index.html").write_text("<!doctype html><html><body><div id='root'>VARGuard</div></body></html>", encoding="utf-8")
    (dist / "sw.js").write_text("self.addEventListener('fetch', () => {});", encoding="utf-8")
    (dist / "manifest.json").write_text('{"name":"VARGuard Smart Panel"}', encoding="utf-8")
    (dist / "icon-192.png").write_bytes(b"\x89PNG\r\n\x1a\n192")
    (dist / "icon-512.png").write_bytes(b"\x89PNG\r\n\x1a\n512")
    (dist / "varguard-icon.svg").write_text("<svg xmlns='http://www.w3.org/2000/svg'></svg>", encoding="utf-8")
    (assets / "app-abc123.js").write_text("console.log('varguard');", encoding="utf-8")

    spa_app = create_app(frontend_dist_dir=dist)
    transport = ASGITransport(app=spa_app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as ac:
        # SPA routes return index.html
        for route in ("/", "/login", "/kiosk", "/mobile", "/mobile?tab=safety", "/simulator"):
            r = await ac.get(route)
            assert r.status_code == 200, f"Expected 200 for {route}, got {r.status_code}"
            assert "text/html" in r.headers.get("content-type", "")
            assert "VARGuard" in r.text

        # Service worker has Cache-Control: no-cache
        r_sw = await ac.get("/sw.js")
        assert r_sw.status_code == 200
        assert "no-cache" in r_sw.headers.get("cache-control", "")
        assert "javascript" in r_sw.headers.get("content-type", "")

        # Manifest & icons served cleanly
        r_man = await ac.get("/manifest.json")
        assert r_man.status_code == 200
        assert r_man.json()["name"] == "VARGuard Smart Panel"

        for icon_path, expected_mime in (
            ("/icon-192.png", "image/png"),
            ("/icon-512.png", "image/png"),
            ("/varguard-icon.svg", "image/svg+xml"),
        ):
            r_icon = await ac.get(icon_path)
            assert r_icon.status_code == 200
            assert expected_mime in r_icon.headers.get("content-type", "")

        # Hashed assets served via /assets/*
        r_asset = await ac.get("/assets/app-abc123.js")
        assert r_asset.status_code == 200
        assert "varguard" in r_asset.text

        # Core FastAPI routes NOT intercepted
        r_health = await ac.get("/health")
        assert r_health.status_code == 200
        assert r_health.json()["status"] == "ok"

        r_docs = await ac.get("/docs")
        assert r_docs.status_code == 200
        assert "swagger" in r_docs.text.lower()

        r_openapi = await ac.get("/openapi.json")
        assert r_openapi.status_code == 200
        assert "paths" in r_openapi.json()

        # Unknown API & upload routes STILL return 404 (not SPA HTML!)
        r_api_404 = await ac.get("/api/v1/does-not-exist")
        assert r_api_404.status_code == 404
        assert r_api_404.headers.get("content-type", "").startswith("application/json")

        r_up_404 = await ac.get("/uploads/nonexistent-avatar.png")
        assert r_up_404.status_code == 404
