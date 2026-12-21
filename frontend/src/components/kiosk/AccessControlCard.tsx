import { Clock, DoorClosed, DoorOpen, Lock, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import type { AccessState, RecentAccessLog } from '../../schemas/panel';
import type { UnauthorizedAlertState } from '../../hooks/useLivePanel';
import { formatDuration, formatShortTimestamp } from '../../utils/format';
import { EngineerAvatar } from '../EngineerAvatar';

interface AccessControlCardProps {
  access: AccessState;
  recentLogs: RecentAccessLog[];
  doorOpenElapsedSeconds: number | null;
  unauthorizedAlert: UnauthorizedAlertState | null;
  timezone: string;
}

export function AccessControlCard({
  access,
  recentLogs,
  doorOpenElapsedSeconds,
  unauthorizedAlert,
  timezone,
}: AccessControlCardProps) {
  const { t, lang } = useLanguage();

  const isDoorOpen = access.door_state === 'OPEN';
  const isDoorAjar = access.door_state === 'DOOR_AJAR';
  const latestAuthorizedLog = recentLogs.find((l) => l.engineer_name);
  const latestIsUnauthorized =
    unauthorizedAlert !== null ||
    (recentLogs[0]?.event_type === 'UNAUTHORIZED_ATTEMPT' && access.door_state === 'CLOSED');

  const displayName =
    (isDoorOpen || isDoorAjar ? access.opened_by_name : null) ??
    latestAuthorizedLog?.engineer_name ??
    null;
  const displayRole =
    (isDoorOpen || isDoorAjar ? access.opened_by_role : null) ??
    latestAuthorizedLog?.engineer_role ??
    null;
  const displayPhoto =
    (isDoorOpen || isDoorAjar ? access.opened_by_photo_url : null) ??
    latestAuthorizedLog?.engineer_photo_url ??
    null;
  const displayTimestamp =
    (isDoorOpen || isDoorAjar ? access.opened_at : null) ??
    latestAuthorizedLog?.timestamp ??
    access.last_event_at;

  const badgeStyle = isDoorAjar
    ? {
        bg: 'rgba(239, 68, 68, 0.14)',
        border: 'rgba(239, 68, 68, 0.45)',
        color: '#EF4444',
        label: t.access.doorAjar,
        Icon: ShieldAlert,
      }
    : isDoorOpen
      ? {
          bg: 'rgba(0, 94, 255, 0.14)',
          border: 'rgba(0, 94, 255, 0.4)',
          color: '#005EFF',
          label: t.access.doorOpen,
          Icon: DoorOpen,
        }
      : {
          bg: 'rgba(16, 185, 129, 0.12)',
          border: 'rgba(16, 185, 129, 0.36)',
          color: '#10B981',
          label: t.access.doorClosed,
          Icon: DoorClosed,
        };

  const StatusIcon = badgeStyle.Icon;

  return (
    <section
      className={`vg-card rounded-2xl p-3 flex flex-col justify-between gap-2 relative overflow-hidden ${
        isDoorAjar || latestIsUnauthorized ? 'ring-1 ring-[#EF4444]/50' : ''
      }`}
      data-testid="access-control-card"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-[#005EFF]/12 text-[#005EFF] flex items-center justify-center shrink-0">
            <Lock className="w-4 h-4" />
          </div>
          <h2 className="text-sm font-bold tracking-tight truncate" style={{ color: 'var(--vg-text)' }}>
            {t.access.sectionTitle}
          </h2>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider border shrink-0 ${
            isDoorAjar ? 'animate-pulse' : ''
          }`}
          style={{
            backgroundColor: badgeStyle.bg,
            borderColor: badgeStyle.border,
            color: badgeStyle.color,
          }}
        >
          <StatusIcon className="w-3.5 h-3.5" />
          {badgeStyle.label}
        </span>
      </div>

      {/* Prominent Unauthorized Attempt Banner */}
      {latestIsUnauthorized && (
        <div
          className="rounded-xl px-3 py-2.5 border flex items-start gap-2.5 animate-pulse"
          style={{
            backgroundColor: 'rgba(239, 68, 68, 0.12)',
            borderColor: 'rgba(239, 68, 68, 0.45)',
          }}
          data-testid="unauthorized-alert-banner"
        >
          <ShieldAlert className="w-5 h-5 text-[#EF4444] shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-extrabold text-[#EF4444] tracking-wide">
              {t.access.unauthorizedAlert}
            </div>
            <div className="text-[11px] mt-0.5" style={{ color: 'var(--vg-text-secondary)' }}>
              {unauthorizedAlert
                ? unauthorizedAlert.biometricId
                  ? `${t.access.biometricId}: ${unauthorizedAlert.biometricId} • ${formatShortTimestamp(unauthorizedAlert.timestamp, timezone, lang)}`
                  : `${t.access.unauthorizedSub} • ${formatShortTimestamp(unauthorizedAlert.timestamp, timezone, lang)}`
                : recentLogs[0]?.message || t.access.unauthorizedSub}
            </div>
          </div>
        </div>
      )}

      {/* Active / Last Authorized Engineer Card */}
      <div
        className="rounded-xl p-2.5 border flex items-center gap-2.5"
        style={{
          backgroundColor: 'var(--vg-surface-subtle)',
          borderColor: isDoorAjar
            ? 'rgba(239, 68, 68, 0.4)'
            : isDoorOpen
              ? 'rgba(0, 94, 255, 0.35)'
              : 'var(--vg-border)',
        }}
      >
        <EngineerAvatar
          name={displayName}
          photoUrl={displayPhoto}
          size="lg"
          ringColor={isDoorAjar ? '#EF4444' : isDoorOpen ? '#005EFF' : undefined}
        />

        <div className="min-w-0 flex-1">
          <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--vg-text-subtle)' }}>
            {isDoorOpen || isDoorAjar ? t.access.currentlyInside : t.access.lastAuthorized}
          </div>
          {displayName ? (
            <>
              <div
                dir="auto"
                className="text-sm font-bold truncate mt-0.5"
                style={{ color: 'var(--vg-text)' }}
              >
                {displayName}
              </div>
              <div
                dir="auto"
                className="text-xs truncate"
                style={{ color: 'var(--vg-text-muted)' }}
              >
                {displayRole || '—'}
              </div>
            </>
          ) : (
            <div className="text-xs mt-1" style={{ color: 'var(--vg-text-muted)' }}>
              {isDoorOpen || isDoorAjar ? badgeStyle.label : t.access.noRecentEvents}
            </div>
          )}
        </div>

        {/* Live Open-Duration Counter OR Timestamp */}
        {(isDoorOpen || isDoorAjar) && doorOpenElapsedSeconds !== null ? (
          <div
            className="rounded-xl px-2.5 py-1.5 border text-center shrink-0"
            style={{
              backgroundColor: isDoorAjar ? 'rgba(239, 68, 68, 0.14)' : 'rgba(0, 94, 255, 0.12)',
              borderColor: isDoorAjar ? 'rgba(239, 68, 68, 0.4)' : 'rgba(0, 94, 255, 0.3)',
            }}
          >
            <div
              className="text-[9.5px] font-bold uppercase tracking-wider"
              style={{ color: isDoorAjar ? '#EF4444' : '#005EFF' }}
            >
              {t.access.openDuration}
            </div>
            <div
              className="font-mono tabular-nums text-sm font-extrabold mt-0.5"
              dir={lang === 'ar' ? 'rtl' : 'ltr'}
              style={{ color: isDoorAjar ? '#EF4444' : '#005EFF' }}
            >
              {formatDuration(doorOpenElapsedSeconds, lang)}
            </div>
          </div>
        ) : (
          displayTimestamp && (
            <div className="text-end shrink-0">
              <div className="text-[10px] flex items-center justify-end gap-1" style={{ color: 'var(--vg-text-subtle)' }}>
                <Clock className="w-3 h-3" />
                {t.access.lastEvent}
              </div>
              <div className="vg-num text-xs font-semibold mt-0.5" style={{ color: 'var(--vg-text-secondary)' }}>
                {formatShortTimestamp(displayTimestamp, timezone, lang)}
              </div>
            </div>
          )
        )}
      </div>

      {/* Bottom status guidance / last entry summary */}
      <div className="flex items-center justify-between gap-2 text-[11px]" style={{ color: 'var(--vg-text-muted)' }}>
        <span className="inline-flex items-center gap-1.5 truncate">
          {isDoorAjar ? (
            <ShieldAlert className="w-3.5 h-3.5 text-[#EF4444] shrink-0" />
          ) : (
            <ShieldCheck className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
          )}
          <span className="truncate">
            {isDoorAjar
              ? t.access.latchRequired
              : isDoorOpen && access.opened_at
                ? `${t.access.openedAt}: ${formatShortTimestamp(access.opened_at, timezone, lang)}`
                : t.access.cabinetSecured}
          </span>
        </span>
      </div>
    </section>
  );
}
