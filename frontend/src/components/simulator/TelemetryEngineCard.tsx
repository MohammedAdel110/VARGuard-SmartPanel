import {
  Activity,
  Cpu,
  HeartPulse,
  Play,
  Power,
  RotateCcw,
  Send,
  Sliders,
  Sparkles,
  Square,
  Unplug,
  Zap,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import type { PanelComponent } from '../../schemas/panel';
import {
  DEFAULT_COMPONENT_CODES,
  type ComponentOverridesMap,
  type SimulatorPresetId,
  type TelemetrySliders,
} from './types';

interface TelemetryEngineCardProps {
  sliders: TelemetrySliders;
  onChangeSliders: (next: TelemetrySliders) => void;
  overrides: ComponentOverridesMap;
  onChangeOverride: (
    code: string,
    patch: Partial<{ isEnergized: boolean; tempOffsetC: number; currentOffsetA: number }>,
  ) => void;
  onResetOffsets: () => void;
  components: PanelComponent[];
  telemetryLoopRunning: boolean;
  onToggleTelemetryLoop: () => void;
  heartbeatLoopRunning: boolean;
  onToggleHeartbeatLoop: () => void;
  microJitter: boolean;
  onToggleMicroJitter: () => void;
  onSendSingleFrame: () => void;
  onSendSingleHeartbeat: () => void;
  isSimulatingDisconnect: boolean;
  disconnectSecondsRemaining: number | null;
  heartbeatTimeoutSeconds: number;
  onSimulateDisconnect: () => void;
  onResumeLink: () => void;
  activePreset: SimulatorPresetId | null;
  onApplyPreset: (presetId: SimulatorPresetId) => void;
  framesSentCount: number;
  heartbeatsSentCount: number;
  sendingFrame: boolean;
  sendingHeartbeat: boolean;
}

interface SliderSpec {
  key: keyof TelemetrySliders;
  labelKey:
    | 'lineVoltage'
    | 'totalCurrent'
    | 'powerFactor'
    | 'gridFrequency'
    | 'ambientTemp'
    | 'thdVoltage';
  min: number;
  max: number;
  step: number;
  unit: string;
  decimals: number;
  warnThreshold?: (v: number) => boolean;
}

const SLIDER_SPECS: SliderSpec[] = [
  {
    key: 'voltageV',
    labelKey: 'lineVoltage',
    min: 300,
    max: 480,
    step: 1,
    unit: 'V',
    decimals: 1,
    warnThreshold: (v) => v > 440 || v < 360,
  },
  {
    key: 'currentA',
    labelKey: 'totalCurrent',
    min: 0,
    max: 250,
    step: 1,
    unit: 'A',
    decimals: 1,
    warnThreshold: (v) => v > 155,
  },
  {
    key: 'powerFactor',
    labelKey: 'powerFactor',
    min: 0.7,
    max: 1.0,
    step: 0.01,
    unit: 'cos φ',
    decimals: 2,
    warnThreshold: (v) => v < 0.9,
  },
  {
    key: 'frequencyHz',
    labelKey: 'gridFrequency',
    min: 48.0,
    max: 52.0,
    step: 0.05,
    unit: 'Hz',
    decimals: 2,
    warnThreshold: (v) => v < 49.5 || v > 50.5,
  },
  {
    key: 'ambientTempC',
    labelKey: 'ambientTemp',
    min: 20,
    max: 85,
    step: 1,
    unit: '°C',
    decimals: 1,
    warnThreshold: (v) => v >= 50,
  },
  {
    key: 'thdVoltagePct',
    labelKey: 'thdVoltage',
    min: 0.0,
    max: 18.0,
    step: 0.1,
    unit: '%',
    decimals: 1,
    warnThreshold: (v) => v >= 5.0,
  },
];

const PRESET_ORDER: Array<{
  id: SimulatorPresetId;
  accent: string;
}> = [
  { id: 'nominal', accent: '#10B981' },
  { id: 'overvoltage', accent: '#EF4444' },
  { id: 'harmonics', accent: '#F59E0B' },
  { id: 'stage1Fault', accent: '#005EFF' },
];

export function TelemetryEngineCard({
  sliders,
  onChangeSliders,
  overrides,
  onChangeOverride,
  onResetOffsets,
  components,
  telemetryLoopRunning,
  onToggleTelemetryLoop,
  heartbeatLoopRunning,
  onToggleHeartbeatLoop,
  microJitter,
  onToggleMicroJitter,
  onSendSingleFrame,
  onSendSingleHeartbeat,
  isSimulatingDisconnect,
  disconnectSecondsRemaining,
  heartbeatTimeoutSeconds,
  onSimulateDisconnect,
  onResumeLink,
  activePreset,
  onApplyPreset,
  framesSentCount,
  heartbeatsSentCount,
  sendingFrame,
  sendingHeartbeat,
}: TelemetryEngineCardProps) {
  const { t } = useLanguage();

  const componentCodes =
    components.length > 0 ? components.map((c) => c.code) : [...DEFAULT_COMPONENT_CODES];

  const hasNonZeroOffset = componentCodes.some((code) => {
    const ov = overrides[code];
    return ov && (!ov.isEnergized || ov.tempOffsetC !== 0 || ov.currentOffsetA !== 0);
  });

  const disconnectPct =
    disconnectSecondsRemaining !== null && heartbeatTimeoutSeconds > 0
      ? Math.min(
          100,
          Math.max(
            0,
            ((heartbeatTimeoutSeconds - disconnectSecondsRemaining) / heartbeatTimeoutSeconds) *
              100,
          ),
        )
      : 0;

  return (
    <section
      data-testid="sim-telemetry-card"
      className="vg-card rounded-2xl p-4 sm:p-5 flex flex-col gap-5"
    >
      {/* Card Header */}
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#005EFF]/12 text-[#005EFF] flex items-center justify-center shrink-0">
            <Cpu className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-extrabold tracking-tight">{t.simulator.telemetry.title}</h2>
            <p className="text-xs mt-0.5 leading-relaxed" style={{ color: 'var(--vg-text-muted)' }}>
              {t.simulator.telemetry.subtitle}
            </p>
          </div>
        </div>

        {/* Live Counters */}
        <div className="flex items-center gap-2 flex-wrap">
          <span
            className="vg-num text-[11px] font-bold px-2.5 py-1 rounded-lg border"
            style={{
              backgroundColor: 'var(--vg-surface-subtle)',
              borderColor: 'var(--vg-border)',
            }}
          >
            {t.simulator.telemetry.framesSent}: {framesSentCount}
          </span>
          <span
            className="vg-num text-[11px] font-bold px-2.5 py-1 rounded-lg border"
            style={{
              backgroundColor: 'var(--vg-surface-subtle)',
              borderColor: 'var(--vg-border)',
            }}
          >
            {t.simulator.telemetry.heartbeatsSent}: {heartbeatsSentCount}
          </span>
        </div>
      </div>

      {/* Stream Controls & Watchdog Fault Test */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* Telemetry Loop + Single Frame */}
        <div
          className="rounded-xl p-3.5 border flex flex-col gap-3"
          style={{
            backgroundColor: telemetryLoopRunning
              ? 'rgba(0, 94, 255, 0.06)'
              : 'var(--vg-surface-subtle)',
            borderColor: telemetryLoopRunning ? 'rgba(0, 94, 255, 0.35)' : 'var(--vg-border)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <Activity className="w-4 h-4 text-[#005EFF] shrink-0" />
                <span className="text-xs font-extrabold">{t.simulator.telemetry.liveLoop}</span>
              </div>
              <p className="text-[11px] mt-0.5" style={{ color: 'var(--vg-text-muted)' }}>
                {t.simulator.telemetry.liveLoopDesc}
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleTelemetryLoop}
              data-testid="sim-toggle-telemetry-loop"
              className={`shrink-0 inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                telemetryLoopRunning
                  ? 'bg-[#EF4444] text-white hover:bg-[#DC2626]'
                  : 'bg-[#005EFF] text-white hover:bg-[#004ED6]'
              }`}
            >
              {telemetryLoopRunning ? (
                <>
                  <Square className="w-3 h-3" />
                  <span>{t.simulator.telemetry.running}</span>
                </>
              ) : (
                <>
                  <Play className="w-3 h-3" />
                  <span>{t.simulator.telemetry.paused}</span>
                </>
              )}
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 flex-wrap">
            <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer select-none">
              <input
                type="checkbox"
                checked={microJitter}
                onChange={onToggleMicroJitter}
                className="w-3.5 h-3.5 accent-[#005EFF] rounded cursor-pointer"
              />
              <span>{t.simulator.telemetry.microJitter}</span>
            </label>

            <button
              type="button"
              onClick={onSendSingleFrame}
              disabled={sendingFrame}
              data-testid="sim-send-single-frame"
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold border transition-colors cursor-pointer hover:bg-[var(--vg-surface-hover)] disabled:opacity-50"
              style={{
                backgroundColor: 'var(--vg-surface)',
                borderColor: 'var(--vg-border-strong)',
              }}
            >
              <Send className="w-3.5 h-3.5 text-[#005EFF]" />
              <span>{t.simulator.telemetry.sendSingleFrame}</span>
            </button>
          </div>
        </div>

        {/* Heartbeat Loop + Single Heartbeat */}
        <div
          className="rounded-xl p-3.5 border flex flex-col gap-3"
          style={{
            backgroundColor: heartbeatLoopRunning
              ? 'rgba(0, 184, 230, 0.06)'
              : 'var(--vg-surface-subtle)',
            borderColor: heartbeatLoopRunning ? 'rgba(0, 184, 230, 0.35)' : 'var(--vg-border)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <HeartPulse className="w-4 h-4 text-[#00B8E6] shrink-0" />
                <span className="text-xs font-extrabold">{t.simulator.telemetry.heartbeatLoop}</span>
              </div>
              <p className="text-[11px] mt-0.5" style={{ color: 'var(--vg-text-muted)' }}>
                {t.simulator.telemetry.heartbeatLoopDesc}
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleHeartbeatLoop}
              data-testid="sim-toggle-heartbeat-loop"
              className={`shrink-0 inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                heartbeatLoopRunning
                  ? 'bg-[#EF4444] text-white hover:bg-[#DC2626]'
                  : 'bg-[#00B8E6] text-[#08183A] hover:bg-[#00DCFF]'
              }`}
            >
              {heartbeatLoopRunning ? (
                <>
                  <Square className="w-3 h-3" />
                  <span>{t.simulator.telemetry.running}</span>
                </>
              ) : (
                <>
                  <Play className="w-3 h-3" />
                  <span>{t.simulator.telemetry.paused}</span>
                </>
              )}
            </button>
          </div>

          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={onSendSingleHeartbeat}
              disabled={sendingHeartbeat}
              data-testid="sim-send-single-heartbeat"
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold border transition-colors cursor-pointer hover:bg-[var(--vg-surface-hover)] disabled:opacity-50"
              style={{
                backgroundColor: 'var(--vg-surface)',
                borderColor: 'var(--vg-border-strong)',
              }}
            >
              <HeartPulse className="w-3.5 h-3.5 text-[#00B8E6]" />
              <span>{t.simulator.telemetry.sendSingleHeartbeat}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Watchdog Fault Test Banner */}
      <div
        className="rounded-xl p-3.5 border flex flex-col gap-2.5"
        style={{
          backgroundColor: isSimulatingDisconnect
            ? 'rgba(239, 68, 68, 0.1)'
            : 'var(--vg-surface-subtle)',
          borderColor: isSimulatingDisconnect ? 'rgba(239, 68, 68, 0.45)' : 'var(--vg-border)',
        }}
      >
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-start gap-2.5 min-w-0">
            <Unplug
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                isSimulatingDisconnect ? 'text-[#EF4444]' : 'text-[#F59E0B]'
              }`}
            />
            <div className="min-w-0">
              <div className="text-xs font-extrabold">
                {isSimulatingDisconnect
                  ? disconnectSecondsRemaining !== null && disconnectSecondsRemaining > 0
                    ? `${t.simulator.telemetry.disconnectCountdown}: ${disconnectSecondsRemaining}s / ${heartbeatTimeoutSeconds}s`
                    : t.simulator.telemetry.disconnectOfflineReached
                  : t.simulator.telemetry.simulateDisconnect}
              </div>
              <p className="text-[11px] mt-0.5" style={{ color: 'var(--vg-text-muted)' }}>
                {t.simulator.telemetry.disconnectHint}
              </p>
            </div>
          </div>

          {isSimulatingDisconnect ? (
            <button
              type="button"
              onClick={onResumeLink}
              data-testid="sim-resume-rpi-btn"
              className="shrink-0 inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold text-white bg-[#10B981] hover:bg-[#059669] transition-colors cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{t.simulator.telemetry.resumeRpiLink}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onSimulateDisconnect}
              data-testid="sim-disconnect-btn"
              className="shrink-0 inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold border border-[#EF4444]/45 text-[#EF4444] bg-[#EF4444]/10 hover:bg-[#EF4444]/20 transition-colors cursor-pointer"
            >
              <Unplug className="w-3.5 h-3.5" />
              <span>{t.simulator.telemetry.simulateDisconnect}</span>
            </button>
          )}
        </div>

        {isSimulatingDisconnect && (
          <div className="w-full h-2 rounded-full overflow-hidden bg-black/15">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{
                width: `${disconnectPct}%`,
                backgroundColor:
                  disconnectSecondsRemaining !== null && disconnectSecondsRemaining > 0
                    ? '#F59E0B'
                    : '#EF4444',
              }}
            />
          </div>
        )}
      </div>

      {/* 1-Click Graduation Defense Presets */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-1.5">
          <Sparkles className="w-4 h-4 text-[#005EFF]" />
          <h3 className="text-xs font-extrabold uppercase tracking-wider">
            {t.simulator.telemetry.presetsTitle}
          </h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {PRESET_ORDER.map(({ id, accent }) => {
            const presetText = t.simulator.telemetry.presets[id];
            const isActive = activePreset === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onApplyPreset(id)}
                data-testid={`sim-preset-${id}`}
                className="text-start rounded-xl p-3 border transition-all cursor-pointer hover:translate-y-[-1px]"
                style={{
                  backgroundColor: isActive
                    ? `color-mix(in srgb, ${accent} 13%, var(--vg-surface))`
                    : 'var(--vg-surface-subtle)',
                  borderColor: isActive ? accent : 'var(--vg-border)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold" style={{ color: isActive ? accent : 'var(--vg-text)' }}>
                    {presetText.title}
                  </span>
                  <Zap className="w-3.5 h-3.5 shrink-0" style={{ color: accent }} />
                </div>
                <p className="vg-num text-[11px] mt-1 leading-snug" style={{ color: 'var(--vg-text-muted)' }}>
                  {presetText.desc}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Electrical & Thermal Sliders (strictly vg-num) */}
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center gap-1.5">
          <Sliders className="w-4 h-4 text-[#00B8E6]" />
          <h3 className="text-xs font-extrabold uppercase tracking-wider">
            {t.simulator.telemetry.slidersTitle}
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {SLIDER_SPECS.map((spec) => {
            const val = sliders[spec.key];
            const isWarn = spec.warnThreshold ? spec.warnThreshold(val) : false;
            return (
              <div
                key={spec.key}
                className="rounded-xl p-3 border flex flex-col gap-2"
                style={{
                  backgroundColor: 'var(--vg-surface-subtle)',
                  borderColor: isWarn ? 'rgba(245, 158, 11, 0.5)' : 'var(--vg-border)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor={`slider-${spec.key}`} className="text-xs font-bold">
                    {t.simulator.telemetry[spec.labelKey]}
                  </label>
                  <span
                    className="vg-num text-xs font-extrabold px-2 py-0.5 rounded-md"
                    style={{
                      backgroundColor: isWarn
                        ? 'rgba(245, 158, 11, 0.16)'
                        : 'rgba(0, 94, 255, 0.1)',
                      color: isWarn ? '#F59E0B' : '#005EFF',
                    }}
                  >
                    {val.toFixed(spec.decimals)} {spec.unit}
                  </span>
                </div>
                <input
                  id={`slider-${spec.key}`}
                  data-testid={`sim-slider-${spec.key}`}
                  type="range"
                  min={spec.min}
                  max={spec.max}
                  step={spec.step}
                  value={val}
                  onChange={(e) =>
                    onChangeSliders({
                      ...sliders,
                      [spec.key]: Number(e.target.value),
                    })
                  }
                  className="w-full accent-[#005EFF] cursor-pointer"
                />
                <div
                  className="vg-num flex items-center justify-between text-[10px]"
                  style={{ color: 'var(--vg-text-subtle)' }}
                >
                  <span>
                    {spec.min} {spec.unit}
                  </span>
                  <span>
                    {spec.max} {spec.unit}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Per-Component Energized Toggles & Selective Thermal/Current Offsets */}
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider">
              {t.simulator.telemetry.componentsTitle}
            </h3>
            <p className="text-[11px] mt-0.5" style={{ color: 'var(--vg-text-muted)' }}>
              {t.simulator.telemetry.componentsHint}
            </p>
          </div>
          {hasNonZeroOffset && (
            <button
              type="button"
              onClick={onResetOffsets}
              className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-lg border cursor-pointer hover:bg-[var(--vg-surface-hover)]"
              style={{
                backgroundColor: 'var(--vg-surface-subtle)',
                borderColor: 'var(--vg-border)',
                color: '#005EFF',
              }}
            >
              <RotateCcw className="w-3 h-3" />
              <span>{t.simulator.telemetry.resetOffsets}</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {componentCodes.map((code) => {
            const ov = overrides[code] ?? { isEnergized: true, tempOffsetC: 0, currentOffsetA: 0 };
            const hasFaultOffset = ov.tempOffsetC > 0 || ov.currentOffsetA > 0;
            return (
              <div
                key={code}
                data-testid={`sim-comp-ctrl-${code}`}
                className="rounded-xl p-3 border flex flex-col gap-2.5"
                style={{
                  backgroundColor: !ov.isEnergized
                    ? 'var(--vg-surface-subtle)'
                    : hasFaultOffset
                      ? 'rgba(239, 68, 68, 0.06)'
                      : 'var(--vg-surface-subtle)',
                  borderColor: hasFaultOffset
                    ? 'rgba(239, 68, 68, 0.45)'
                    : ov.isEnergized
                      ? 'var(--vg-border)'
                      : 'var(--vg-border-strong)',
                  opacity: ov.isEnergized ? 1 : 0.78,
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="vg-num text-xs font-extrabold">{code}</span>
                  <button
                    type="button"
                    onClick={() => onChangeOverride(code, { isEnergized: !ov.isEnergized })}
                    data-testid={`sim-toggle-energized-${code}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-extrabold border cursor-pointer transition-colors"
                    style={{
                      backgroundColor: ov.isEnergized
                        ? 'rgba(16, 185, 129, 0.14)'
                        : 'rgba(100, 116, 139, 0.14)',
                      borderColor: ov.isEnergized
                        ? 'rgba(16, 185, 129, 0.4)'
                        : 'rgba(100, 116, 139, 0.35)',
                      color: ov.isEnergized ? '#10B981' : '#64748B',
                    }}
                  >
                    <Power className="w-3 h-3" />
                    <span>
                      {ov.isEnergized
                        ? t.simulator.telemetry.energizedLabel
                        : t.simulator.telemetry.standbyLabel}
                    </span>
                  </button>
                </div>

                {/* Temp & Current Offset Sliders */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-[10px]">
                      <span style={{ color: 'var(--vg-text-muted)' }}>
                        {t.simulator.telemetry.tempOffset}
                      </span>
                      <span className="vg-num font-bold">
                        {ov.tempOffsetC >= 0 ? `+${ov.tempOffsetC}` : ov.tempOffsetC}°C
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-10}
                      max={50}
                      step={1}
                      value={ov.tempOffsetC}
                      onChange={(e) =>
                        onChangeOverride(code, { tempOffsetC: Number(e.target.value) })
                      }
                      aria-label={`${code} ${t.simulator.telemetry.tempOffset}`}
                      className="w-full accent-[#F59E0B] cursor-pointer"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-[10px]">
                      <span style={{ color: 'var(--vg-text-muted)' }}>
                        {t.simulator.telemetry.currentOffset}
                      </span>
                      <span className="vg-num font-bold">
                        {ov.currentOffsetA >= 0 ? `+${ov.currentOffsetA}` : ov.currentOffsetA}A
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-20}
                      max={60}
                      step={1}
                      value={ov.currentOffsetA}
                      onChange={(e) =>
                        onChangeOverride(code, { currentOffsetA: Number(e.target.value) })
                      }
                      aria-label={`${code} ${t.simulator.telemetry.currentOffset}`}
                      className="w-full accent-[#EF4444] cursor-pointer"
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
