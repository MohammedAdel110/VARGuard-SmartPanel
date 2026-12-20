"""Unit tests for the isolated pure-Python Health Engine (health_engine.py)."""

from __future__ import annotations

import math
import pytest

from app.health_engine import (
    DatasheetSpec,
    OperatingSample,
    compute_acceleration_factor,
    evaluate_component_health,
)


def _cap_spec() -> DatasheetSpec:
    return DatasheetSpec(
        component_type="CAPACITOR",
        rated_voltage_v=440.0,
        rated_current_a=32.8,
        rated_capacitance_uf=411.0,
        expected_life_hours=130000.0,
        rated_temp_c=45.0,
    )


def _reactor_spec() -> DatasheetSpec:
    return DatasheetSpec(
        component_type="DETUNED_REACTOR",
        rated_voltage_v=400.0,
        rated_current_a=144.3,
        detuning_factor_pct=7.0,
        expected_life_hours=175000.0,
        rated_temp_c=55.0,
    )


def test_nominal_capacitor_aging_matches_rated_curve():
    spec = _cap_spec()
    sample = OperatingSample(
        voltage_v=440.0,
        current_a=32.8,
        temperature_c=45.0,
        thd_voltage_pct=2.0,
        dt_seconds=3600.0,  # 1 hour
    )
    af, status = compute_acceleration_factor(spec, sample)
    assert math.isclose(af, 1.0, rel_tol=1e-6)
    assert status == "NOMINAL"

    result = evaluate_component_health(spec, sample, previous_soh_percent=100.0)
    expected_soh = 100.0 - (1.0 / 130000.0) * 100.0
    assert math.isclose(result.soh_percent, expected_soh, abs_tol=1e-4)
    assert result.stress_status == "NOMINAL"


def test_overvoltage_and_thermal_stress_accelerate_degradation():
    spec = _cap_spec()
    # +15% overvoltage AND +10°C above rated temp
    stress_sample = OperatingSample(
        voltage_v=440.0 * 1.15,
        current_a=36.0,
        temperature_c=55.0,
        thd_voltage_pct=7.0,
        dt_seconds=3600.0,
    )
    af, status = compute_acceleration_factor(spec, stress_sample)
    # (1.15)^7 ≈ 2.66 * (36/32.8)^2 ≈ 1.20 * 2.0 (thermal) * 1.16 (THD) ≈ 7.4+
    assert af > 6.5
    assert status in ("OVERSTRESS", "CRITICAL")

    res = evaluate_component_health(spec, stress_sample, previous_soh_percent=95.0)
    assert res.soh_percent < 95.0
    assert res.effective_aging_hours_delta > 6.5


def test_detuned_reactor_current_overload_aging():
    spec = _reactor_spec()
    nominal = OperatingSample(voltage_v=400.0, current_a=144.3, temperature_c=55.0, dt_seconds=3600.0)
    overload = OperatingSample(voltage_v=405.0, current_a=195.0, temperature_c=72.0, thd_voltage_pct=12.0, dt_seconds=3600.0)

    af_nom, st_nom = compute_acceleration_factor(spec, nominal)
    af_ovl, st_ovl = compute_acceleration_factor(spec, overload)
    assert math.isclose(af_nom, 1.0, rel_tol=1e-3)
    assert st_nom == "NOMINAL"
    assert af_ovl > 5.0
    assert st_ovl in ("OVERSTRESS", "CRITICAL")


def test_soh_is_strictly_clamped_and_monotonic_non_increasing():
    spec = _cap_spec()
    idle = OperatingSample(voltage_v=0.0, current_a=0.0, temperature_c=25.0, dt_seconds=1.0, is_energized=False)

    # Even with zero stress or huge time-lapse, SoH stays in [0, prev_soh]
    res1 = evaluate_component_health(spec, idle, previous_soh_percent=82.5)
    assert 0.0 <= res1.soh_percent <= 82.5

    # Massive time-lapse cannot push SoH below 0.0
    heavy = OperatingSample(voltage_v=520.0, current_a=45.0, temperature_c=75.0, dt_seconds=3600.0)
    res2 = evaluate_component_health(spec, heavy, previous_soh_percent=5.0, time_lapse_multiplier=1_000_000.0)
    assert res2.soh_percent == 0.0

    # Input above 100 is sanitized down to 100
    res3 = evaluate_component_health(spec, idle, previous_soh_percent=120.0)
    assert res3.soh_percent <= 100.0


def test_invalid_datasheet_and_sample_values_raise_value_error():
    with pytest.raises(ValueError):
        DatasheetSpec(
            component_type="CAPACITOR",
            rated_voltage_v=-440.0,
            rated_current_a=32.8,
            rated_capacitance_uf=411.0,
            expected_life_hours=130000.0,
        )

    with pytest.raises(ValueError):
        # Capacitor missing rated_capacitance_uf
        DatasheetSpec(
            component_type="CAPACITOR",
            rated_voltage_v=440.0,
            rated_current_a=32.8,
            expected_life_hours=130000.0,
        )

    with pytest.raises(ValueError):
        # Detuned reactor missing detuning_factor_pct
        DatasheetSpec(
            component_type="DETUNED_REACTOR",
            rated_voltage_v=400.0,
            rated_current_a=144.3,
            expected_life_hours=175000.0,
        )

    with pytest.raises(ValueError):
        OperatingSample(voltage_v=float("nan"), current_a=10.0, temperature_c=35.0)

    with pytest.raises(ValueError):
        OperatingSample(voltage_v=400.0, current_a=float("inf"), temperature_c=35.0)

    with pytest.raises(ValueError):
        OperatingSample(voltage_v=-1.0, current_a=10.0, temperature_c=35.0)
