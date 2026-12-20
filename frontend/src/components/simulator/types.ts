import type { PanelComponent } from '../../schemas/panel';
import type {
  ComponentTelemetryRequestItem,
  TelemetryRequestPayload,
} from '../../api/panelApi';

export interface TelemetrySliders {
  voltageV: number;
  currentA: number;
  powerFactor: number;
  frequencyHz: number;
  ambientTempC: number;
  thdVoltagePct: number;
}

export interface ComponentOverride {
  isEnergized: boolean;
  tempOffsetC: number;
  currentOffsetA: number;
}

export type ComponentOverridesMap = Record<string, ComponentOverride>;

export type SimulatorPresetId = 'nominal' | 'overvoltage' | 'harmonics' | 'stage1Fault';

export interface InjectionLogEntry {
  id: string;
  timestamp: string;
  method: 'POST' | 'PATCH' | 'GET';
  endpoint: string;
  action: string;
  status: number;
  ok: boolean;
  detail: string;
}

export const DEFAULT_COMPONENT_CODES = ['CAP-01', 'CAP-02', 'CAP-03', 'REACTOR-01'] as const;

export const DEFAULT_SLIDERS: TelemetrySliders = {
  voltageV: 400.0,
  currentA: 126.0,
  powerFactor: 0.97,
  frequencyHz: 50.0,
  ambientTempC: 32.0,
  thdVoltagePct: 2.1,
};

export function createDefaultOverrides(codes: readonly string[] = DEFAULT_COMPONENT_CODES): ComponentOverridesMap {
  const map: ComponentOverridesMap = {};
  for (const code of codes) {
    map[code] = { isEnergized: true, tempOffsetC: 0, currentOffsetA: 0 };
  }
  return map;
}

export interface PresetDefinition {
  id: SimulatorPresetId;
  sliders: TelemetrySliders;
  overrides: Partial<ComponentOverridesMap>;
  recommendedTimeLapse?: number;
}

export const SIMULATOR_PRESETS: Record<SimulatorPresetId, PresetDefinition> = {
  nominal: {
    id: 'nominal',
    sliders: {
      voltageV: 400.0,
      currentA: 126.0,
      powerFactor: 0.97,
      frequencyHz: 50.0,
      ambientTempC: 32.0,
      thdVoltagePct: 2.1,
    },
    overrides: {},
    recommendedTimeLapse: 1,
  },
  overvoltage: {
    id: 'overvoltage',
    sliders: {
      voltageV: 455.0,
      currentA: 168.0,
      powerFactor: 0.94,
      frequencyHz: 50.1,
      ambientTempC: 62.0,
      thdVoltagePct: 8.5,
    },
    overrides: {},
  },
  harmonics: {
    id: 'harmonics',
    sliders: {
      voltageV: 415.0,
      currentA: 160.0,
      powerFactor: 0.88,
      frequencyHz: 50.05,
      ambientTempC: 52.0,
      thdVoltagePct: 13.5,
    },
    overrides: {},
  },
  stage1Fault: {
    id: 'stage1Fault',
    sliders: {
      voltageV: 402.0,
      currentA: 126.0,
      powerFactor: 0.96,
      frequencyHz: 50.0,
      ambientTempC: 33.0,
      thdVoltagePct: 2.3,
    },
    overrides: {
      'CAP-01': { isEnergized: true, tempOffsetC: 34.0, currentOffsetA: 24.0 },
    },
  },
};

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function round(val: number, decimals = 2): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

function jitter(amplitude: number, enabled: boolean): number {
  if (!enabled) return 0;
  return (Math.random() * 2 - 1) * amplitude;
}

/**
 * Build a strictly validated TelemetryRequestPayload matching backend/app/schemas.py
 * (ConfigDict(extra="forbid")).
 */
