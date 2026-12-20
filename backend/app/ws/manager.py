"""Realtime WebSocket broadcast manager with non-blocking parallel delivery."""

from __future__ import annotations

import asyncio
import logging
from typing import Any

from fastapi import WebSocket

from app.models import utcnow

logger = logging.getLogger("voltguard.ws")

WS_SEND_TIMEOUT_SECONDS = 2.0


class ConnectionManager:
    """Manages live WebSocket clients for Kiosk HMI, Mobile PWA, and Simulator."""

    def __init__(self, send_timeout_seconds: float = WS_SEND_TIMEOUT_SECONDS) -> None:
        self._connections: set[WebSocket] = set()
        self._lock = asyncio.Lock()
        self._send_timeout = send_timeout_seconds

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        async with self._lock:
            self._connections.add(websocket)
        logger.debug("WebSocket client connected (total=%d)", len(self._connections))

    async def disconnect(self, websocket: WebSocket) -> None:
        async with self._lock:
            self._connections.discard(websocket)
        logger.debug("WebSocket client disconnected (total=%d)", len(self._connections))

    @property
    def active_count(self) -> int:
        return len(self._connections)

    async def _send_safe(self, ws: WebSocket, envelope: dict[str, Any]) -> WebSocket | None:
        """Send JSON envelope with bounded timeout; return ws if stalled/broken for pruning."""
        try:
            await asyncio.wait_for(ws.send_json(envelope), timeout=self._send_timeout)
            return None
        except Exception:
            return ws

    async def send_personal(self, websocket: WebSocket, event: str, data: dict[str, Any]) -> None:
        envelope = {
            "event": event,
            "timestamp": utcnow().isoformat(),
            "data": data,
        }
        failed = await self._send_safe(websocket, envelope)
        if failed is not None:
            await self.disconnect(failed)

    async def broadcast(self, event: str, data: dict[str, Any]) -> None:
        async with self._lock:
            targets = list(self._connections)
        if not targets:
            return

        envelope = {
            "event": event,
            "timestamp": utcnow().isoformat(),
            "data": data,
        }
        results = await asyncio.gather(
            *(self._send_safe(ws, envelope) for ws in targets),
            return_exceptions=False,
        )
        stale = [ws for ws in results if ws is not None]

        if stale:
            async with self._lock:
                for ws in stale:
                    self._connections.discard(ws)


ws_manager = ConnectionManager()
