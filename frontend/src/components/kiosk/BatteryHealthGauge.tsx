import { motion } from 'framer-motion';
import { Activity, Cpu, Flame, Thermometer, Zap } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import type { PanelComponent } from '../../schemas/panel';
import { formatRemainingLife, localizeComponentTitle } from '../../utils/format';

interface BatteryHealthGaugeProps {
  component: PanelComponent;
  stale: boolean;
}

function resolveHealthPalette(soh: number, stressStatus: string) {
  if (soh <= 30 || stressStatus === 'CRITICAL') {
    return {
      color: '#EF4444',
      bgSoft: 'rgba(239, 68, 68, 0.12)',
      borderSoft: 'rgba(239, 68, 68, 0.34)',
      gradient: 'linear-gradient(90deg, #DC2626 0%, #EF4444 55%, #F87171 100%)',
      glow: '0 0 18px rgba(239, 68, 68, 0.32)',
    };
  }
  if (soh <= 70 || stressStatus === 'OVERSTRESS' || stressStatus === 'ELEVATED') {
    return {
      color: '#F59E0B',
      bgSoft: 'rgba(245, 158, 11, 0.13)',
      borderSoft: 'rgba(245, 158, 11, 0.34)',
      gradient: 'linear-gradient(90deg, #D97706 0%, #F59E0B 55%, #FBBF24 100%)',
      glow: '0 0 16px rgba(245, 158, 11, 0.25)',
    };
  }
  return {
    color: '#10B981',
    bgSoft: 'rgba(16, 185, 129, 0.12)',
    borderSoft: 'rgba(16, 185, 129, 0.32)',
    gradient: 'linear-gradient(90deg, #059669 0%, #10B981 55%, #34D399 100%)',
    glow: '0 0 16px rgba(16, 185, 129, 0.24)',
  };
}

const SEGMENTS = 10;

