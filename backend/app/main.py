"""VoltGuard Smart Panel — FastAPI Core Application Entrypoint."""

from __future__ import annotations

import asyncio
import json
import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from app.config import REPO_ROOT, get_settings
from app.database import async_session_factory, init_db
from app.routers import (
    access,
    auth,
    components,
    dashboard,
    engineers,
    fire,
    hardware,
    maintenance,
    notifications,
    simulator,
)
from app.security import resolve_user_from_token
from app.seed import seed_database
from app.services.telemetry import log_telemetry_anomaly
from app.services.watchdog import watchdog_loop
from app.ws.manager import ws_manager

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)-7s | %(name)s | %(message)s",
)
logger = logging.getLogger("voltguard.main")


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    settings.validate_runtime_security()
    settings.uploads_path.mkdir(parents=True, exist_ok=True)

    await init_db()
    async with async_session_factory() as db:
        await seed_database(db)

    watchdog_task: asyncio.Task | None = None
    if not settings.disable_background_watchdog:
        watchdog_task = asyncio.create_task(
            watchdog_loop(
                session_factory=async_session_factory,
                poll_interval_seconds=settings.watchdog_poll_interval_seconds,
            )
        )

    logger.info(
        "%s backend ready (Panel ID: %s)",
        settings.panel_config.get("brandName", "VARGuard Smart Panel"),
        settings.panel_config.get("panelId", "PANEL-01"),
    )
    try:
        yield
    finally:
        if watchdog_task is not None:
            watchdog_task.cancel()
            try:
                await watchdog_task
            except asyncio.CancelledError:
                pass


def _mount_frontend_spa(app: FastAPI, frontend_dist: Path) -> None:
    """Serve built Vite frontend & PWA assets on single port when `frontend/dist/index.html` exists.

    Explicitly serves `/assets/*`, `/sw.js` (`Cache-Control: no-cache`), `/manifest.json`,
    PWA icons, and SPA routes (`/`, `/kiosk`, `/mobile`, `/simulator`) without intercepting
    `/api/*`, `/ws/*`, `/uploads/*`, `/health`, `/docs`, `/redoc`, or `/openapi.json`.
    """
    index_html = frontend_dist / "index.html"
    if not index_html.is_file():
        return

    assets_dir = frontend_dist / "assets"
    if assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="frontend-assets")

    sw_file = frontend_dist / "sw.js"
    if sw_file.is_file():

        @app.get("/sw.js", include_in_schema=False)
        async def serve_service_worker():
            return FileResponse(
                sw_file,
                media_type="application/javascript",
                headers={
                    "Cache-Control": "no-cache",
                    "Service-Worker-Allowed": "/",
                },
            )

    manifest_file = frontend_dist / "manifest.json"
    if manifest_file.is_file():

        @app.get("/manifest.json", include_in_schema=False)
        async def serve_manifest():
            return FileResponse(
                manifest_file,
                media_type="application/manifest+json",
                headers={"Cache-Control": "no-cache"},
            )

    root_icon_specs: tuple[tuple[str, str], ...] = (
        ("icon-192.png", "image/png"),
        ("icon-512.png", "image/png"),
        ("varguard-icon.svg", "image/svg+xml"),
        ("favicon.ico", "image/x-icon"),
    )
    for filename, media_type in root_icon_specs:
        icon_file = frontend_dist / filename
        if icon_file.is_file():

            def _make_icon_handler(file_path: Path, mime: str):
                async def _serve_icon():
                    return FileResponse(file_path, media_type=mime)

                return _serve_icon

            app.add_api_route(
                f"/{filename}",
                _make_icon_handler(icon_file, media_type),
                methods=["GET"],
                include_in_schema=False,
            )

    async def serve_spa_index():
        return FileResponse(
            index_html,
            media_type="text/html",
            headers={"Cache-Control": "no-cache"},
        )

    for spa_route in (
        "/",
        "/login",
        "/login/{subpath:path}",
        "/kiosk",
        "/kiosk/{subpath:path}",
        "/mobile",
        "/mobile/{subpath:path}",
        "/simulator",
        "/simulator/{subpath:path}",
    ):
        app.add_api_route(
            spa_route,
            serve_spa_index,
            methods=["GET"],
            include_in_schema=False,
        )

    logger.info("Serving built frontend SPA & PWA assets from %s", frontend_dist)


