"""Access Control state & audit logs endpoints."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import AccessLog, Engineer, ensure_utc
from app.security import ROLE_ADMIN, ROLE_SUPER_ADMIN, get_current_user
from app.services.access_control import get_or_create_access_state, serialize_access_state

router = APIRouter(prefix="/api/v1/access", tags=["Access Control"])


@router.get("/state", dependencies=[Depends(get_current_user)])
async def get_access_state(db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    state = await get_or_create_access_state(db)
    return serialize_access_state(state, include_pii=True)


@router.get("/logs")
async def list_access_logs(
    limit: int = Query(default=50, ge=1, le=200),
    current_user: Engineer = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    include_biometric_id = current_user.role in (ROLE_ADMIN, ROLE_SUPER_ADMIN)
    res = await db.execute(select(AccessLog).order_by(desc(AccessLog.timestamp)).limit(limit))
    return [
        {
            "id": log.id,
            "timestamp": ensure_utc(log.timestamp).isoformat() if log.timestamp else None,
            "event_type": log.event_type,
            "biometric_id": log.biometric_id if include_biometric_id else None,
            "auth_method": log.auth_method,
            "engineer_id": log.engineer_id,
            "engineer_name": log.engineer_name,
            "engineer_role": log.engineer_role,
            "engineer_photo_url": log.engineer_photo_url,
            "open_duration_seconds": log.open_duration_seconds,
            "message": log.message,
        }
        for log in res.scalars().all()
    ]
