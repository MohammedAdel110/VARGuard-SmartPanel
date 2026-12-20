"""Isolated Electrical Health Engine (Pure Python — Zero Framework Dependencies).

Computes State of Health (SoH %) and Remaining Useful Life (RUL) for:
  1. Power Factor Correction Capacitors (IEC 60831-1 Inverse Power Law + Arrhenius)
  2. Detuned Filter Reactors (IEEE C57.91 / Montsinger Thermal-Current Law)

Design Invariants:
  - Strictly validates all datasheet and live operating inputs (finite, physically valid).
  - Strictly clamps SoH to [0.0, 100.0].
  - Strictly monotonic non-increasing: SoH can NEVER jump upward during telemetry
    updates; only an explicit component replacement resets SoH to 100.0%.
  - Completely isolated so the Electrical Engineering team can tune exponents or
    substitute exact manufacturer life curves without touching API or DB code.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Literal

ComponentKind = Literal["CAPACITOR", "DETUNED_REACTOR"]
StressStatus = Literal["IDLE", "NOMINAL", "ELEVATED", "OVERSTRESS", "CRITICAL"]

# Guardrail cap for single-tick physics acceleration factor to prevent float overflow
MAX_PHYSICAL_ACCELERATION_FACTOR = 5000.0
SHELF_AGING_FACTOR = 0.01  # Minimal aging when breaker/contactor is open (de-energized)


@dataclass(frozen=True)
class DatasheetSpec:
    """Validated manufacturer datasheet specifications for a PFC component."""

    component_type: ComponentKind
    rated_voltage_v: float
    rated_current_a: float
    expected_life_hours: float
    rated_temp_c: float = 45.0
    rated_capacitance_uf: float | None = None
    detuning_factor_pct: float | None = None
    max_overvoltage_ratio: float = 1.10
    max_overcurrent_ratio: float = 1.30
    voltage_stress_exponent: float = 7.0
    current_stress_exponent: float = 2.0
    thermal_doubling_c: float = 10.0
    harmonic_thd_limit_pct: float = 5.0

    def __post_init__(self) -> None:
        _require_positive_finite(self.rated_voltage_v, "rated_voltage_v")
        _require_positive_finite(self.rated_current_a, "rated_current_a")
        _require_positive_finite(self.expected_life_hours, "expected_life_hours")
        _require_finite(self.rated_temp_c, "rated_temp_c")
        if not (-20.0 <= self.rated_temp_c <= 150.0):
            raise ValueError("rated_temp_c must be within [-20, 150] °C")
        _require_positive_finite(self.max_overvoltage_ratio, "max_overvoltage_ratio")
        _require_positive_finite(self.max_overcurrent_ratio, "max_overcurrent_ratio")
        _require_positive_finite(self.voltage_stress_exponent, "voltage_stress_exponent")
        _require_positive_finite(self.current_stress_exponent, "current_stress_exponent")
        _require_positive_finite(self.thermal_doubling_c, "thermal_doubling_c")
        _require_non_negative_finite(self.harmonic_thd_limit_pct, "harmonic_thd_limit_pct")

        if self.component_type == "CAPACITOR":
            if self.rated_capacitance_uf is None:
                raise ValueError("rated_capacitance_uf is required for CAPACITOR components")
            _require_positive_finite(self.rated_capacitance_uf, "rated_capacitance_uf")
        elif self.component_type == "DETUNED_REACTOR":
            if self.detuning_factor_pct is None:
                raise ValueError("detuning_factor_pct is required for DETUNED_REACTOR components")
            _require_positive_finite(self.detuning_factor_pct, "detuning_factor_pct")
            if self.detuning_factor_pct > 25.0:
                raise ValueError("detuning_factor_pct must be <= 25.0%")
        else:
            raise ValueError(f"Unsupported component_type: {self.component_type}")


@dataclass(frozen=True)
class OperatingSample:
    """Instantaneous electrical & thermal telemetry sample for one component."""

    voltage_v: float
    current_a: float
    temperature_c: float
    thd_voltage_pct: float = 0.0
    dt_seconds: float = 1.0
    is_energized: bool = True

    def __post_init__(self) -> None:
        _require_non_negative_finite(self.voltage_v, "voltage_v")
        _require_non_negative_finite(self.current_a, "current_a")
        _require_finite(self.temperature_c, "temperature_c")
        if not (-40.0 <= self.temperature_c <= 200.0):
            raise ValueError("temperature_c must be within [-40, 200] °C")
        _require_non_negative_finite(self.thd_voltage_pct, "thd_voltage_pct")
        if self.thd_voltage_pct > 100.0:
            raise ValueError("thd_voltage_pct cannot exceed 100.0%")
        _require_non_negative_finite(self.dt_seconds, "dt_seconds")


@dataclass(frozen=True)
class HealthEvaluation:
    """Result of one health-engine evaluation step."""

    soh_percent: float
    consumed_life_hours: float
    remaining_useful_life_hours: float
    remaining_useful_life_days: float
    acceleration_factor: float
    effective_aging_hours_delta: float
    voltage_ratio: float
    current_ratio: float
    stress_status: StressStatus


def _require_finite(value: float, name: str) -> None:
    if not isinstance(value, (int, float)) or isinstance(value, bool) or not math.isfinite(value):
        raise ValueError(f"{name} must be a finite number")


def _require_positive_finite(value: float, name: str) -> None:
    _require_finite(value, name)
    if value <= 0.0:
        raise ValueError(f"{name} must be strictly positive (> 0)")


def _require_non_negative_finite(value: float, name: str) -> None:
    _require_finite(value, name)
    if value < 0.0:
        raise ValueError(f"{name} must be non-negative (>= 0)")


def compute_acceleration_factor(spec: DatasheetSpec, sample: OperatingSample) -> tuple[float, StressStatus]:
    """Compute dimensionless electrical/thermal aging acceleration factor (AF).

    At rated V_n, I_n, T_n and THD <= limit, AF ≈ 1.0 (1 real hour consumes 1 rated life hour).
    """
    voltage_ratio = sample.voltage_v / spec.rated_voltage_v
    current_ratio = sample.current_a / spec.rated_current_a

    # De-energized / standby bank step experiences negligible dielectric aging
    if not sample.is_energized or (voltage_ratio < 0.1 and current_ratio < 0.05):
        return SHELF_AGING_FACTOR, "IDLE"

    # Arrhenius thermal acceleration (10 °C doubling rule), bounded below at 0.5x
    thermal_exp = (sample.temperature_c - spec.rated_temp_c) / spec.thermal_doubling_c
    # Clamp exponent to avoid overflow on extreme temperatures
    thermal_exp = max(-4.0, min(thermal_exp, 10.0))
    af_thermal = max(0.5, math.pow(2.0, thermal_exp))

    # Harmonic stress multiplier when voltage THD exceeds datasheet tolerance
    excess_thd = max(0.0, sample.thd_voltage_pct - spec.harmonic_thd_limit_pct)

    if spec.component_type == "CAPACITOR":
        # Polypropylene film dielectric aging: inverse power law on voltage + I^2*R heating
        # Floor voltage ratio slightly so nominal undervoltage still ages realistically
        effective_v_ratio = max(0.5, voltage_ratio)
        af_voltage = math.pow(effective_v_ratio, spec.voltage_stress_exponent)
        af_current = max(1.0, math.pow(current_ratio, spec.current_stress_exponent))
        af_harmonic = 1.0 + 0.08 * excess_thd
        raw_af = af_voltage * af_current * af_thermal * af_harmonic
    else:
        # Detuned Reactor: dominated by copper I^2*R winding heating & harmonic flux losses
        effective_i_ratio = max(0.35, current_ratio)
        af_current = math.pow(effective_i_ratio, spec.current_stress_exponent)
        # Mild voltage stress above rated voltage (core flux saturation risk)
        af_voltage = max(1.0, math.pow(max(1.0, voltage_ratio), 2.5))
        # Detuned reactors absorb harmonics by design; excess THD still raises eddy losses
        detuning_relief = 0.04 if (spec.detuning_factor_pct or 7.0) >= 14.0 else 0.06
        af_harmonic = 1.0 + detuning_relief * excess_thd
        raw_af = af_current * af_voltage * af_thermal * af_harmonic

    af = min(max(raw_af, SHELF_AGING_FACTOR), MAX_PHYSICAL_ACCELERATION_FACTOR)

    # Classify instantaneous operating stress
    if (
        voltage_ratio > spec.max_overvoltage_ratio * 1.08
        or current_ratio > spec.max_overcurrent_ratio * 1.10
        or sample.temperature_c > spec.rated_temp_c + 25.0
        or af >= 12.0
    ):
        status: StressStatus = "CRITICAL"
    elif (
        voltage_ratio > spec.max_overvoltage_ratio
        or current_ratio > spec.max_overcurrent_ratio
        or sample.temperature_c > spec.rated_temp_c + 12.0
        or af >= 3.0
    ):
        status = "OVERSTRESS"
    elif (
        voltage_ratio > 1.03
        or current_ratio > 1.05
        or sample.temperature_c > spec.rated_temp_c + 5.0
        or af >= 1.4
    ):
        status = "ELEVATED"
    else:
        status = "NOMINAL"

    return af, status


def evaluate_component_health(
    spec: DatasheetSpec,
    sample: OperatingSample,
    previous_soh_percent: float,
    previous_consumed_hours: float = 0.0,
    time_lapse_multiplier: float = 1.0,
) -> HealthEvaluation:
    """Advance a component's State of Health (SoH %) by one telemetry interval.

    Guarantees:
      - `soh_percent` is strictly clamped to [0.0, previous_soh_percent] (never increases).
      - `previous_soh_percent` itself is sanitized into [0.0, 100.0].
      - `time_lapse_multiplier` must be finite and >= 0.0 (used only for demo fast-forward).
    """
    _require_finite(previous_soh_percent, "previous_soh_percent")
    _require_non_negative_finite(previous_consumed_hours, "previous_consumed_hours")
    _require_non_negative_finite(time_lapse_multiplier, "time_lapse_multiplier")

    clamped_prev_soh = max(0.0, min(100.0, float(previous_soh_percent)))
    af, status = compute_acceleration_factor(spec, sample)

    # Effective equivalent rated hours consumed in this interval
    dt_hours = sample.dt_seconds / 3600.0
    effective_delta_hours = dt_hours * af * time_lapse_multiplier

    soh_drop_pct = (effective_delta_hours / spec.expected_life_hours) * 100.0

    # Strict monotonic clamp: can NEVER exceed clamped_prev_soh or drop below 0.0
    new_soh = max(0.0, min(clamped_prev_soh, clamped_prev_soh - soh_drop_pct))
    new_consumed_hours = min(spec.expected_life_hours, previous_consumed_hours + effective_delta_hours)

    # Remaining rated hours based on SoH, adjusted to projected wall-clock hours at current AF
    # When IDLE, project remaining life at nominal operating rate (AF = 1.0) so RUL stays intuitive
    remaining_rated_hours = (new_soh / 100.0) * spec.expected_life_hours
    projection_rate = af if status != "IDLE" else 1.0
    projected_rul_hours = remaining_rated_hours / max(projection_rate, 0.25)
    projected_rul_hours = min(projected_rul_hours, spec.expected_life_hours)

    return HealthEvaluation(
        soh_percent=round(new_soh, 4),
        consumed_life_hours=round(new_consumed_hours, 4),
        remaining_useful_life_hours=round(projected_rul_hours, 2),
        remaining_useful_life_days=round(projected_rul_hours / 24.0, 1),
        acceleration_factor=round(af, 3),
        effective_aging_hours_delta=round(effective_delta_hours, 6),
        voltage_ratio=round(sample.voltage_v / spec.rated_voltage_v, 4),
        current_ratio=round(sample.current_a / spec.rated_current_a, 4),
        stress_status=status,
    )
