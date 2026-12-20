"""Abstract NotificationService with strictly post-commit provider delivery."""

from __future__ import annotations

import asyncio
import json
import logging
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.models import Notification, PushSubscription, ensure_utc, utcnow
from app.ws.manager import ConnectionManager, ws_manager

try:
    from pywebpush import WebPushException, webpush as pywebpush_send
except ImportError:  # pragma: no cover - optional runtime fallback
    WebPushException = Exception  # type: ignore[assignment,misc]
    pywebpush_send = None  # type: ignore[assignment]

logger = logging.getLogger("voltguard.notifications")


@dataclass
class NotificationMessage:
    category: str  # ACCESS | SECURITY | HEALTH | MAINTENANCE | FIRE | HARDWARE
    severity: str  # INFO | WARNING | CRITICAL
    title: str
    message: str
    metadata: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class PendingNotification:
    """Immutable post-commit payload captured inside the DB transaction."""

    id: int
    created_at_iso: str
    category: str
    severity: str
    title: str
    message: str
    metadata: dict[str, Any]
    is_read: bool


class NotificationProvider(ABC):
    """Pluggable outbound notification delivery channel."""

    @abstractmethod
    async def deliver(self, db: AsyncSession, item: PendingNotification) -> None:
        """Deliver an already-committed notification to this channel."""


class WebSocketNotificationProvider(NotificationProvider):
    def __init__(self, manager: ConnectionManager) -> None:
        self._manager = manager

    async def deliver(self, db: AsyncSession, item: PendingNotification) -> None:
        await self._manager.broadcast(
            "notification",
            {
                "id": item.id,
                "created_at": item.created_at_iso,
                "category": item.category,
                "severity": item.severity,
                "title": item.title,
                "message": item.message,
                "metadata": item.metadata,
                "is_read": item.is_read,
            },
        )


def _resolve_notification_url(category: str) -> str:
    cat = (category or "").upper()
    if cat in ("FIRE", "MAINTENANCE"):
        return "/mobile?tab=safety"
    if cat == "HEALTH":
        return "/mobile?tab=assets"
    return "/mobile?tab=alerts"


def _send_single_web_push(
    subscription_info: dict[str, Any],
    data: str,
    vapid_private_key: str,
    vapid_subject: str,
    ttl: int,
    urgency: str,
) -> None:
    if pywebpush_send is None:
        raise RuntimeError("pywebpush is not installed in the backend Python environment.")
    pywebpush_send(
        subscription_info=subscription_info,
        data=data,
        vapid_private_key=vapid_private_key,
        vapid_claims={"sub": vapid_subject},
        ttl=ttl,
        timeout=10,
        headers={"Urgency": urgency},
    )


