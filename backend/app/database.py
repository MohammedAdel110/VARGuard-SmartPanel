"""Async SQLAlchemy 2.0 database engine and session factory."""

from __future__ import annotations

from collections.abc import AsyncGenerator
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy import event, text

from app.config import get_settings


class Base(DeclarativeBase):
    """Declarative base for all ORM models."""


def create_engine_for_url(database_url: str) -> AsyncEngine:
    connect_args: dict[str, object] = {}
    if database_url.startswith("sqlite"):
        connect_args["check_same_thread"] = False

    engine = create_async_engine(
        database_url,
        echo=False,
        future=True,
        connect_args=connect_args,
    )

    # Enable SQLite foreign keys & WAL mode for concurrent reliability
    if database_url.startswith("sqlite"):
        @event.listens_for(engine.sync_engine, "connect")
        def _set_sqlite_pragma(dbapi_connection, _connection_record):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.execute("PRAGMA journal_mode=WAL")
            cursor.execute("PRAGMA busy_timeout=5000")
            cursor.close()

    return engine


_settings = get_settings()
engine: AsyncEngine = create_engine_for_url(_settings.database_url)
async_session_factory: async_sessionmaker[AsyncSession] = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


async def _run_sqlite_auto_migrations(conn) -> None:
    """Safely migrate existing SQLite databases to include RBAC columns on engineers."""
    if conn.dialect.name != "sqlite":
        return

    res = await conn.execute(text("PRAGMA table_info(engineers)"))
    columns = {row[1] for row in res.fetchall()}
    if not columns:
        return

    if "team" not in columns:
        await conn.execute(
            text("ALTER TABLE engineers ADD COLUMN team VARCHAR(120) NOT NULL DEFAULT 'Team A'")
        )

    if "password_hash" not in columns:
        await conn.execute(
            text("ALTER TABLE engineers ADD COLUMN password_hash VARCHAR(255) NOT NULL DEFAULT ''")
        )

    if "token_version" not in columns:
        await conn.execute(
            text("ALTER TABLE engineers ADD COLUMN token_version INTEGER NOT NULL DEFAULT 1")
        )

    # Normalize any legacy free-text role strings into canonical RBAC roles
    await conn.execute(
        text(
            """
            UPDATE engineers
            SET role = CASE WHEN is_admin = 1 THEN 'ADMIN' ELSE 'ENGINEER' END
            WHERE role IS NULL OR role NOT IN ('SUPER_ADMIN', 'ADMIN', 'ENGINEER')
            """
        )
    )
    await conn.execute(
        text(
            """
            UPDATE engineers
            SET team = 'Team A'
            WHERE team IS NULL OR TRIM(team) = ''
            """
        )
    )
    await conn.execute(
        text(
            """
            UPDATE engineers
            SET is_admin = CASE WHEN role IN ('SUPER_ADMIN', 'ADMIN') THEN 1 ELSE 0 END
            """
        )
    )


async def init_db(target_engine: AsyncEngine | None = None) -> None:
    """Create all tables if they do not exist and apply safe SQLite column migrations."""
    eng = target_engine or engine
    # Import models so metadata is populated
    import app.models  # noqa: F401

    async with eng.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        await _run_sqlite_auto_migrations(conn)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """FastAPI dependency yielding an async database session."""
    async with async_session_factory() as session:
        yield session
