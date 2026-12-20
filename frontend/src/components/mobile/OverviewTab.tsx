import {
  Activity,
  AlertTriangle,
  CalendarClock,
  ChevronRight,
  Clock,
  DoorClosed,
  DoorOpen,
  Flame,
  Gauge,
  MapPin,
  ShieldAlert,
  Thermometer,
  Waves,
  Zap,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import type { UnauthorizedAlertState } from '../../hooks/useLivePanel';
import type { SystemSnapshot, SystemStatus } from '../../schemas/panel';
import {
  formatDuration,
  formatFacilityClock,
  formatFacilityDate,
  formatShortDate,
  localizeComponentTitle,
} from '../../utils/format';
import { EngineerAvatar } from '../EngineerAvatar';
import type { MobileTabId } from './MobileBottomNav';

interface OverviewTabProps {
  snapshot: SystemSnapshot;
  effectiveSystemStatus: SystemStatus;
  nowMs: number;
  isHardwareStale: boolean;
  doorOpenElapsedSeconds: number | null;
  latestUnauthorizedAlert: UnauthorizedAlertState | null;
  onNavigateTab: (tab: MobileTabId, opts?: { alertsSegment?: 'notifications' | 'access' }) => void;
}

function getStatusVisual(status: SystemStatus) {
  switch (status) {
    case 'FIRE_EMERGENCY':
      return { color: '#EF4444', bg: 'rgba(239, 68, 68, 0.14)', border: 'rgba(239, 68, 68, 0.45)' };
    case 'CRITICAL_HEALTH':
      return { color: '#EF4444', bg: 'rgba(239, 68, 68, 0.12)', border: 'rgba(239, 68, 68, 0.4)' };
    case 'SECURITY_WARNING':
    case 'HARDWARE_OFFLINE':
    case 'MAINTENANCE_ATTENTION':
      return { color: '#F59E0B', bg: 'rgba(245, 158, 11, 0.13)', border: 'rgba(245, 158, 11, 0.42)' };
    default:
      return { color: '#10B981', bg: 'rgba(16, 185, 129, 0.13)', border: 'rgba(16, 185, 129, 0.4)' };
  }
}

function getSohColor(soh: number, stress: string): string {
  if (stress === 'CRITICAL' || soh <= 30) return '#EF4444';
  if (stress === 'OVERSTRESS' || stress === 'ELEVATED' || soh <= 70) return '#F59E0B';
  return '#10B981';
}

export function OverviewTab({
  snapshot,
  effectiveSystemStatus,
  nowMs,
  isHardwareStale,
  doorOpenElapsedSeconds,
  latestUnauthorizedAlert,
  onNavigateTab,
}: OverviewTabProps) {
  const { t, lang } = useLanguage();
  const timezone = snapshot.config.timezone || 'Africa/Cairo';
  const timeLapse = snapshot.hardware.time_lapse_multiplier ?? 1;
  const statusVis = getStatusVisual(effectiveSystemStatus);
  const tel = snapshot.latest_telemetry;
  const access = snapshot.access;
  const maint = snapshot.maintenance;

  const nominalV = snapshot.config.nominalSystemVoltageV || 400;
  const nominalHz = snapshot.config.nominalFrequencyHz || 50;

  const vWarn = tel ? Math.abs(tel.panel_voltage_v - nominalV) / nominalV > 0.1 : false;
  const pfWarn = tel?.power_factor !== null && tel?.power_factor !== undefined ? tel.power_factor < 0.9 : false;
  const freqWarn =
    tel?.frequency_hz !== null && tel?.frequency_hz !== undefined
      ? Math.abs(tel.frequency_hz - nominalHz) > 0.5
      : false;
  const tempWarn = tel?.ambient_temp_c !== null && tel?.ambient_temp_c !== undefined ? tel.ambient_temp_c >= 45 : false;
  const thdWarn =
    tel?.thd_voltage_pct !== null && tel?.thd_voltage_pct !== undefined ? tel.thd_voltage_pct >= 5.0 : false;

  const kpis = [
    {
      key: 'voltage',
      label: t.telemetry.voltage,
      value: tel ? `${tel.panel_voltage_v.toFixed(1)}` : '—',
      unit: 'V',
      warn: vWarn,
      Icon: Zap,
      accent: '#005EFF',
    },
    {
      key: 'current',
      label: t.telemetry.current,
      value: tel ? `${tel.panel_current_a.toFixed(1)}` : '—',
      unit: 'A',
      warn: false,
      Icon: Activity,
      accent: '#00B8E6',
    },
    {
      key: 'pf',
      label: t.telemetry.powerFactor,
      value: tel?.power_factor !== null && tel?.power_factor !== undefined ? tel.power_factor.toFixed(3) : '—',
      unit: 'cos φ',
      warn: pfWarn,
      Icon: Gauge,
      accent: '#10B981',
    },
    {
      key: 'freq',
      label: t.telemetry.frequency,
      value: tel?.frequency_hz !== null && tel?.frequency_hz !== undefined ? tel.frequency_hz.toFixed(2) : '—',
      unit: 'Hz',
      warn: freqWarn,
      Icon: Waves,
      accent: '#00DCFF',
    },
    {
      key: 'temp',
      label: t.telemetry.ambientTemp,
      value: tel?.ambient_temp_c !== null && tel?.ambient_temp_c !== undefined ? tel.ambient_temp_c.toFixed(1) : '—',
      unit: '°C',
      warn: tempWarn,
      Icon: Thermometer,
      accent: '#F59E0B',
    },
    {
      key: 'thd',
      label: t.telemetry.thdVoltage,
      value: tel?.thd_voltage_pct !== null && tel?.thd_voltage_pct !== undefined ? tel.thd_voltage_pct.toFixed(2) : '—',
      unit: '%',
      warn: thdWarn,
      Icon: AlertTriangle,
      accent: '#8B5CF6',
    },
  ];

  const isDoorOpen = access.door_state === 'OPEN' || access.door_state === 'DOOR_AJAR';
  const isDoorAjar = access.door_state === 'DOOR_AJAR';
  const maintPct =
    maint.interval_operating_hours > 0
      ? Math.min(100, Math.round((maint.operating_hours_since_maintenance / maint.interval_operating_hours) * 100))
      : 0;
  const maintColor =
    maint.status === 'OVERDUE' ? '#EF4444' : maint.status === 'DUE_SOON' ? '#F59E0B' : '#10B981';

  const chevronClass = `w-4 h-4 shrink-0 ${lang === 'ar' ? 'rotate-180' : ''}`;

  return (
    <div className="flex flex-col gap-3.5" data-testid="mobile-overview-tab">
      {/* 1. System Health Hero Card */}
      <section className="vg-card rounded-3xl p-4 relative overflow-hidden">
        <div
          className="absolute inset-x-0 top-0 h-1"
          style={{
            backgroundImage: 'linear-gradient(90deg, #005EFF 0%, #00B8E6 55%, #00DCFF 100%)',
          }}
        />

        <div className="flex items-start justify-between gap-2.5 flex-wrap">
          <div className="min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--vg-text-muted)' }}>
              {t.mobile.overview.systemHealthTitle}
            </span>
            <div className="mt-1.5 flex items-center gap-2 flex-wrap">
              <span
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold border"
                style={{
                  backgroundColor: statusVis.bg,
                  borderColor: statusVis.border,
                  color: statusVis.color,
                }}
              >
                {effectiveSystemStatus === 'FIRE_EMERGENCY' ? (
                  <Flame className="w-3.5 h-3.5" />
                ) : (
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: statusVis.color }} />
                )}
                <span>{t.systemStatus[effectiveSystemStatus]}</span>
              </span>

              {timeLapse > 1 && (
                <span className="vg-num text-[11px] font-extrabold px-2.5 py-1 rounded-full bg-[#8B5CF6]/15 text-[#A78BFA] border border-[#8B5CF6]/35">
                  {t.topbar.timeLapse} {timeLapse.toLocaleString('en-US')}×
                </span>
              )}
            </div>
          </div>

          <div className="text-end shrink-0">
            <div className="vg-num text-lg font-extrabold leading-none" style={{ color: 'var(--vg-text)' }}>
              {formatFacilityClock(nowMs, timezone, lang)}
            </div>
            <div className="text-[11px] mt-1 font-medium" style={{ color: 'var(--vg-text-muted)' }}>
              {formatFacilityDate(nowMs, timezone, lang)}
            </div>
          </div>
        </div>

        <div
          className="mt-3 pt-3 border-t flex items-center justify-between gap-2 text-xs"
          style={{ borderColor: 'var(--vg-border)', color: 'var(--vg-text-secondary)' }}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <MapPin className="w-3.5 h-3.5 text-[#00B8E6] shrink-0" />
            <span className="truncate font-semibold">{snapshot.config.panelLocation}</span>
          </div>
          <span className="vg-num text-[11px] shrink-0 font-bold" style={{ color: 'var(--vg-text-muted)' }}>
            {snapshot.config.panelId}
          </span>
        </div>
      </section>

      {/* 2. 2×3 Live Electrical KPI Grid */}
      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-xs font-extrabold uppercase tracking-wider" style={{ color: 'var(--vg-text-secondary)' }}>
            {t.mobile.overview.liveKpisTitle}
          </h2>
          {isHardwareStale && (
            <span className="text-[10px] font-bold text-[#F59E0B]">{t.topbar.hwOffline}</span>
          )}
        </div>

        <div className={`grid grid-cols-2 gap-2.5 ${isHardwareStale ? 'opacity-75' : ''}`}>
          {kpis.map(({ key, label, value, unit, warn, Icon, accent }) => (
            <div
              key={key}
              className="vg-card rounded-2xl p-3 flex flex-col gap-1.5"
              style={{
                borderColor: warn ? 'rgba(245, 158, 11, 0.55)' : undefined,
                backgroundColor: warn ? 'rgba(245, 158, 11, 0.06)' : undefined,
              }}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[11px] font-semibold truncate" style={{ color: 'var(--vg-text-muted)' }}>
                  {label}
                </span>
                <Icon className="w-3.5 h-3.5 shrink-0" style={{ color: warn ? '#F59E0B' : accent }} />
              </div>
              <div className="flex items-baseline gap-1.5">
                <span
                  className="vg-num text-xl font-extrabold tracking-tight leading-none"
                  style={{ color: warn ? '#F59E0B' : 'var(--vg-text)' }}
                >
                  {value}
                </span>
                <span className="vg-num text-[11px] font-bold" style={{ color: 'var(--vg-text-muted)' }}>
                  {unit}
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 3. Component Health Strip */}
      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-xs font-extrabold uppercase tracking-wider" style={{ color: 'var(--vg-text-secondary)' }}>
            {t.mobile.overview.componentHealthTitle}
          </h2>
          <button
            type="button"
            onClick={() => onNavigateTab('assets')}
            className="inline-flex items-center gap-0.5 text-xs font-bold text-[#005EFF] cursor-pointer"
          >
            <span>{t.mobile.overview.viewAllAssets}</span>
            <ChevronRight className={chevronClass} />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {snapshot.components.map((comp) => {
            const sohColor = getSohColor(comp.soh_percent, comp.stress_status);
            const stressKey = comp.stress_status as keyof typeof t.health.stress;
            const stressLabel = t.health.stress[stressKey] ?? comp.stress_status;
            const sohClamped = Math.max(0, Math.min(100, comp.soh_percent));

            return (
              <button
                key={comp.id}
                type="button"
                onClick={() => onNavigateTab('assets')}
                className="vg-card rounded-2xl p-3 text-start flex flex-col gap-2 cursor-pointer transition-transform active:scale-[0.98]"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="vg-num text-[11px] font-extrabold text-[#005EFF]">{comp.code}</span>
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: comp.is_energized ? '#10B981' : '#64748B' }}
                    title={comp.is_energized ? t.health.energized : t.health.standby}
                  />
                </div>

                <div className="text-xs font-bold truncate" style={{ color: 'var(--vg-text)' }}>
                  {localizeComponentTitle(comp, lang)}
                </div>

                <div className="flex items-baseline justify-between gap-1">
                  <span className="vg-num text-lg font-extrabold leading-none" style={{ color: sohColor }}>
                    {comp.soh_percent.toFixed(1)}%
                  </span>
                  <span
                    className="text-[10px] font-extrabold px-1.5 py-0.5 rounded-md truncate"
                    style={{
                      backgroundColor: `${sohColor}1C`,
                      color: sohColor,
                    }}
                  >
                    {stressLabel}
                  </span>
                </div>

                <div
                  className="w-full h-1.5 rounded-full overflow-hidden"
                  style={{ backgroundColor: 'var(--vg-border)' }}
                >
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{ width: `${sohClamped}%`, backgroundColor: sohColor }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 4. Live Door Status Card */}
      <section className="vg-card rounded-3xl p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div
              className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
              style={{
                backgroundColor: isDoorAjar
                  ? 'rgba(245, 158, 11, 0.16)'
                  : isDoorOpen
                    ? 'rgba(0, 94, 255, 0.14)'
                    : 'rgba(16, 185, 129, 0.14)',
                color: isDoorAjar ? '#F59E0B' : isDoorOpen ? '#005EFF' : '#10B981',
              }}
            >
              {isDoorOpen ? <DoorOpen className="w-4 h-4" /> : <DoorClosed className="w-4 h-4" />}
            </div>
            <div>
              <h3 className="text-xs font-extrabold">{t.mobile.overview.doorStatusTitle}</h3>
              <span
                className="text-[11px] font-bold"
                style={{ color: isDoorAjar ? '#F59E0B' : isDoorOpen ? '#005EFF' : '#10B981' }}
              >
                {isDoorAjar
                  ? t.access.doorAjar
                  : isDoorOpen
                    ? t.access.doorOpen
                    : t.access.doorClosed}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigateTab('alerts', { alertsSegment: 'access' })}
            className="inline-flex items-center gap-0.5 text-xs font-bold text-[#005EFF] cursor-pointer"
          >
            <span>{t.mobile.overview.viewAccessLog}</span>
            <ChevronRight className={chevronClass} />
          </button>
        </div>

        {latestUnauthorizedAlert && (
          <div
            role="alert"
            className="rounded-2xl p-3 border flex items-start gap-2.5"
            style={{
              backgroundColor: 'rgba(239, 68, 68, 0.12)',
              borderColor: 'rgba(239, 68, 68, 0.45)',
            }}
          >
            <ShieldAlert className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-[#EF4444]">{t.access.unauthorizedAlert}</div>
              <div className="text-[11px] mt-0.5" style={{ color: 'var(--vg-text-secondary)' }}>
                {t.access.biometricId}: <span className="vg-num font-bold">{latestUnauthorizedAlert.biometricId}</span>
              </div>
            </div>
          </div>
        )}

        {isDoorOpen ? (
          <div
            className="rounded-2xl p-3 border flex items-center justify-between gap-2.5"
            style={{
              backgroundColor: 'var(--vg-surface-subtle)',
              borderColor: isDoorAjar ? 'rgba(245, 158, 11, 0.45)' : 'var(--vg-border)',
            }}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <EngineerAvatar
                name={access.opened_by_name}
                photoUrl={access.opened_by_photo_url}
                size="sm"
              />
              <div className="min-w-0">
                <div className="text-xs font-extrabold truncate" dir="auto">
                  {access.opened_by_name || t.access.currentlyInside}
                </div>
                {access.opened_by_role && (
                  <div className="text-[11px] truncate" style={{ color: 'var(--vg-text-muted)' }}>
                    {access.opened_by_role}
                  </div>
                )}
              </div>
            </div>

            <div className="shrink-0 text-end">
              <div className="text-[10px] font-semibold" style={{ color: 'var(--vg-text-muted)' }}>
                {t.access.openDuration}
              </div>
              <div
                className="text-xs font-extrabold inline-flex items-center gap-1"
                style={{ color: isDoorAjar ? '#F59E0B' : '#005EFF' }}
              >
                <Clock className="w-3 h-3" />
                <span
                  className="font-mono tabular-nums"
                  dir={lang === 'ar' ? 'rtl' : 'ltr'}
                >
                  {formatDuration(doorOpenElapsedSeconds ?? access.open_elapsed_seconds, lang)}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <p className="text-xs" style={{ color: 'var(--vg-text-muted)' }}>
            {t.access.cabinetSecured}
          </p>
        )}
      </section>

      {/* 5. Preventive Maintenance Summary Card */}
      <section className="vg-card rounded-3xl p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div
              className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: `${maintColor}1F`, color: maintColor }}
            >
              <CalendarClock className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-xs font-extrabold">{t.mobile.overview.maintenanceSummaryTitle}</h3>
              <span className="text-[11px] font-bold" style={{ color: maintColor }}>
                {maint.status === 'OVERDUE'
                  ? t.maintenance.statusOverdue
                  : maint.status === 'DUE_SOON'
                    ? t.maintenance.statusDueSoon
                    : t.maintenance.statusOk}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigateTab('safety')}
            className="inline-flex items-center gap-0.5 text-xs font-bold text-[#005EFF] cursor-pointer"
          >
            <span>{t.mobile.overview.viewSafety}</span>
            <ChevronRight className={chevronClass} />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5 text-xs">
          <div
            className="rounded-xl p-2.5 border"
            style={{ backgroundColor: 'var(--vg-surface-subtle)', borderColor: 'var(--vg-border)' }}
          >
            <div className="text-[10px] font-semibold" style={{ color: 'var(--vg-text-muted)' }}>
              {maint.days_remaining < 0 ? t.maintenance.daysOverdue : t.maintenance.daysRemaining}
            </div>
            <div className="vg-num text-base font-extrabold mt-0.5" style={{ color: maintColor }}>
              {Math.abs(Math.round(maint.days_remaining))} {t.health.daysUnit}
            </div>
          </div>
          <div
            className="rounded-xl p-2.5 border"
            style={{ backgroundColor: 'var(--vg-surface-subtle)', borderColor: 'var(--vg-border)' }}
          >
            <div className="text-[10px] font-semibold" style={{ color: 'var(--vg-text-muted)' }}>
              {t.maintenance.nextServiceDate}
            </div>
            <div className="text-xs font-extrabold mt-1 truncate">
              {formatShortDate(maint.next_due_at, timezone, lang)}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-[11px]">
            <span style={{ color: 'var(--vg-text-muted)' }}>{t.maintenance.operatingHours}</span>
            <span className="vg-num font-bold">
              {Math.round(maint.operating_hours_since_maintenance)} / {Math.round(maint.interval_operating_hours)} h ({maintPct}%)
            </span>
          </div>
          <div className="w-full h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--vg-border)' }}>
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{ width: `${maintPct}%`, backgroundColor: maintColor }}
            />
          </div>
        </div>
      </section>
    </div>
  );
}