class WebPushNotificationProvider(NotificationProvider):
    """Web Push provider using VAPID + pywebpush (Browser Service Worker Push API)."""

    async def deliver(self, db: AsyncSession, item: PendingNotification) -> None:
        settings = get_settings()
        vapid_public_key = settings.vapid_public_key.strip()
        vapid_private_key = settings.vapid_private_key.strip()
        vapid_subject = settings.vapid_subject.strip() or "mailto:admin@varguard.app"

        if not settings.web_push_enabled or not vapid_public_key or not vapid_private_key:
            return

        if pywebpush_send is None:
            logger.warning("WEB_PUSH_ENABLED=true but pywebpush is not installed; skipping Web Push.")
            return

        result = await db.execute(select(PushSubscription))
        subs = list(result.scalars().all())
        if not subs:
            return

        is_critical = item.category.upper() == "FIRE" or item.severity.upper() == "CRITICAL"
        payload_dict = {
            "id": item.id,
            "created_at": item.created_at_iso,
            "title": item.title,
            "message": item.message,
            "category": item.category,
            "severity": item.severity,
            "url": _resolve_notification_url(item.category),
            "tag": f"varguard-{item.category.lower()}",
        }
        payload_json = json.dumps(payload_dict, ensure_ascii=False)
        ttl = 86400 if is_critical else 3600
        urgency = "high" if is_critical else "normal"

        async def _dispatch_one(sub: PushSubscription) -> tuple[int, bool, int | None]:
            sub_info = {
                "endpoint": sub.endpoint,
                "keys": {
                    "p256dh": sub.p256dh,
                    "auth": sub.auth,
                },
            }
            try:
                await asyncio.to_thread(
                    _send_single_web_push,
                    sub_info,
                    payload_json,
                    vapid_private_key,
                    vapid_subject,
                    ttl,
                    urgency,
                )
                return (sub.id, True, None)
            except WebPushException as exc:
                status_code = getattr(exc, "status_code", None)
                if status_code is None and getattr(exc, "response", None) is not None:
                    status_code = getattr(exc.response, "status_code", None)
                if status_code in (404, 410):
                    logger.info(
                        "Web Push subscription #%d expired (HTTP %s); scheduling cleanup.",
                        sub.id,
                        status_code,
                    )
                    return (sub.id, False, int(status_code))
                logger.warning(
                    "Web Push delivery failed for subscription #%d (HTTP %s): %s",
                    sub.id,
                    status_code,
                    exc,
                )
                return (sub.id, False, status_code)
            except Exception as exc:
                logger.warning("Web Push delivery error for subscription #%d: %s", sub.id, exc)
                return (sub.id, False, None)

        results = await asyncio.gather(*(_dispatch_one(sub) for sub in subs))
        delivered_count = sum(1 for _, ok, _ in results if ok)
        expired_ids = [sub_id for sub_id, ok, code in results if not ok and code in (404, 410)]

        if expired_ids:
            await db.execute(delete(PushSubscription).where(PushSubscription.id.in_(expired_ids)))
            await db.commit()
            logger.info("Removed %d expired Web Push subscription(s) (HTTP 404/410).", len(expired_ids))

        logger.info(
            "Web Push dispatched notification #%d [%s/%s] to %d/%d subscriber(s).",
            item.id,
            item.category,
            item.severity,
            delivered_count,
            len(subs),
        )


class FCMNotificationProvider(NotificationProvider):
    """Firebase Cloud Messaging (FCM) hook for native/background mobile push."""

    async def deliver(self, db: AsyncSession, item: PendingNotification) -> None:
        settings = get_settings()
        if not settings.fcm_enabled or not settings.fcm_project_id:
            return
        logger.info(
            "FCM hook active (project=%s): dispatching [%s/%s] %s",
            settings.fcm_project_id,
            item.category,
            item.severity,
            item.title,
        )


class NotificationService:
    """Two-phase transactional notification dispatcher.

    Phase 1 (`queue`): persists Notification row inside the active DB transaction (`flush` only).
    Phase 2 (`dispatch`): fans out to WS / Web Push / FCM strictly AFTER `await db.commit()`.
    """

    def __init__(self, providers: list[NotificationProvider] | None = None) -> None:
        self.providers: list[NotificationProvider] = providers or [
            WebSocketNotificationProvider(ws_manager),
            WebPushNotificationProvider(),
            FCMNotificationProvider(),
        ]

    async def queue(self, db: AsyncSession, msg: NotificationMessage) -> PendingNotification:
        """Stage a notification row inside the current DB transaction without broadcasting yet."""
        record = Notification(
            category=msg.category,
            severity=msg.severity,
            title=msg.title,
            message=msg.message,
            metadata_json=json.dumps(msg.metadata, ensure_ascii=False),
            is_read=False,
        )
        db.add(record)
        await db.flush()
        created_utc = ensure_utc(record.created_at) or utcnow()
        return PendingNotification(
            id=record.id,
            created_at_iso=created_utc.isoformat(),
            category=record.category,
            severity=record.severity,
            title=record.title,
            message=record.message,
            metadata=dict(msg.metadata),
            is_read=record.is_read,
        )

    async def dispatch(
        self,
        db: AsyncSession,
        pending: PendingNotification | list[PendingNotification] | None,
    ) -> None:
        """Broadcast committed notification(s) to all configured providers."""
        if pending is None:
            return
        items = [pending] if isinstance(pending, PendingNotification) else pending
        for item in items:
            for provider in self.providers:
                try:
                    await provider.deliver(db, item)
                except Exception as exc:
                    logger.warning("Notification provider %s failed: %s", type(provider).__name__, exc)


notification_service = NotificationService()
