"""Realtime WebSocket broadcast manager with non-blocking parallel delivery and PII sanitization."""

from __future__ import annotations

import asyncio
import logging
from typing import Any

from fastapi import WebSocket

from app.models import utcnow
from app.security import ROLE_ENGINEER

logger = logging.getLogger("voltguard.ws")

WS_SEND_TIMEOUT_SECONDS = 2.0

_PUBLIC_ACCESS_EVENT_MESSAGES: dict[str, str] = {
    "AUTHORIZED_OPEN": "Panel door opened.",
    "PANEL_CLOSED": "Panel door closed.",
    "UNAUTHORIZED_ATTEMPT": "Unauthorized access attempt detected.",
    "DOOR_AJAR": "Panel door left ajar.",
}


def sanitize_ws_event_for_public(event: str, data: dict[str, Any]) -> dict[str, Any] | None:
    """Strip PII from live WebSocket broadcast payloads destined for unauthenticated `/kiosk` sockets.

    Returns `None` when the event should only be delivered to authenticated clients.
    """
    if event == "notification":
        # Notification feed contains engineer names, biometric IDs, and operational audit notes
        return None

    if event == "fire_alarm_update":
        sanitized = dict(data)
        sanitized["acknowledged_by_engineer_id"] = None
        sanitized["acknowledged_by_name"] = None
        sanitized["last_reset_by_name"] = None
        return sanitized

    if event == "access_event":
        event_type = str(data.get("event_type", ""))
        raw_state = data.get("access_state")
        sanitized_state: dict[str, Any] | None = None
        if isinstance(raw_state, dict):
            sanitized_state = dict(raw_state)
            sanitized_state["opened_by_engineer_id"] = None
            sanitized_state["opened_by_name"] = None
            sanitized_state["opened_by_role"] = None
            sanitized_state["opened_by_photo_url"] = None

        public_payload: dict[str, Any] = {
            "event_type": event_type,
            "message": _PUBLIC_ACCESS_EVENT_MESSAGES.get(event_type, "Panel access state updated."),
            "open_duration_seconds": data.get("open_duration_seconds"),
            "access_state": sanitized_state,
        }
        if "log_id" in data:
            public_payload["log_id"] = data["log_id"]
        return public_payload

    return data


def sanitize_ws_event_for_engineer(event: str, data: dict[str, Any]) -> dict[str, Any]:
    """Strip biometric_id from live notification broadcasts sent to ENGINEER sockets."""
    if event == "notification":
        raw_metadata = data.get("metadata")
        if isinstance(raw_metadata, dict) and "biometric_id" in raw_metadata:
            sanitized = dict(data)
            sanitized_metadata = dict(raw_metadata)
            sanitized_metadata.pop("biometric_id", None)
            sanitized["metadata"] = sanitized_metadata
            return sanitized
    return data


class ConnectionManager:
    """Manages live WebSocket clients for Kiosk HMI, Mobile PWA, and Simulator."""

    def __init__(self, send_timeout_seconds: float = WS_SEND_TIMEOUT_SECONDS) -> None:
        # Maps WebSocket -> (is_authenticated, user_id, role)
        self._connections: dict[WebSocket, tuple[bool, int | None, str | None]] = {}
        self._lock = asyncio.Lock()
        self._send_timeout = send_timeout_seconds

    async def connect(
        self,
        websocket: WebSocket,
        *,
        authenticated: bool = False,
        user_id: int | None = None,
        role: str | None = None,
    ) -> None:
        await websocket.accept()
        is_auth = bool(authenticated)
        tracked_uid = user_id if is_auth else None
        tracked_role = role if is_auth else None
        async with self._lock:
            self._connections[websocket] = (is_auth, tracked_uid, tracked_role)
        logger.debug(
            "WebSocket client connected (authenticated=%s, user_id=%s, role=%s, total=%d)",
            is_auth,
            tracked_uid,
            tracked_role,
            len(self._connections),
        )

    async def disconnect(self, websocket: WebSocket) -> None:
        async with self._lock:
            self._connections.pop(websocket, None)
        logger.debug("WebSocket client disconnected (total=%d)", len(self._connections))

    async def disconnect_user(
        self,
        user_id: int,
        reason: str = "Session revoked.",
    ) -> int:
        """Immediately close and prune all active WebSocket connections belonging to `user_id`."""
        async with self._lock:
            user_sockets = [
                ws for ws, (_is_auth, uid, _role) in self._connections.items() if uid == user_id
            ]
            for ws in user_sockets:
                self._connections.pop(ws, None)

        if not user_sockets:
            return 0

        async def _close_safe(ws: WebSocket) -> None:
            try:
                await asyncio.wait_for(
                    ws.close(code=4401, reason=reason),
                    timeout=self._send_timeout,
                )
            except Exception:
                pass

        await asyncio.gather(*(_close_safe(ws) for ws in user_sockets), return_exceptions=False)
        logger.info(
            "Disconnected %d active WebSocket(s) for user_id=%d (reason=%s)",
            len(user_sockets),
            user_id,
            reason,
        )
        return len(user_sockets)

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
            targets = list(self._connections.items())
        if not targets:
            return

        ts = utcnow().isoformat()
        auth_envelope = {
            "event": event,
            "timestamp": ts,
            "data": data,
        }
        engineer_data = sanitize_ws_event_for_engineer(event, data)
        engineer_envelope = (
            auth_envelope
            if engineer_data is data
            else {
                "event": event,
                "timestamp": ts,
                "data": engineer_data,
            }
        )
        public_data = sanitize_ws_event_for_public(event, data)
        public_envelope = (
            {
                "event": event,
                "timestamp": ts,
                "data": public_data,
            }
            if public_data is not None
            else None
        )

        coros = []
        for ws, (is_auth, _uid, role) in targets:
            if is_auth:
                envelope = engineer_envelope if role == ROLE_ENGINEER else auth_envelope
                coros.append(self._send_safe(ws, envelope))
            elif public_envelope is not None:
                coros.append(self._send_safe(ws, public_envelope))

        if not coros:
            return

        results = await asyncio.gather(*coros, return_exceptions=False)
        stale = [ws for ws in results if ws is not None]

        if stale:
            async with self._lock:
                for ws in stale:
                    self._connections.pop(ws, None)


ws_manager = ConnectionManager()
