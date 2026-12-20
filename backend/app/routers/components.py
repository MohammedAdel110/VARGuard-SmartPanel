"""Component & Manufacturer Datasheet CRUD + Explicit Replacement workflow."""

from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import asc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.health_engine import DatasheetSpec
from app.models import Component, Engineer, MaintenanceLog, utcnow
from app.routers.dashboard import serialize_component
from app.schemas import ComponentCreate, ComponentDatasheetUpdate, ComponentReplaceRequest
from app.security import require_admin
from app.services.notifications import NotificationMessage, notification_service
from app.ws.manager import ws_manager

router = APIRouter(prefix="/api/v1/components", tags=["Components & Datasheets"])


@router.get("")
async def list_components(db: AsyncSession = Depends(get_db)) -> list[dict[str, Any]]:
    res = await db.execute(select(Component).order_by(asc(Component.stage_number), asc(Component.id)))
    return [serialize_component(c) for c in res.scalars().all()]


@router.get("/{component_id}")
async def get_component(component_id: int, db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    comp = await db.get(Component, component_id)
    if comp is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Component not found.")
    return serialize_component(comp)


@router.post("", status_code=status.HTTP_201_CREATED, dependencies=[Depends(require_admin)])
async def create_component(
    payload: ComponentCreate,
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    existing = await db.execute(select(Component).where(Component.code == payload.code.strip().upper()))
    if existing.scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Component with code '{payload.code}' already exists.",
        )

    soh = max(0.0, min(100.0, payload.initial_soh_percent))
    consumed = ((100.0 - soh) / 100.0) * payload.expected_life_hours
    remaining = max(0.0, payload.expected_life_hours - consumed)

    comp = Component(
        code=payload.code.strip().upper(),
        name=payload.name.strip(),
        component_type=payload.component_type,
        manufacturer=payload.manufacturer.strip(),
        model_number=payload.model_number.strip(),
        stage_number=payload.stage_number,
        rated_voltage_v=payload.rated_voltage_v,
        rated_current_a=payload.rated_current_a,
        rated_capacitance_uf=payload.rated_capacitance_uf,
        rated_kvar=payload.rated_kvar,
        rated_inductance_mh=payload.rated_inductance_mh,
        detuning_factor_pct=payload.detuning_factor_pct,
        expected_life_hours=payload.expected_life_hours,
        rated_temp_c=payload.rated_temp_c,
        max_overvoltage_ratio=payload.max_overvoltage_ratio,
        max_overcurrent_ratio=payload.max_overcurrent_ratio,
        voltage_stress_exponent=payload.voltage_stress_exponent,
        current_stress_exponent=payload.current_stress_exponent,
        thermal_doubling_c=payload.thermal_doubling_c,
        harmonic_thd_limit_pct=payload.harmonic_thd_limit_pct,
        soh_percent=soh,
        consumed_life_hours=consumed,
        remaining_useful_life_hours=remaining,
        stress_status="NOMINAL",
    )
    db.add(comp)
    await db.commit()
    await db.refresh(comp)

    serialized = serialize_component(comp)
    await ws_manager.broadcast("component_update", serialized)
    return serialized


@router.patch("/{component_id}/datasheet", dependencies=[Depends(require_admin)])
async def update_component_datasheet(
    component_id: int,
    payload: ComponentDatasheetUpdate,
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    comp = await db.get(Component, component_id)
    if comp is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Component not found.")

    updates = payload.model_dump(exclude_unset=True)
    for field_name, val in updates.items():
        setattr(comp, field_name, val)

    try:
        DatasheetSpec(
            component_type=comp.component_type,  # type: ignore[arg-type]
            rated_voltage_v=comp.rated_voltage_v,
            rated_current_a=comp.rated_current_a,
            expected_life_hours=comp.expected_life_hours,
            rated_temp_c=comp.rated_temp_c,
            rated_capacitance_uf=comp.rated_capacitance_uf,
            detuning_factor_pct=comp.detuning_factor_pct,
            max_overvoltage_ratio=comp.max_overvoltage_ratio,
            max_overcurrent_ratio=comp.max_overcurrent_ratio,
            voltage_stress_exponent=comp.voltage_stress_exponent,
            current_stress_exponent=comp.current_stress_exponent,
            thermal_doubling_c=comp.thermal_doubling_c,
            harmonic_thd_limit_pct=comp.harmonic_thd_limit_pct,
        )
    except ValueError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc))

    comp.remaining_useful_life_hours = round((comp.soh_percent / 100.0) * comp.expected_life_hours, 2)
    comp.updated_at = utcnow()
    await db.commit()
    await db.refresh(comp)

    serialized = serialize_component(comp)
    await ws_manager.broadcast("component_update", serialized)
    return serialized


@router.post("/{component_id}/replace")
async def replace_component(
    component_id: int,
    payload: ComponentReplaceRequest,
    current_user: Engineer = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Explicit Component Replaced workflow — the ONLY way SoH can reset to 100.0%."""
    comp = await db.get(Component, component_id)
    if comp is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Component not found.")

    engineer = current_user
    if payload.engineer_id is not None and payload.engineer_id != current_user.id:
        chosen = await db.get(Engineer, payload.engineer_id)
        if chosen is None or not chosen.is_active:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Authorized engineer not found.")
        engineer = chosen

    now = utcnow()
    prev_soh = comp.soh_percent

    comp.soh_percent = 100.0
    comp.consumed_life_hours = 0.0
    comp.remaining_useful_life_hours = comp.expected_life_hours
    comp.stress_status = "NOMINAL"
    comp.last_alerted_threshold = 100
    comp.last_replaced_at = now
    comp.updated_at = now

    log = MaintenanceLog(
        performed_at=now,
        maintenance_type="COMPONENT_REPLACEMENT",
        engineer_id=engineer.id,
        engineer_name=engineer.full_name,
        signature=payload.signature.strip(),
        component_id=comp.id,
        component_code=comp.code,
        notes=f"Replaced {comp.code} (previous SoH: {prev_soh:.1f}%). {payload.notes.strip()}",
        checklist_json=json.dumps(["De-energized & discharged capacitor", "Installed rated unit", "Torqued terminals"]),
    )
    db.add(log)
    await db.flush()

    pending = await notification_service.queue(
        db,
        NotificationMessage(
            category="MAINTENANCE",
            severity="INFO",
            title=f"Component Replaced: {comp.code}",
            message=f"{comp.name} ({comp.code}) replaced by {engineer.full_name}. Health reset from {prev_soh:.1f}% to 100.0%.",
            metadata={
                "component_id": comp.id,
                "component_code": comp.code,
                "previous_soh": round(prev_soh, 2),
                "engineer_id": engineer.id,
                "engineer_name": engineer.full_name,
            },
        ),
    )
    await db.commit()
    await notification_service.dispatch(db, pending)
    await db.refresh(comp)

    serialized = serialize_component(comp)
    await ws_manager.broadcast("component_update", serialized)
    return serialized


@router.delete(
    "/{component_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_admin)],
)
async def delete_component(component_id: int, db: AsyncSession = Depends(get_db)) -> None:
    comp = await db.get(Component, component_id)
    if comp is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Component not found.")
    await db.delete(comp)
    await db.commit()
