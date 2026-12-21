"""Notification feed, read receipts, and Web Push subscription endpoints."""

from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import delete, desc, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.database import get_db
from app.models import Engineer, Notification, PushSubscription, ensure_utc
from app.schemas import PushSubscriptionRequest
from app.security import ROLE_ADMIN, ROLE_SUPER_ADMIN, get_current_user

router = APIRouter(prefix="/api/v1/notifications", tags=["Notifications"])


class PushUnsubscribeRequest(BaseModel):
    endpoint: str = Field(..., min_length=10, max_length=2048)


@router.get("/push-config")
async def get_web_push_config() -> dict[str, Any]:
    """Expose public Web Push capability & VAPID public key (never exposes private key)."""
    settings = get_settings()
    pub = settings.vapid_public_key.strip()
    priv = settings.vapid_private_key.strip()
    return {
        "enabled": bool(settings.web_push_enabled and pub and priv),
        "vapid_public_key": pub or None,
    }


@router.get("")
async def list_notifications(
    category: str | None = Query(default=None),
    unread_only: bool = Query(default=False),
    limit: int = Query(default=60, ge=1, le=200),
    current_user: Engineer = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    include_biometric_id = current_user.role in (ROLE_ADMIN, ROLE_SUPER_ADMIN)
    stmt = select(Notification).order_by(desc(Notification.created_at), desc(Notification.id))
    if category:
        stmt = stmt.where(Notification.category == category.upper())
    if unread_only:
        stmt = stmt.where(Notification.is_read.is_(False))
    stmt = stmt.limit(limit)

    res = await db.execute(stmt)
    items: list[dict[str, Any]] = []
    for n in res.scalars().all():
        metadata = json.loads(n.metadata_json or "{}")
        if not include_biometric_id and isinstance(metadata, dict):
            metadata.pop("biometric_id", None)
        items.append(
            {
                "id": n.id,
                "created_at": ensure_utc(n.created_at).isoformat() if n.created_at else None,
                "category": n.category,
                "severity": n.severity,
                "title": n.title,
                "message": n.message,
                "metadata": metadata,
                "is_read": n.is_read,
            }
        )
    return items


@router.post("/{notification_id}/read", dependencies=[Depends(get_current_user)])
async def mark_notification_read(
    notification_id: int,
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    notif = await db.get(Notification, notification_id)
    if notif is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found.")
    notif.is_read = True
    await db.commit()
    return {"id": notif.id, "is_read": True}


@router.post("/read-all", dependencies=[Depends(get_current_user)])
async def mark_all_notifications_read(db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    await db.execute(update(Notification).where(Notification.is_read.is_(False)).values(is_read=True))
    await db.commit()
    return {"status": "ok"}


@router.post("/subscribe", status_code=status.HTTP_201_CREATED, dependencies=[Depends(get_current_user)])
async def subscribe_web_push(
    payload: PushSubscriptionRequest,
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    existing = await db.execute(
        select(PushSubscription).where(PushSubscription.endpoint == payload.endpoint)
    )
    sub = existing.scalar_one_or_none()
    if sub is None:
        sub = PushSubscription(
            endpoint=payload.endpoint,
            p256dh=payload.p256dh,
            auth=payload.auth,
            device_label=payload.device_label,
        )
        db.add(sub)
    else:
        sub.p256dh = payload.p256dh
        sub.auth = payload.auth
        sub.device_label = payload.device_label
    await db.commit()
    return {"status": "subscribed", "endpoint": sub.endpoint}


@router.post("/unsubscribe", dependencies=[Depends(get_current_user)])
async def unsubscribe_web_push(
    payload: PushUnsubscribeRequest,
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    await db.execute(delete(PushSubscription).where(PushSubscription.endpoint == payload.endpoint.strip()))
    await db.commit()
    return {"status": "unsubscribed"}
