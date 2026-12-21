"""Pytest fixtures providing isolated async SQLite DB, FastAPI test clients, and RBAC auth headers."""

from __future__ import annotations

import os
from collections.abc import AsyncGenerator
from pathlib import Path

import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.config import get_settings
from app.database import create_engine_for_url, get_db, init_db
from app.main import create_app
from app.routers.auth import login_rate_limiter
from app.seed import seed_database


async def login_and_get_headers(
    client: AsyncClient,
    identifier: str,
    password: str,
) -> dict[str, str]:
    resp = await client.post(
        "/api/v1/auth/login",
        json={"identifier": identifier, "password": password},
    )
    assert resp.status_code == 200, f"Login failed for {identifier}: {resp.text}"
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


@pytest_asyncio.fixture
async def test_env(tmp_path: Path):
    """Create an isolated SQLite DB + uploads dir + FastAPI app for each test."""
    db_file = tmp_path / "test_voltguard.db"
    uploads_dir = tmp_path / "uploads"
    uploads_dir.mkdir(parents=True, exist_ok=True)

    # Isolate environment settings per test
    os.environ["APP_ENV"] = "development"
    os.environ.pop("SEED_DEMO_DATA", None)
    os.environ.pop("INITIAL_SUPERADMIN_PASSWORD", None)
    os.environ["WS_REQUIRE_AUTH"] = "false"
    os.environ["DISABLE_BACKGROUND_WATCHDOG"] = "true"
    os.environ["UPLOADS_DIR"] = str(uploads_dir)
    os.environ["HARDWARE_API_KEY"] = ""
    os.environ["JWT_SECRET_KEY"] = "test-jwt-secret-key-for-varguard-pytest-2026"
    login_rate_limiter.reset()
    get_settings.cache_clear()
    settings = get_settings()

    db_url = f"sqlite+aiosqlite:///{db_file.as_posix()}"
    engine = create_engine_for_url(db_url)
    session_factory = async_sessionmaker(
        bind=engine,
        class_=AsyncSession,
        expire_on_commit=False,
        autoflush=False,
    )

    await init_db(engine)
    async with session_factory() as db:
        await seed_database(db)

    app = create_app()

    async def _override_get_db() -> AsyncGenerator[AsyncSession, None]:
        async with session_factory() as session:
            yield session

    app.dependency_overrides[get_db] = _override_get_db

    yield {
        "app": app,
        "engine": engine,
        "session_factory": session_factory,
        "db_url": db_url,
        "uploads_dir": uploads_dir,
        "settings": settings,
    }

    await engine.dispose()
    os.environ["APP_ENV"] = "development"
    os.environ.pop("SEED_DEMO_DATA", None)
    os.environ.pop("INITIAL_SUPERADMIN_PASSWORD", None)
    os.environ["WS_REQUIRE_AUTH"] = "false"
    os.environ["HARDWARE_API_KEY"] = ""
    login_rate_limiter.reset()
    get_settings.cache_clear()


@pytest_asyncio.fixture
async def client(test_env) -> AsyncGenerator[AsyncClient, None]:
    transport = ASGITransport(app=test_env["app"])
    async with AsyncClient(transport=transport, base_url="http://testserver") as ac:
        yield ac


@pytest_asyncio.fixture
async def super_admin_headers(client: AsyncClient) -> dict[str, str]:
    return await login_and_get_headers(client, "BIO-0001", "SuperAdmin@2026!")


@pytest_asyncio.fixture
async def admin_headers(client: AsyncClient) -> dict[str, str]:
    return await login_and_get_headers(client, "BIO-1001", "Admin@2026!")


@pytest_asyncio.fixture
async def engineer_a_headers(client: AsyncClient) -> dict[str, str]:
    return await login_and_get_headers(client, "BIO-1002", "Engineer@2026!")


@pytest_asyncio.fixture
async def engineer_b_headers(client: AsyncClient) -> dict[str, str]:
    return await login_and_get_headers(client, "BIO-1004", "Engineer@2026!")