export function BatteryHealthGauge({ component, stale }: BatteryHealthGaugeProps) {
  const { t, lang } = useLanguage();
  const soh = Math.max(0, Math.min(100, component.soh_percent));
  const palette = resolveHealthPalette(soh, component.stress_status);
  const isReactor = component.component_type === 'DETUNED_REACTOR';
  const rul = formatRemainingLife(
    component.remaining_useful_life_days,
    component.remaining_useful_life_hours,
    lang,
  );

  const stressKey = (['IDLE', 'NOMINAL', 'ELEVATED', 'OVERSTRESS', 'CRITICAL'].includes(
    component.stress_status,
  )
    ? component.stress_status
    : 'NOMINAL') as keyof typeof t.health.stress;

  const badgeStyle =
    stressKey === 'IDLE'
      ? {
          backgroundColor: 'rgba(148, 163, 184, 0.14)',
          borderColor: 'rgba(148, 163, 184, 0.36)',
          color: 'var(--vg-text-muted)',
        }
      : {
          backgroundColor: palette.bgSoft,
          borderColor: palette.borderSoft,
          color: palette.color,
        };

  return (
    <motion.div
      layout
      className={`vg-card rounded-2xl p-3.5 flex flex-col justify-between gap-2.5 relative overflow-hidden transition-opacity duration-300 ${
        stale ? 'opacity-65' : 'opacity-100'
      }`}
      data-testid={`health-card-${component.code}`}
    >
      {/* Top subtle accent hairline */}
      <div
        className="absolute top-0 inset-x-0 h-[2.5px]"
        style={{ background: palette.gradient, opacity: stale ? 0.4 : 0.9 }}
      />

      {/* Row 1: Component Code, Type Icon & Stress Status Pill */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span
              className="inline-flex items-center justify-center w-6 h-6 rounded-lg shrink-0"
              style={{
                backgroundColor: isReactor ? 'rgba(0, 94, 255, 0.12)' : 'rgba(0, 184, 230, 0.12)',
                color: isReactor ? '#005EFF' : '#00B8E6',
              }}
            >
              {isReactor ? <Cpu className="w-3.5 h-3.5" /> : <Zap className="w-3.5 h-3.5" />}
            </span>
            <span className="vg-num text-sm font-bold tracking-tight" style={{ color: 'var(--vg-text)' }}>
              {component.code}
            </span>
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0"
              title={component.is_energized ? t.health.energized : t.health.standby}
              style={{
                backgroundColor: component.is_energized ? '#10B981' : '#94A3B8',
              }}
            />
          </div>
          <p
            className="text-[11px] font-medium truncate mt-0.5"
            style={{ color: 'var(--vg-text-muted)' }}
            title={localizeComponentTitle(component, lang)}
          >
            {localizeComponentTitle(component, lang)}
          </p>
        </div>

        <span
          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider shrink-0 border"
          style={badgeStyle}
        >
          {component.stress_status === 'CRITICAL' && <Flame className="w-2.5 h-2.5" />}
          {t.health.stress[stressKey]}
        </span>
      </div>

      {/* Row 2: Precision Industrial Battery Gauge + SoH Percentage */}
      <div className="flex items-center gap-3">
        {/* Battery Shell + Terminal Cap (always LTR for consistent fill direction) */}
        <div className="flex-1 flex items-center" dir="ltr">
          <div
            className="relative flex-1 h-9 rounded-xl p-1 border overflow-hidden"
            style={{
              backgroundColor: 'var(--vg-surface-subtle)',
              borderColor: 'var(--vg-border-strong)',
            }}
          >
            {/* Animated smooth liquid fill */}
            <motion.div
              className="h-full rounded-[7px] relative overflow-hidden"
              initial={false}
              animate={{ width: `${Math.max(3, soh)}%` }}
              transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
              style={{
                background: palette.gradient,
                boxShadow: stale ? 'none' : palette.glow,
              }}
            >
              {/* Glass specular top highlight */}
              <div
                className="absolute inset-x-0 top-0 h-[42%] rounded-t-[7px]"
                style={{
                  background: 'linear-gradient(180deg, rgba(255,255,255,0.34) 0%, rgba(255,255,255,0) 100%)',
                }}
              />
            </motion.div>

            {/* Precision 10-segment calibration ticks overlay (evenly spaced 10% to 90%) */}
            <div className="pointer-events-none absolute inset-1 px-[10%] flex justify-between">
              {Array.from({ length: SEGMENTS - 1 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-full w-[1.5px]"
                  style={{
                    backgroundColor: 'var(--vg-surface)',
                    opacity: 0.55,
                  }}
                />
              ))}
            </div>
          </div>
          {/* Machined Battery Positive Terminal Nub */}
          <div
            className="w-1.5 h-4 rounded-r-sm ml-[2px] shrink-0"
            style={{ backgroundColor: 'var(--vg-border-strong)' }}
          />
        </div>

        {/* SoH Numeric Readout */}
        <div className="text-end shrink-0 min-w-[66px]">
          <div className="vg-num text-xl font-extrabold leading-none" style={{ color: palette.color }}>
            {soh.toFixed(1)}
            <span className="text-xs font-semibold opacity-80">%</span>
          </div>
          <div className="text-[10px] font-medium mt-1" style={{ color: 'var(--vg-text-subtle)' }}>
            {t.health.sohLabel}
          </div>
        </div>
      </div>

      {/* Row 3: Remaining Useful Life + Live V / A / °C Micro-Telemetry */}
      <div
        className="grid grid-cols-4 gap-1.5 pt-2 border-t text-[11px]"
        style={{ borderColor: 'var(--vg-border)' }}
      >
        <div className="flex flex-col">
          <span className="text-[9.5px] uppercase tracking-wider" style={{ color: 'var(--vg-text-subtle)' }}>
            {t.health.rulLabel.split(' ')[0]}
          </span>
          <span className="vg-num font-semibold text-[11px]" style={{ color: 'var(--vg-text)' }} title={rul.secondary}>
            {rul.primary}
          </span>
        </div>

        <div className="flex flex-col">
          <span className="text-[9.5px] uppercase tracking-wider" style={{ color: 'var(--vg-text-subtle)' }}>
            V
          </span>
          <span className="vg-num font-semibold text-[11px]" style={{ color: '#00B8E6' }}>
            {component.last_voltage_v.toFixed(1)}V
          </span>
        </div>

        <div className="flex flex-col">
          <span className="text-[9.5px] uppercase tracking-wider" style={{ color: 'var(--vg-text-subtle)' }}>
            I
          </span>
          <span className="vg-num font-semibold text-[11px]" style={{ color: '#10B981' }}>
            {component.last_current_a.toFixed(1)}A
          </span>
        </div>

        <div className="flex flex-col">
          <span className="text-[9.5px] uppercase tracking-wider inline-flex items-center gap-0.5" style={{ color: 'var(--vg-text-subtle)' }}>
            <Thermometer className="w-2.5 h-2.5" />
            °C
          </span>
          <span
            className="vg-num font-semibold text-[11px]"
            style={{
              color:
                component.last_temperature_c > component.rated_temp_c + 5
                  ? '#EF4444'
                  : component.last_temperature_c > component.rated_temp_c
                    ? '#F59E0B'
                    : 'var(--vg-text)',
            }}
          >
            {component.last_temperature_c.toFixed(1)}°
          </span>
        </div>
      </div>

      {/* Subtle footer metadata: rated spec & acceleration factor */}
      <div className="flex items-center justify-between text-[10px]" style={{ color: 'var(--vg-text-subtle)' }}>
        <span className="truncate vg-ltr">
          {component.rated_kvar ? `${component.rated_kvar} kVAR` : ''}
          {component.detuning_factor_pct ? ` • p=${component.detuning_factor_pct}%` : ''}
          {component.rated_capacitance_uf ? ` • ${component.rated_capacitance_uf} µF` : ''}
        </span>
        <span className="inline-flex items-center gap-1 vg-num shrink-0">
          <Activity className="w-2.5 h-2.5 opacity-70" />
          {component.last_acceleration_factor.toFixed(2)}×
        </span>
      </div>
    </motion.div>
  );
}
