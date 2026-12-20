import type { Language } from '../i18n/translations';
import type {
  AccessState,
  FireAlarmState,
  MaintenanceSchedule,
  PanelComponent,
  SystemStatus,
} from '../schemas/panel';

function safeDate(input: string | Date | number | null | undefined): Date | null {
  if (input === null || input === undefined) return null;
  const d = input instanceof Date ? input : new Date(input);
  return Number.isNaN(d.getTime()) ? null : d;
}

function getSafeTimezone(tz?: string | null): string {
  const candidate = tz?.trim() || 'Africa/Cairo';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: candidate }).format(new Date());
    return candidate;
  } catch {
    return 'UTC';
  }
}

export function formatFacilityClock(
  dateInput: string | Date | number,
  timezone?: string | null,
  lang: Language = 'en',
): string {
  const d = safeDate(dateInput);
  if (!d) return '--:--:--';
  const tz = getSafeTimezone(timezone);
  const locale = lang === 'ar' ? 'en-GB' : 'en-GB';
  return new Intl.DateTimeFormat(locale, {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(d);
}

export function formatFacilityDate(
  dateInput: string | Date | number,
  timezone?: string | null,
  lang: Language = 'en',
): string {
  const d = safeDate(dateInput);
  if (!d) return '—';
  const tz = getSafeTimezone(timezone);
  const locale = lang === 'ar' ? 'ar-EG' : 'en-US';
  return new Intl.DateTimeFormat(locale, {
    timeZone: tz,
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(d);
}

export function formatShortTimestamp(
  dateInput: string | Date | number | null | undefined,
  timezone?: string | null,
  lang: Language = 'en',
): string {
  const d = safeDate(dateInput);
  if (!d) return '—';
  const tz = getSafeTimezone(timezone);
  return new Intl.DateTimeFormat(lang === 'ar' ? 'en-GB' : 'en-US', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(d);
}

export function formatShortDate(
  dateInput: string | Date | number | null | undefined,
  timezone?: string | null,
  lang: Language = 'en',
): string {
  const d = safeDate(dateInput);
  if (!d) return '—';
  const tz = getSafeTimezone(timezone);
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-US', {
    timeZone: tz,
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(d);
}

export function formatChartTick(
  dateInput: string | null | undefined,
  timezone?: string | null,
): string {
  const d = safeDate(dateInput);
  if (!d) return '';
  const tz = getSafeTimezone(timezone);
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(d);
}

export function formatDuration(totalSeconds: number | null | undefined, lang: Language = 'en'): string {
  if (totalSeconds === null || totalSeconds === undefined || !Number.isFinite(totalSeconds)) {
    return lang === 'ar' ? '0ث' : '0s';
  }
  const secs = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(secs / 3600);
  const minutes = Math.floor((secs % 3600) / 60);
  const rem = secs % 60;
  if (lang === 'ar') {
    if (hours > 0) return `${hours}س ${String(minutes).padStart(2, '0')}د ${String(rem).padStart(2, '0')}ث`;
    if (minutes > 0) return `${minutes}د ${String(rem).padStart(2, '0')}ث`;
    return `${rem}ث`;
  }
  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, '0')}m ${String(rem).padStart(2, '0')}s`;
  if (minutes > 0) return `${minutes}m ${String(rem).padStart(2, '0')}s`;
  return `${rem}s`;
}

export function formatRemainingLife(
  days: number,
  hours: number,
  lang: Language,
): { primary: string; secondary: string } {
  const safeDays = Math.max(0, days);
  const safeHours = Math.max(0, hours);
  if (safeDays >= 365) {
    const yrs = (safeDays / 365).toFixed(1);
    return {
      primary: `${yrs} ${lang === 'ar' ? 'سنة' : 'yrs'}`,
      secondary: `${Math.round(safeDays).toLocaleString('en-US')} ${lang === 'ar' ? 'يوم' : 'd'}`,
    };
  }
  if (safeDays >= 2) {
    return {
      primary: `${Math.round(safeDays).toLocaleString('en-US')} ${lang === 'ar' ? 'يوم' : 'days'}`,
      secondary: `${Math.round(safeHours).toLocaleString('en-US')} ${lang === 'ar' ? 'ساعة' : 'h'}`,
    };
  }
  return {
    primary: `${safeHours.toFixed(1)} ${lang === 'ar' ? 'ساعة' : 'hrs'}`,
    secondary: `${safeDays.toFixed(1)} ${lang === 'ar' ? 'يوم' : 'd'}`,
  };
}

export function localizeComponentTitle(comp: PanelComponent, lang: Language): string {
  if (lang === 'en') return comp.name;
  if (comp.component_type === 'DETUNED_REACTOR') {
    const pct = comp.detuning_factor_pct ? `${comp.detuning_factor_pct}%` : '7%';
    return `المفاعل المحدد للتوافقيات ${pct}`;
  }
  const kvar = comp.rated_kvar ? `${comp.rated_kvar} kVAR` : '';
  return `مكثف قدرة — مرحلة ${comp.stage_number}${kvar ? ` (${kvar})` : ''}`;
}

export function computeSystemStatus(params: {
  fireAlarm: FireAlarmState;
  hardwareOnline: boolean;
  access: AccessState;
  components: PanelComponent[];
  maintenance: MaintenanceSchedule;
}): SystemStatus {
  const { fireAlarm, hardwareOnline, access, components, maintenance } = params;
  if (fireAlarm.state === 'ACTIVE' || fireAlarm.state === 'ACKNOWLEDGED') {
    return 'FIRE_EMERGENCY';
  }
  if (!hardwareOnline) {
    return 'HARDWARE_OFFLINE';
  }
  if (access.door_state === 'DOOR_AJAR') {
    return 'SECURITY_WARNING';
  }
  if (components.some((c) => c.soh_percent <= 30 || c.stress_status === 'CRITICAL')) {
    return 'CRITICAL_HEALTH';
  }
  if (maintenance.status === 'OVERDUE' || components.some((c) => c.soh_percent <= 70)) {
    return 'MAINTENANCE_ATTENTION';
  }
  return 'NOMINAL';
}