export function buildTelemetryPayload(params: {
  panelId: string;
  sliders: TelemetrySliders;
  overrides: ComponentOverridesMap;
  components: PanelComponent[];
  microJitter: boolean;
  sampleIntervalSeconds: number;
}): TelemetryRequestPayload {
  const { panelId, sliders, overrides, components, microJitter, sampleIntervalSeconds } = params;

  const panelV = round(clamp(sliders.voltageV + jitter(1.1, microJitter), 0, 1500), 2);
  const panelFreq = round(clamp(sliders.frequencyHz + jitter(0.03, microJitter), 40, 70), 2);
  const panelPf = round(clamp(sliders.powerFactor + jitter(0.005, microJitter), 0, 1), 3);
  const panelAmbient = round(clamp(sliders.ambientTempC + jitter(0.25, microJitter), -40, 200), 2);
  const panelThd = round(clamp(sliders.thdVoltagePct + jitter(0.15, microJitter), 0, 100), 2);

  // Use live components from backend snapshot when available, fallback to default 4-stage panel
  const effectiveComponents: Array<{
    code: string;
    component_type: string;
    rated_current_a: number;
  }> =
    components.length > 0
      ? components.map((c) => ({
          code: c.code,
          component_type: c.component_type,
          rated_current_a: c.rated_current_a,
        }))
      : [
          { code: 'CAP-01', component_type: 'CAPACITOR', rated_current_a: 32.8 },
          { code: 'CAP-02', component_type: 'CAPACITOR', rated_current_a: 32.8 },
          { code: 'CAP-03', component_type: 'CAPACITOR', rated_current_a: 65.6 },
          { code: 'REACTOR-01', component_type: 'DETUNED_REACTOR', rated_current_a: 144.3 },
        ];

  const capacitors = effectiveComponents.filter((c) => c.component_type === 'CAPACITOR');
  const totalRatedCapCurrent = capacitors.reduce((sum, c) => sum + c.rated_current_a, 0) || 131.2;

  const baseCurrent = clamp(sliders.currentA + jitter(1.4, microJitter), 0, 2000);
  const excessThd = Math.max(0, panelThd - 5.0);

  let energizedCapCurrentSum = 0;
  const capItems: ComponentTelemetryRequestItem[] = [];
  const reactorSpecs: typeof effectiveComponents = [];

  for (const comp of effectiveComponents) {
    if (comp.component_type === 'DETUNED_REACTOR') {
      reactorSpecs.push(comp);
      continue;
    }

    const ov = overrides[comp.code] ?? { isEnergized: true, tempOffsetC: 0, currentOffsetA: 0 };
    if (!ov.isEnergized) {
      capItems.push({
        component_code: comp.code,
        voltage_v: 0,
        current_a: 0,
        temperature_c: round(clamp(panelAmbient + ov.tempOffsetC, -40, 200), 2),
        thd_voltage_pct: 0,
        is_energized: false,
      });
      continue;
    }

    const share = comp.rated_current_a / totalRatedCapCurrent;
    const compCurrent = round(
      clamp(baseCurrent * share + ov.currentOffsetA + jitter(0.35, microJitter), 0, 2000),
      2,
    );
    const loadRatio = compCurrent / Math.max(1, comp.rated_current_a);
    const selfHeating = 4.2 + Math.max(0, loadRatio - 0.8) * 6.5 + excessThd * 1.15;
    const compTemp = round(
      clamp(panelAmbient + selfHeating + ov.tempOffsetC + jitter(0.25, microJitter), -40, 200),
      2,
    );
    const compV = round(clamp(panelV + jitter(0.3, microJitter), 0, 1500), 2);

    energizedCapCurrentSum += compCurrent;
    capItems.push({
      component_code: comp.code,
      voltage_v: compV,
      current_a: compCurrent,
      temperature_c: compTemp,
      thd_voltage_pct: panelThd,
      is_energized: true,
    });
  }

  const reactorItems: ComponentTelemetryRequestItem[] = reactorSpecs.map((comp) => {
    const ov = overrides[comp.code] ?? { isEnergized: true, tempOffsetC: 0, currentOffsetA: 0 };
    if (!ov.isEnergized) {
      return {
        component_code: comp.code,
        voltage_v: 0,
        current_a: 0,
        temperature_c: round(clamp(panelAmbient + ov.tempOffsetC, -40, 200), 2),
        thd_voltage_pct: 0,
        is_energized: false,
      };
    }

    const reactorBaseI = energizedCapCurrentSum > 0 ? energizedCapCurrentSum : baseCurrent;
    const compCurrent = round(
      clamp(reactorBaseI + ov.currentOffsetA + jitter(0.5, microJitter), 0, 2000),
      2,
    );
    const loadRatio = compCurrent / Math.max(1, comp.rated_current_a);
    const selfHeating = 11.5 + Math.max(0, loadRatio - 0.75) * 10.0 + excessThd * 1.45;
    const compTemp = round(
      clamp(panelAmbient + selfHeating + ov.tempOffsetC + jitter(0.3, microJitter), -40, 200),
      2,
    );

    return {
      component_code: comp.code,
      voltage_v: panelV,
      current_a: compCurrent,
      temperature_c: compTemp,
      thd_voltage_pct: panelThd,
      is_energized: true,
    };
  });

  // Preserve original component order
  const byCode = new Map<string, ComponentTelemetryRequestItem>();
  for (const item of [...capItems, ...reactorItems]) {
    byCode.set(item.component_code, item);
  }
  const orderedComponents = effectiveComponents
    .map((c) => byCode.get(c.code))
    .filter((item): item is ComponentTelemetryRequestItem => Boolean(item));

  const effectivePanelCurrent = round(
    clamp(energizedCapCurrentSum > 0 ? energizedCapCurrentSum : baseCurrent, 0, 2000),
    2,
  );

  return {
    panel_id: panelId || 'PANEL-01',
    source: 'varguard-web-simulator',
    timestamp: new Date().toISOString(),
    sample_interval_seconds: sampleIntervalSeconds,
    panel_voltage_v: panelV,
    panel_current_a: effectivePanelCurrent,
    frequency_hz: panelFreq,
    power_factor: panelPf,
    ambient_temp_c: panelAmbient,
    thd_voltage_pct: panelThd,
    components: orderedComponents,
  };
}
