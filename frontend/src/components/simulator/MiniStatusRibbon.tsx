import { Activity, DoorClosed, DoorOpen, Flame, Gauge, ShieldAlert } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import type { PanelComponent, SystemSnapshot, SystemStatus } from '../../schemas/panel';
import { formatDuration } from '../../utils/format';

interface MiniStatusRibbonProps {
  snapshot: SystemSnapshot | null;
  effectiveSystemStatus: SystemStatus;
  doorOpenElapsedSeconds: number | null;
}

const SYSTEM_STATUS_STYLES: Record<SystemStatus, { color: string; bg: string; border: string }> = {
  NOMINAL: { color: '#10B981', bg: 'rgba(16, 185, 129, 0.12)', border: 'rgba(16, 185, 129, 0.35)' },
  MAINTENANCE_ATTENTION: {
    color: '#F59E0B',
    bg: 'rgba(245, 158, 11, 0.12)',
    border: 'rgba(245, 158, 11, 0.38)',
  },
  CRITICAL_HEALTH: {
    color: '#EF4444',
    bg: 'rgba(239, 68, 68, 0.14)',
    border: 'rgba(239, 68, 68, 0.42)',
  },
  SECURITY_WARNING: {
    color: '#F59E0B',
    bg: 'rgba(245, 158, 11, 0.14)',
    border: 'rgba(245, 158, 11, 0.42)',
  },
  HARDWARE_OFFLINE: {
    color: '#EF4444',
    bg: 'rgba(239, 68, 68, 0.14)',
    border: 'rgba(239, 68, 68, 0.42)',
  },
  FIRE_EMERGENCY: {
    color: '#EF4444',
    bg: 'rgba(239, 68, 68, 0.18)',
    border: 'rgba(239, 68, 68, 0.6)',
  },
};

function stressStyle(stress: string): { color: string; bg: string; border: string } {
  switch (stress) {
    case 'CRITICAL':
      return { color: '#EF4444', bg: 'rgba(239, 68, 68, 0.15)', border: 'rgba(239, 68, 68, 0.45)' };
    case 'OVERSTRESS':
      return { color: '#F97316', bg: 'rgba(249, 115, 22, 0.15)', border: 'rgba(249, 115, 22, 0.45)' };
    case 'ELEVATED':
      return { color: '#F59E0B', bg: 'rgba(245, 158, 11, 0.14)', border: 'rgba(245, 158, 11, 0.42)' };
    case 'IDLE':
      return { color: '#64748B', bg: 'rgba(100, 116, 139, 0.12)', border: 'rgba(100, 116, 139, 0.35)' };
    default:
      return { color: '#10B981', bg: 'rgba(16, 185, 129, 0.12)', border: 'rgba(16, 185, 129, 0.35)' };
  }
}

function sohColor(soh: number): string {
  if (soh <= 30) return '#EF4444';
  if (soh <= 70) return '#F59E0B';
  return '#10B981';
}