def create_app(frontend_dist_dir: Path | None = None) -> FastAPI:
    settings = get_settings()
    settings.validate_runtime_security()
    brand_name = str(settings.panel_config.get("brandName", "VARGuard Smart Panel"))

    app = FastAPI(
        title=f"{brand_name} API",
        description=(
            "Smart Power Factor Correction (Capacitor Bank & Detuned Reactor) Panel "
            "Monitoring, Biometric Access Control & Fire Safety Backend."
        ),
        version="1.0.0",
        lifespan=lifespan,
    )

    origins = settings.cors_origins_list
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_credentials=(origins != ["*"]),
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def add_security_headers(request: Request, call_next):
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("Referrer-Policy", "no-referrer")
        response.headers.setdefault("X-Frame-Options", "DENY")
        return response

    # Static serving for validated engineer photos & SVG fallback avatars
    app.mount("/uploads", StaticFiles(directory=str(settings.uploads_path)), name="uploads")

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(request: Request, exc: RequestValidationError):
        """Return structured HTTP 422 and audit-log invalid hardware payloads safely."""
        errors = exc.errors()
        sanitized_errors = [
            {
                "loc": list(e.get("loc", [])),
                "msg": str(e.get("msg", "")),
                "type": str(e.get("type", "")),
            }
            for e in errors
        ]

        if request.url.path.startswith("/api/v1/hardware/"):
            try:
                raw_body = (await request.body()).decode("utf-8", errors="replace")
            except Exception:
                raw_body = "<unreadable>"
            try:
                # Resolve session factory dynamically so test overrides also capture anomalies
                session_getter = app.dependency_overrides.get(dashboard.get_db)
                if session_getter is not None:
                    gen = session_getter()
                    db = await anext(gen)
                    try:
                        await log_telemetry_anomaly(
                            db,
                            endpoint=request.url.path,
                            reason=json.dumps(sanitized_errors, ensure_ascii=False),
                            raw_payload=raw_body,
                        )
                    finally:
                        await gen.aclose()
                else:
                    async with async_session_factory() as db:
                        await log_telemetry_anomaly(
                            db,
                            endpoint=request.url.path,
                            reason=json.dumps(sanitized_errors, ensure_ascii=False),
                            raw_payload=raw_body,
                        )
            except Exception as log_exc:
                logger.warning("Failed to persist telemetry anomaly: %s", log_exc)

            logger.warning("Rejected invalid hardware payload on %s: %s", request.url.path, sanitized_errors)

        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            content={
                "error": "validation_error",
                "message": "Payload failed strict validation rules.",
                "detail": sanitized_errors,
            },
        )

    # Register API routers
    app.include_router(auth.router)
    app.include_router(hardware.router)
    app.include_router(dashboard.router)
    app.include_router(components.router)
    app.include_router(engineers.router)
    app.include_router(access.router)
    app.include_router(fire.router)
    app.include_router(maintenance.router)
    app.include_router(notifications.router)
    app.include_router(simulator.router)

    @app.get("/health", tags=["Health"])
    @app.get("/api/v1/health", tags=["Health"])
    async def health_check():
        return {
            "status": "ok",
            "brand": settings.panel_config.get("brandName", "VARGuard Smart Panel"),
            "panel_id": settings.panel_config.get("panelId", "PANEL-01"),
            "websocket_clients": ws_manager.active_count,
        }

    @app.websocket("/ws/live")
    async def websocket_live(websocket: WebSocket):
        runtime_settings = get_settings()
        has_token_param = "token" in websocket.query_params
        raw_token = websocket.query_params.get("token", "").strip()
        auth_header = websocket.headers.get("authorization", "").strip()
        explicit_token_provided = has_token_param or bool(auth_header)
        if not raw_token and auth_header.lower().startswith("bearer "):
            raw_token = auth_header[7:].strip()

        async def _load_auth_and_snapshot():
            async def _resolve(db):
                user = await resolve_user_from_token(raw_token, db) if raw_token else None
                if explicit_token_provided and user is None:
                    return (
                        False,
                        None,
                        None,
                        None,
                        4401,
                        "Invalid, expired, or revoked authentication token.",
                    )
                is_auth = user is not None
                if runtime_settings.ws_require_auth and not is_auth:
                    return (
                        False,
                        None,
                        None,
                        None,
                        status.WS_1008_POLICY_VIOLATION,
                        "Authentication required.",
                    )
                snap = await dashboard.build_system_snapshot(db, authenticated=is_auth)
                return (
                    is_auth,
                    (user.id if user is not None else None),
                    (user.role if user is not None else None),
                    snap,
                    None,
                    None,
                )

            session_getter = app.dependency_overrides.get(dashboard.get_db)
            if session_getter is not None:
                gen = session_getter()
                db = await anext(gen)
                try:
                    return await _resolve(db)
                finally:
                    await gen.aclose()
            else:
                async with async_session_factory() as db:
                    return await _resolve(db)

        is_authenticated, user_id, user_role, snap, reject_code, reject_reason = await _load_auth_and_snapshot()
        if reject_code is not None or snap is None:
            await websocket.close(
                code=reject_code or status.WS_1008_POLICY_VIOLATION,
                reason=reject_reason or "Authentication required.",
            )
            return

        await ws_manager.connect(
            websocket,
            authenticated=is_authenticated,
            user_id=user_id,
            role=user_role,
        )
        try:
            await ws_manager.send_personal(websocket, "snapshot", snap)

            while True:
                msg = await websocket.receive_text()
                if msg.strip().lower() == "ping":
                    await ws_manager.send_personal(websocket, "pong", {"ok": True})
        except WebSocketDisconnect:
            await ws_manager.disconnect(websocket)
        except Exception:
            await ws_manager.disconnect(websocket)

    dist_dir = frontend_dist_dir if frontend_dist_dir is not None else (REPO_ROOT / "frontend" / "dist")
    _mount_frontend_spa(app, dist_dir)

    return app


app = create_app()