export function MiniStatusRibbon({
  snapshot,
  effectiveSystemStatus,
  doorOpenElapsedSeconds,
}: MiniStatusRibbonProps) {
  const { t, lang } = useLanguage();

  const statusStyle = SYSTEM_STATUS_STYLES[effectiveSystemStatus];
  const fireState = snapshot?.fire_alarm.state ?? 'NORMAL';
  const sensorHigh = Boolean(snapshot?.fire_alarm.sensor_triggered);
  const doorState = snapshot?.access.door_state ?? 'CLOSED';
  const multiplier = snapshot?.hardware.time_lapse_multiplier ?? 1;
  const components: PanelComponent[] = snapshot?.components ?? [];

  const fireLabel =
    fireState === 'ACTIVE'
      ? t.simulator.ribbon.fireActive
      : fireState === 'ACKNOWLEDGED'
        ? t.simulator.ribbon.fireAcknowledged
        : t.simulator.ribbon.fireNormal;

  const fireColor =
    fireState === 'ACTIVE' ? '#EF4444' : fireState === 'ACKNOWLEDGED' ? '#F59E0B' : '#10B981';

  const doorLabel =
    doorState === 'DOOR_AJAR'
      ? t.access.doorAjar
      : doorState === 'OPEN'
        ? t.access.doorOpen
        : t.access.doorClosed;

  const doorColor =
    doorState === 'DOOR_AJAR' ? '#EF4444' : doorState === 'OPEN' ? '#F59E0B' : '#10B981';

  const stressLabel = (code: string) => {
    const map = t.health.stress as Record<string, string>;
    return map[code] ?? code;
  };

  return (
    <section
      aria-label="Live Panel Status Ribbon"
      data-testid="sim-status-ribbon"
      className="vg-card rounded-2xl p-3.5 sm:p-4 flex flex-col gap-3"
    >
      {/* Top Row: 4 Core Subsystem Pills */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        {/* Effective System Status */}
        <div
          className="rounded-xl px-3 py-2.5 border flex items-center justify-between gap-2 min-w-0"
          style={{
            backgroundColor: statusStyle.bg,
            borderColor: statusStyle.border,
          }}
          data-testid="ribbon-system-status"
        >
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-wider opacity-75">
              {t.simulator.ribbon.systemStatus}
            </div>
            <div className="text-xs sm:text-sm font-extrabold truncate" style={{ color: statusStyle.color }}>
              {t.systemStatus[effectiveSystemStatus]}
            </div>
          </div>
          <Activity className="w-4 h-4 shrink-0" style={{ color: statusStyle.color }} />
        </div>

        {/* Fire Alarm + GPIO Pin */}
        <div
          className="rounded-xl px-3 py-2.5 border flex items-center justify-between gap-2 min-w-0"
          style={{
            backgroundColor:
              fireState !== 'NORMAL' ? 'rgba(239, 68, 68, 0.12)' : 'var(--vg-surface-subtle)',
            borderColor: fireState !== 'NORMAL' ? 'rgba(239, 68, 68, 0.45)' : 'var(--vg-border)',
          }}
          data-testid="ribbon-fire-status"
        >
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--vg-text-muted)' }}>
              {t.simulator.ribbon.fireState}
            </div>
            <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
              <span className="text-xs font-extrabold" style={{ color: fireColor }}>
                {fireLabel}
              </span>
              <span
                className="vg-num text-[10px] font-bold px-1.5 py-0.5 rounded-md border"
                style={{
                  backgroundColor: sensorHigh
                    ? 'rgba(239, 68, 68, 0.18)'
                    : 'rgba(16, 185, 129, 0.12)',
                  borderColor: sensorHigh
                    ? 'rgba(239, 68, 68, 0.45)'
                    : 'rgba(16, 185, 129, 0.35)',
                  color: sensorHigh ? '#EF4444' : '#10B981',
                }}
              >
                {t.simulator.ribbon.gpioPin}: {sensorHigh ? t.simulator.ribbon.pinHigh : t.simulator.ribbon.pinSafe}
              </span>
            </div>
          </div>
          <Flame className="w-4 h-4 shrink-0" style={{ color: fireColor }} />
        </div>

        {/* Cabinet Door State */}
        <div
          className="rounded-xl px-3 py-2.5 border flex items-center justify-between gap-2 min-w-0"
          style={{
            backgroundColor:
              doorState === 'DOOR_AJAR' ? 'rgba(239, 68, 68, 0.1)' : 'var(--vg-surface-subtle)',
            borderColor: doorState === 'DOOR_AJAR' ? 'rgba(239, 68, 68, 0.4)' : 'var(--vg-border)',
          }}
          data-testid="ribbon-door-status"
        >
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--vg-text-muted)' }}>
              {t.simulator.ribbon.doorState}
            </div>
            <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
              <span className="text-xs font-extrabold truncate" style={{ color: doorColor }}>
                {doorLabel}
              </span>
              {doorOpenElapsedSeconds !== null && (
                <span
                  className="font-mono tabular-nums text-[11px] font-bold"
                  dir={lang === 'ar' ? 'rtl' : 'ltr'}
                  style={{ color: 'var(--vg-text-muted)' }}
                >
                  ({formatDuration(doorOpenElapsedSeconds, lang)})
                </span>
              )}
            </div>
          </div>
          {doorState === 'CLOSED' ? (
            <DoorClosed className="w-4 h-4 shrink-0 text-[#10B981]" />
          ) : doorState === 'DOOR_AJAR' ? (
            <ShieldAlert className="w-4 h-4 shrink-0 text-[#EF4444]" />
          ) : (
            <DoorOpen className="w-4 h-4 shrink-0 text-[#F59E0B]" />
          )}
        </div>

        {/* Time-Lapse Aging Speed */}
        <div
          className="rounded-xl px-3 py-2.5 border flex items-center justify-between gap-2 min-w-0"
          style={{
            backgroundColor:
              multiplier > 1 ? 'rgba(245, 158, 11, 0.12)' : 'var(--vg-surface-subtle)',
            borderColor: multiplier > 1 ? 'rgba(245, 158, 11, 0.45)' : 'var(--vg-border)',
          }}
          data-testid="ribbon-timelapse"
        >
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--vg-text-muted)' }}>
              {t.simulator.ribbon.agingSpeed}
            </div>
            <div
              className="vg-num text-sm font-extrabold"
              style={{ color: multiplier > 1 ? '#F59E0B' : multiplier === 0 ? '#64748B' : '#005EFF' }}
            >
              {multiplier.toLocaleString('en-US')}×
            </div>
          </div>
          <Gauge
            className="w-4 h-4 shrink-0"
            style={{ color: multiplier > 1 ? '#F59E0B' : '#005EFF' }}
          />
        </div>
      </div>

      {/* Bottom Row: Compact Live SoH % & Stress Pills for CAP-01/02/03 + REACTOR-01 */}
      {components.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--vg-text-muted)' }}>
            {t.simulator.ribbon.componentSoh}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {components.map((comp) => {
              const st = stressStyle(comp.stress_status);
              return (
                <div
                  key={comp.code}
                  data-testid={`ribbon-comp-${comp.code}`}
                  className="rounded-xl px-3 py-2 border flex items-center justify-between gap-2 min-w-0"
                  style={{
                    backgroundColor: 'var(--vg-surface-subtle)',
                    borderColor: 'var(--vg-border)',
                  }}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="vg-num text-xs font-extrabold">{comp.code}</span>
                      <span
                        className="vg-num text-xs font-bold"
                        style={{ color: sohColor(comp.soh_percent) }}
                      >
                        {comp.soh_percent.toFixed(1)}%
                      </span>
                    </div>
                    <div className="vg-num text-[10px] mt-0.5 truncate" style={{ color: 'var(--vg-text-muted)' }}>
                      {comp.last_voltage_v.toFixed(0)}V • {comp.last_current_a.toFixed(1)}A •{' '}
                      {comp.last_temperature_c.toFixed(1)}°C
                    </div>
                  </div>
                  <span
                    className="shrink-0 text-[10px] font-extrabold px-2 py-0.5 rounded-full border uppercase"
                    style={{
                      color: st.color,
                      backgroundColor: st.bg,
                      borderColor: st.border,
                    }}
                  >
                    {stressLabel(comp.stress_status)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
