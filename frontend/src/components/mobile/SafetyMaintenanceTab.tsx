import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  AlertCircle,
  AlertOctagon,
  CalendarClock,
  CalendarCog,
  CheckCircle2,
  ClipboardCheck,
  Cpu,
  Flame,
  Globe,
  Loader2,
  Lock,
  LogOut,
  Monitor,
  Moon,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sun,
  UserCog,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ApiError, panelApi } from '../../api/panelApi';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useTheme } from '../../context/ThemeContext';
import type { Engineer, FireEventItem, MaintenanceLogItem } from '../../schemas/mobile';
import type { FireAlarmState, MaintenanceSchedule } from '../../schemas/panel';
import { formatShortDate, formatShortTimestamp } from '../../utils/format';
import { EngineerAvatar } from '../EngineerAvatar';
import { CompleteMaintenanceModal, ScheduleConfigModal } from './MaintenanceModals';
import { getRoleBadgeStyle } from './ProfileModal';

interface SafetyMaintenanceTabProps {
  fireAlarm: FireAlarmState;
  maintenance: MaintenanceSchedule;
  engineers: Engineer[];
  timezone: string;
  onStateMutated: () => void;
  onOpenProfile: () => void;
  sirenMuted: boolean;
  sirenAutoplayBlocked: boolean;
  onToggleSirenMute: () => void;
  onUnlockSiren: () => void;
}

export function SafetyMaintenanceTab({
  fireAlarm,
  maintenance,
  engineers,
  timezone,
  onStateMutated,
  onOpenProfile,
  sirenMuted,
  sirenAutoplayBlocked,
  onToggleSirenMute,
  onUnlockSiren,
}: SafetyMaintenanceTabProps) {
  const { t, lang, toggleLang } = useLanguage();
  const { isDark, toggleTheme } = useTheme();
  const { user, isAdminOrAbove, logout } = useAuth();
  const { search } = useLocation();
  const isStrict = new URLSearchParams(search).get('strict') === '1';

  // Fire Interlock form state
  const [fireNotes, setFireNotes] = useState<string>('');
  const [confirmSafe, setConfirmSafe] = useState<boolean>(false);
  const [fireBusy, setFireBusy] = useState<boolean>(false);
  const [fireBanner, setFireBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Audit trails
  const [fireEvents, setFireEvents] = useState<FireEventItem[]>([]);
  const [maintLogs, setMaintLogs] = useState<MaintenanceLogItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState<boolean>(true);

  // Maintenance modals & banner
  const [completeModalOpen, setCompleteModalOpen] = useState(false);
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [maintBanner, setMaintBanner] = useState<string | null>(null);

  // Reset confirmation checkbox whenever fire state transitions
  useEffect(() => {
    setConfirmSafe(false);
    setFireNotes('');
  }, [fireAlarm.state]);

  const loadHistories = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const [fEvents, mLogs] = await Promise.all([
        panelApi.listFireEvents(15),
        panelApi.listMaintenanceLogs(30),
      ]);
      setFireEvents(fEvents);
      setMaintLogs(mLogs);
    } catch {
      // keep existing items cleanly
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    void loadHistories();
  }, [loadHistories, fireAlarm.state, maintenance.last_maintenance_at]);

  const showMaintBanner = (msg: string) => {
    setMaintBanner(msg);
    window.setTimeout(() => setMaintBanner((cur) => (cur === msg ? null : cur)), 4500);
  };

  // Step 1: Acknowledge Active Fire (all authenticated roles; server auto-attributes logged-in user)
  const handleAcknowledge = async () => {
    if (fireBusy || fireAlarm.state !== 'ACTIVE' || !user) return;

    setFireBusy(true);
    setFireBanner(null);
    try {
      await panelApi.acknowledgeFireAlarm({
        notes: fireNotes.trim() || null,
      });
      setFireNotes('');
      setFireBanner({ type: 'ok', text: t.mobile.safety.ackSuccess });
      onStateMutated();
      void loadHistories();
    } catch (err) {
      setFireBanner({
        type: 'err',
        text: err instanceof ApiError ? err.detail : 'Failed to acknowledge fire alarm.',
      });
    } finally {
      setFireBusy(false);
    }
  };

  // Step 2: Safe Reset Acknowledged Fire (ADMIN / SUPER_ADMIN only; sensor_triggered === false)
  const executeSafeReset = async (payload: {
    notes: string;
    confirm_safe: true;
  }) => {
    setFireBusy(true);
    setFireBanner(null);
    try {
      await panelApi.resetFireAlarm(payload);
      setFireNotes('');
      setConfirmSafe(false);
      setFireBanner({ type: 'ok', text: t.mobile.safety.resetSuccess });
      onStateMutated();
      void loadHistories();
    } catch (err) {
      setFireBanner({
        type: 'err',
        text: err instanceof ApiError ? err.detail : 'Failed to reset fire alarm.',
      });
    } finally {
      setFireBusy(false);
    }
  };

  const handleSafeReset = () => {
    if (fireBusy || !isAdminOrAbove || fireAlarm.state !== 'ACKNOWLEDGED' || fireAlarm.sensor_triggered) {
      return;
    }
    if (!confirmSafe) {
      setFireBanner({ type: 'err', text: t.mobile.safety.confirmSafeCheck });
      return;
    }
    const cleanNotes = fireNotes.trim() || 'Area inspected and verified safe.';
    if (cleanNotes.length < 2) {
      setFireBanner({ type: 'err', text: t.mobile.assets.validationMinChars });
      return;
    }
    void executeSafeReset({
      notes: cleanNotes,
      confirm_safe: true,
    });
  };

  const isNormal = fireAlarm.state === 'NORMAL';
  const isActive = fireAlarm.state === 'ACTIVE';
  const isAcked = fireAlarm.state === 'ACKNOWLEDGED';
  const canAck = isActive && Boolean(user) && !fireBusy;
  const canSafeReset =
    isAdminOrAbove && isAcked && !fireAlarm.sensor_triggered && confirmSafe && !fireBusy;

  const fireAccent = isActive ? '#EF4444' : isAcked ? '#F59E0B' : '#10B981';

  const maintColor =
    maintenance.status === 'OVERDUE'
      ? '#EF4444'
      : maintenance.status === 'DUE_SOON'
        ? '#F59E0B'
        : '#10B981';
  const maintPct =
    maintenance.interval_operating_hours > 0
      ? Math.min(
          100,
          Math.round(
            (maintenance.operating_hours_since_maintenance / maintenance.interval_operating_hours) *
              100,
          ),
        )
      : 0;

  const inputClass =
    'w-full rounded-xl border px-3 py-2.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#005EFF]/40';
  const inputStyle = {
    backgroundColor: 'var(--vg-surface-subtle)',
    borderColor: 'var(--vg-border-strong)',
    color: 'var(--vg-text)',
  };

  return (
    <div className="flex flex-col gap-4" data-testid="mobile-safety-tab">
      {/* ================================================================= */}
      {/* SECTION A — TWO-STEP FIRE EMERGENCY INTERLOCK PANEL               */}
      {/* ================================================================= */}
      <section
        data-testid="fire-interlock-panel"
        className={`vg-card rounded-3xl p-4 flex flex-col gap-3.5 relative overflow-hidden scroll-mt-32 ${
          isActive ? 'vg-fire-strobe' : ''
        }`}
        style={{
          borderColor: `${fireAccent}80`,
        }}
      >
        <div
          className="absolute inset-x-0 top-0 h-1.5"
          style={{ backgroundColor: fireAccent }}
        />

        {/* State Header */}
        <div className="flex items-start justify-between gap-2.5 pt-0.5">
          <div className="flex items-start gap-2.5 min-w-0">
            <div
              className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                isActive ? 'animate-pulse' : ''
              }`}
              style={{ backgroundColor: `${fireAccent}1F`, color: fireAccent }}
            >
              {isActive ? (
                <Flame className="w-5 h-5" />
              ) : isAcked ? (
                <AlertOctagon className="w-5 h-5" />
              ) : (
                <ShieldCheck className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <span className="text-[10px] font-extrabold uppercase tracking-wider" style={{ color: 'var(--vg-text-muted)' }}>
                {t.mobile.safety.fireSectionTitle}
              </span>
              <h2 className="text-sm font-extrabold leading-snug mt-0.5" style={{ color: fireAccent }}>
                {isActive
                  ? t.mobile.safety.fireActiveTitle
                  : isAcked
                    ? t.mobile.safety.fireAcknowledgedTitle
                    : t.mobile.safety.fireNormalTitle}
              </h2>
            </div>
          </div>

          <span
            className="vg-num shrink-0 text-[10px] font-extrabold px-2.5 py-1 rounded-full border"
            style={{
              backgroundColor: `${fireAccent}1A`,
              borderColor: `${fireAccent}55`,
              color: fireAccent,
            }}
          >
            {fireAlarm.state}
          </span>
        </div>

        {/* Active Fire Siren Controls / Autoplay Unlock Button */}
        {isActive && sirenAutoplayBlocked && !sirenMuted && (
          <div
            role="alert"
            data-testid="mobile-siren-autoplay-banner"
            className="rounded-2xl p-3 border-2 border-[#F59E0B] bg-[#F59E0B]/18 flex flex-col gap-2.5"
          >
            <div className="flex items-center gap-2 text-xs font-bold" style={{ color: 'var(--vg-text)' }}>
              <VolumeX className="w-4 h-4 text-[#F59E0B] shrink-0" />
              <span>{t.mobile.safety.sirenBlockedHint}</span>
            </div>
            <button
              type="button"
              onClick={onUnlockSiren}
              data-testid="mobile-enable-siren-btn"
              className="w-full min-h-11 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-black uppercase tracking-wide bg-[#F59E0B] hover:bg-[#FBBF24] active:bg-[#D97706] text-[#08183A] shadow-md inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Volume2 className="w-4 h-4 shrink-0" />
              <span>{t.mobile.safety.tapToEnableSiren}</span>
            </button>
          </div>
        )}

        {isActive && (!sirenAutoplayBlocked || sirenMuted) && (
          <div
            data-testid="mobile-siren-status-bar"
            className="rounded-2xl px-3 py-2 border flex items-center justify-between gap-2"
            style={{
              backgroundColor: sirenMuted ? 'rgba(245, 158, 11, 0.12)' : 'rgba(239, 68, 68, 0.14)',
              borderColor: sirenMuted ? 'rgba(245, 158, 11, 0.45)' : 'rgba(239, 68, 68, 0.45)',
            }}
          >
            <div className="flex items-center gap-2 min-w-0">
              {sirenMuted ? (
                <VolumeX className="w-4 h-4 text-[#F59E0B] shrink-0" />
              ) : (
                <Volume2 className="w-4 h-4 text-[#EF4444] shrink-0 animate-pulse" />
              )}
              <span
                className="text-[11px] font-extrabold truncate"
                style={{ color: sirenMuted ? '#F59E0B' : '#EF4444' }}
              >
                {sirenMuted ? t.fire.sirenMuted : t.fire.sirenActive}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                if (sirenMuted) {
                  onUnlockSiren();
                }
                onToggleSirenMute();
              }}
              data-testid="mobile-siren-mute-toggle"
              className="shrink-0 rounded-xl px-2.5 py-1.5 text-[11px] font-extrabold border cursor-pointer transition-colors"
              style={{
                backgroundColor: 'var(--vg-surface)',
                borderColor: 'var(--vg-border-strong)',
                color: 'var(--vg-text)',
              }}
            >
              {sirenMuted ? t.fire.unmuteSiren : t.fire.muteSiren}
            </button>
          </div>
        )}

        {/* Physical GPIO Sensor Pin Badge */}
        <div
          data-testid="fire-gpio-sensor-badge"
          className="rounded-2xl p-3 border flex items-center justify-between gap-2"
          style={{
            backgroundColor: fireAlarm.sensor_triggered
              ? 'rgba(239, 68, 68, 0.14)'
              : 'rgba(16, 185, 129, 0.1)',
            borderColor: fireAlarm.sensor_triggered
              ? 'rgba(239, 68, 68, 0.45)'
              : 'rgba(16, 185, 129, 0.35)',
          }}
        >
          <span className="text-[11px] font-bold">{t.fire.sensorStatus}</span>
          <span
            className="text-[11px] font-extrabold inline-flex items-center gap-1.5"
            style={{ color: fireAlarm.sensor_triggered ? '#EF4444' : '#10B981' }}
          >
            <span
              className={`w-2 h-2 rounded-full ${fireAlarm.sensor_triggered ? 'animate-ping' : ''}`}
              style={{ backgroundColor: fireAlarm.sensor_triggered ? '#EF4444' : '#10B981' }}
            />
            <span>
              {fireAlarm.sensor_triggered
                ? t.fire.sensorHigh
                : isNormal
                  ? t.mobile.safety.sensorSafeNormal
                  : t.fire.sensorSafe}
            </span>
          </span>
        </div>

        {fireBanner && (
          <div
            role={fireBanner.type === 'err' ? 'alert' : 'status'}
            className="rounded-2xl p-3 border text-xs font-bold flex items-start gap-2"
            style={{
              backgroundColor:
                fireBanner.type === 'ok'
                  ? 'rgba(16, 185, 129, 0.12)'
                  : 'rgba(239, 68, 68, 0.12)',
              borderColor:
                fireBanner.type === 'ok'
                  ? 'rgba(16, 185, 129, 0.4)'
                  : 'rgba(239, 68, 68, 0.45)',
              color: fireBanner.type === 'ok' ? '#10B981' : '#EF4444',
            }}
          >
            {fireBanner.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{fireBanner.text}</span>
          </div>
        )}

        {isNormal ? (
          <div className="flex flex-col gap-2">
            <p className="text-xs leading-relaxed" style={{ color: 'var(--vg-text-secondary)' }}>
              {t.mobile.safety.fireNormalDesc}
            </p>
            {fireAlarm.last_reset_at && (
              <div
                className="rounded-xl p-2.5 border text-[11px] flex items-center justify-between gap-2 flex-wrap"
                style={{
                  backgroundColor: 'var(--vg-surface-subtle)',
                  borderColor: 'var(--vg-border)',
                  color: 'var(--vg-text-muted)',
                }}
              >
                <span>
                  {t.mobile.safety.lastResetBy}:{' '}
                  <strong style={{ color: 'var(--vg-text)' }}>{fireAlarm.last_reset_by_name || '—'}</strong>
                </span>
                <span className="vg-num">
                  {formatShortDate(fireAlarm.last_reset_at, timezone, lang)} •{' '}
                  {formatShortTimestamp(fireAlarm.last_reset_at, timezone, lang)}
                </span>
              </div>
            )}
          </div>
        ) : (
          /* ACTIVE or ACKNOWLEDGED Emergency Controls */
          <div className="flex flex-col gap-3">
            {/* Audit Metadata Grid */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div
                className="rounded-xl p-2.5 border"
                style={{ backgroundColor: 'var(--vg-surface-subtle)', borderColor: 'var(--vg-border)' }}
              >
                <div className="text-[10px] font-semibold" style={{ color: 'var(--vg-text-muted)' }}>
                  {t.fire.zone}
                </div>
                <div className="font-extrabold mt-0.5 truncate">
                  {fireAlarm.zone || t.mobile.fireStrip.zoneFallback}
                </div>
              </div>
              <div
                className="rounded-xl p-2.5 border"
                style={{ backgroundColor: 'var(--vg-surface-subtle)', borderColor: 'var(--vg-border)' }}
              >
                <div className="text-[10px] font-semibold" style={{ color: 'var(--vg-text-muted)' }}>
                  {t.fire.smokeLevel}
                </div>
                <div className="vg-num font-extrabold mt-0.5">
                  {fireAlarm.smoke_level_ppm !== null && fireAlarm.smoke_level_ppm !== undefined
                    ? `${Math.round(fireAlarm.smoke_level_ppm)} ppm`
                    : '—'}
                </div>
              </div>
              <div
                className="rounded-xl p-2.5 border"
                style={{ backgroundColor: 'var(--vg-surface-subtle)', borderColor: 'var(--vg-border)' }}
              >
                <div className="text-[10px] font-semibold" style={{ color: 'var(--vg-text-muted)' }}>
                  {t.fire.triggeredAt}
                </div>
                <div className="vg-num font-bold mt-0.5">
                  {formatShortTimestamp(fireAlarm.triggered_at, timezone, lang)}
                </div>
              </div>
              <div
                className="rounded-xl p-2.5 border"
                style={{ backgroundColor: 'var(--vg-surface-subtle)', borderColor: 'var(--vg-border)' }}
              >
                <div className="text-[10px] font-semibold" style={{ color: 'var(--vg-text-muted)' }}>
                  {t.fire.acknowledgedBy}
                </div>
                <div className="font-bold mt-0.5 truncate" dir="auto">
                  {fireAlarm.acknowledged_by_name || '—'}
                </div>
              </div>
            </div>

            {/* Auto-Attributed Logged-In Engineer + Notes */}
            <div className="flex flex-col gap-2">
              {user && (
                <div
                  className="rounded-xl px-3 py-2 border flex items-center justify-between gap-2 text-xs"
                  style={{
                    backgroundColor: 'var(--vg-surface-subtle)',
                    borderColor: 'var(--vg-border)',
                  }}
                >
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold" style={{ color: 'var(--vg-text-muted)' }}>
                      {t.mobile.auth.respondingAsLabel}
                    </div>
                    <div className="font-extrabold truncate mt-0.5" dir="auto">
                      {user.full_name}
                    </div>
                  </div>
                  <span className="vg-num text-[11px] font-bold px-2 py-0.5 rounded-lg bg-[#005EFF]/12 text-[#005EFF] shrink-0">
                    {user.biometric_id}
                  </span>
                </div>
              )}

              <textarea
                rows={2}
                dir="auto"
                value={fireNotes}
                onChange={(e) => setFireNotes(e.target.value)}
                placeholder={
                  isActive
                    ? t.mobile.safety.ackNotesPlaceholder
                    : t.mobile.safety.resetNotesPlaceholder
                }
                className={inputClass}
                style={inputStyle}
              />
            </div>

            {/* Step 1: Acknowledge */}
            <div
              className="rounded-2xl p-3 border flex flex-col gap-2"
              style={{
                backgroundColor: isActive ? 'rgba(239, 68, 68, 0.08)' : 'var(--vg-surface-subtle)',
                borderColor: isActive ? 'rgba(239, 68, 68, 0.4)' : 'var(--vg-border)',
              }}
            >
              <div>
                <div className="text-xs font-extrabold">{t.mobile.safety.step1Title}</div>
                <p className="text-[11px] mt-0.5" style={{ color: 'var(--vg-text-muted)' }}>
                  {t.mobile.safety.step1Desc}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleAcknowledge()}
                disabled={!canAck}
                data-testid="fire-acknowledge-btn"
                className="h-11 rounded-xl text-xs font-extrabold text-white bg-[#F59E0B] hover:bg-[#D97706] disabled:opacity-40 inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                {fireBusy && isActive ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <VolumeX className="w-4 h-4" />
                )}
                <span>
                  {fireBusy && isActive
                    ? t.mobile.safety.acknowledging
                    : t.mobile.safety.acknowledgeBtn}
                </span>
              </button>
            </div>

            {/* Step 2: Safe Reset (ADMIN / SUPER_ADMIN only) */}
            {isAdminOrAbove ? (
              <div
                className="rounded-2xl p-3 border flex flex-col gap-2.5"
                style={{
                  backgroundColor:
                    isAcked && !fireAlarm.sensor_triggered
                      ? 'rgba(16, 185, 129, 0.08)'
                      : 'var(--vg-surface-subtle)',
                  borderColor:
                    isAcked && !fireAlarm.sensor_triggered
                      ? 'rgba(16, 185, 129, 0.4)'
                      : 'var(--vg-border)',
                }}
              >
                <div>
                  <div className="text-xs font-extrabold">{t.mobile.safety.step2Title}</div>
                  <p className="text-[11px] mt-0.5" style={{ color: 'var(--vg-text-muted)' }}>
                    {t.mobile.safety.step2Desc}
                  </p>
                </div>

                {isAcked && fireAlarm.sensor_triggered && (
                  <div
                    role="alert"
                    data-testid="fire-interlock-blocked-banner"
                    className="rounded-xl p-2.5 border border-[#EF4444]/50 bg-[#EF4444]/12 flex items-start gap-2 text-xs"
                  >
                    <ShieldAlert className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" />
                    <div>
                      <div className="font-extrabold text-[#EF4444]">
                        {t.mobile.safety.interlockBlockedTitle}
                      </div>
                      <p className="text-[11px] mt-0.5" style={{ color: 'var(--vg-text)' }}>
                        {t.mobile.safety.interlockBlockedDesc}
                      </p>
                    </div>
                  </div>
                )}

                {isActive && (
                  <p className="text-[11px] font-semibold text-[#F59E0B]">
                    {t.mobile.safety.interlockNeedAck}
                  </p>
                )}

                {isAcked && !fireAlarm.sensor_triggered && (
                  <label className="flex items-start gap-2 text-xs cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={confirmSafe}
                      onChange={(e) => setConfirmSafe(e.target.checked)}
                      data-testid="fire-confirm-safe-checkbox"
                      className="mt-0.5 w-4 h-4 accent-[#10B981] shrink-0"
                    />
                    <span className="font-semibold leading-snug">{t.mobile.safety.confirmSafeCheck}</span>
                  </label>
                )}

                <button
                  type="button"
                  onClick={handleSafeReset}
                  disabled={!canSafeReset}
                  data-testid="fire-safe-reset-btn"
                  className="h-11 rounded-xl text-xs font-extrabold text-white bg-[#10B981] hover:bg-[#059669] disabled:opacity-40 inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  {fireBusy && isAcked ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <RotateCcw className="w-4 h-4" />
                  )}
                  <span>
                    {fireBusy && isAcked
                      ? t.mobile.safety.resetting
                      : t.mobile.safety.safeResetBtn}
                  </span>
                </button>
              </div>
            ) : (
              <div
                className="rounded-2xl p-3 border flex items-center gap-2.5 text-xs"
                style={{
                  backgroundColor: 'var(--vg-surface-subtle)',
                  borderColor: 'var(--vg-border)',
                  color: 'var(--vg-text-muted)',
                }}
              >
                <Lock className="w-4 h-4 shrink-0" />
                <div>
                  <div className="font-extrabold" style={{ color: 'var(--vg-text)' }}>
                    {t.mobile.safety.step2Title}
                  </div>
                  <p className="text-[11px] mt-0.5">{t.mobile.auth.adminRequiredHint}</p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Compact Fire Audit Trail */}
        {fireEvents.length > 0 && (
          <div className="pt-2 border-t flex flex-col gap-1.5" style={{ borderColor: 'var(--vg-border)' }}>
            <span className="text-[10px] font-extrabold uppercase tracking-wider" style={{ color: 'var(--vg-text-muted)' }}>
              {t.mobile.safety.fireHistoryTitle}
            </span>
            <div className="flex flex-col gap-1.5 max-h-36 overflow-y-auto">
              {fireEvents.slice(0, 5).map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-xl px-2.5 py-2 border text-[11px] flex items-center justify-between gap-2"
                  style={{ backgroundColor: 'var(--vg-surface-subtle)', borderColor: 'var(--vg-border)' }}
                >
                  <div className="min-w-0">
                    <span className="vg-num font-extrabold text-[#005EFF]">{ev.action}</span>
                    {ev.engineer_name && (
                      <span className="ms-1.5 font-semibold" dir="auto">
                        • {ev.engineer_name}
                      </span>
                    )}
                  </div>
                  <span className="vg-num text-[10px] shrink-0" style={{ color: 'var(--vg-text-muted)' }}>
                    {formatShortTimestamp(ev.timestamp, timezone, lang)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* ================================================================= */}
      {/* SECTION B — PREVENTIVE MAINTENANCE                                */}
      {/* ================================================================= */}
      <section className="vg-card rounded-3xl p-4 flex flex-col gap-3.5" data-testid="maintenance-section">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: `${maintColor}1A`, color: maintColor }}
            >
              <CalendarClock className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold">{t.mobile.safety.maintenanceSectionTitle}</h2>
              <span className="text-[11px] font-extrabold" style={{ color: maintColor }}>
                {maintenance.status === 'OVERDUE'
                  ? t.maintenance.statusOverdue
                  : maintenance.status === 'DUE_SOON'
                    ? t.maintenance.statusDueSoon
                    : t.maintenance.statusOk}
              </span>
            </div>
          </div>

          <span className="vg-num text-xs font-extrabold" style={{ color: maintColor }}>
            {Math.abs(Math.round(maintenance.days_remaining))} {t.health.daysUnit}
          </span>
        </div>

        {maintBanner && (
          <div
            role="status"
            className="rounded-2xl p-3 border border-[#10B981]/40 bg-[#10B981]/12 text-xs font-bold text-[#10B981] flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{maintBanner}</span>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5 text-xs">
          <div
            className="rounded-xl p-2.5 border"
            style={{ backgroundColor: 'var(--vg-surface-subtle)', borderColor: 'var(--vg-border)' }}
          >
            <div className="text-[10px] font-semibold" style={{ color: 'var(--vg-text-muted)' }}>
              {t.maintenance.nextServiceDate}
            </div>
            <div className="font-extrabold mt-0.5">
              {formatShortDate(maintenance.next_due_at, timezone, lang)}
            </div>
          </div>
          <div
            className="rounded-xl p-2.5 border"
            style={{ backgroundColor: 'var(--vg-surface-subtle)', borderColor: 'var(--vg-border)' }}
          >
            <div className="text-[10px] font-semibold" style={{ color: 'var(--vg-text-muted)' }}>
              {t.maintenance.lastServiceDate}
            </div>
            <div className="font-extrabold mt-0.5">
              {formatShortDate(maintenance.last_maintenance_at, timezone, lang)}
            </div>
          </div>
        </div>

        {/* Operating hours bar */}
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-[11px]">
            <span style={{ color: 'var(--vg-text-muted)' }}>{t.maintenance.operatingHours}</span>
            <span className="vg-num font-bold">
              {Math.round(maintenance.operating_hours_since_maintenance)} /{' '}
              {Math.round(maintenance.interval_operating_hours)} h ({maintPct}%)
            </span>
          </div>
          <div className="w-full h-2.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--vg-border)' }}>
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{ width: `${maintPct}%`, backgroundColor: maintColor }}
            />
          </div>
        </div>

        {/* Maintenance Action Buttons (ADMIN / SUPER_ADMIN only) */}
        {isAdminOrAbove && (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setCompleteModalOpen(true)}
              data-testid="log-maintenance-btn"
              className="h-10 rounded-xl text-xs font-extrabold text-white bg-[#005EFF] hover:bg-[#004ED6] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              <span>{t.mobile.safety.logMaintenanceBtn}</span>
            </button>

            <button
              type="button"
              onClick={() => setScheduleModalOpen(true)}
              data-testid="configure-schedule-btn"
              className="h-10 rounded-xl border text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer hover:bg-[var(--vg-surface-hover)] transition-colors"
              style={{
                backgroundColor: 'var(--vg-surface-subtle)',
                borderColor: 'var(--vg-border-strong)',
              }}
            >
              <CalendarCog className="w-3.5 h-3.5 text-[#00B8E6]" />
              <span>{t.mobile.safety.configureScheduleBtn}</span>
            </button>
          </div>
        )}

        {/* Maintenance History List */}
        <div className="pt-2 border-t flex flex-col gap-2" style={{ borderColor: 'var(--vg-border)' }}>
          <h3 className="text-[11px] font-extrabold uppercase tracking-wider" style={{ color: 'var(--vg-text-muted)' }}>
            {t.mobile.safety.maintenanceHistoryTitle}
          </h3>

          {loadingHistory && maintLogs.length === 0 ? (
            <div className="py-3 flex items-center justify-center gap-2 text-xs">
              <Loader2 className="w-4 h-4 animate-spin text-[#005EFF]" />
              <span>{t.mobile.common.loading}</span>
            </div>
          ) : maintLogs.length === 0 ? (
            <p className="text-xs py-2 text-center" style={{ color: 'var(--vg-text-muted)' }}>
              {t.mobile.safety.noMaintenanceLogs}
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              {maintLogs.map((log) => {
                const tagLabel =
                  log.maintenance_type === 'COMPONENT_REPLACEMENT'
                    ? t.mobile.safety.componentReplacementTag
                    : log.maintenance_type === 'CORRECTIVE'
                      ? t.mobile.safety.correctiveTag
                      : t.mobile.safety.routineTag;
                const tagColor =
                  log.maintenance_type === 'COMPONENT_REPLACEMENT'
                    ? '#00B8E6'
                    : log.maintenance_type === 'CORRECTIVE'
                      ? '#F59E0B'
                      : '#10B981';

                return (
                  <div
                    key={log.id}
                    className="rounded-2xl p-3 border flex flex-col gap-1.5"
                    style={{
                      backgroundColor: 'var(--vg-surface-subtle)',
                      borderColor: 'var(--vg-border)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span
                        className="text-[10px] font-extrabold px-2 py-0.5 rounded-full"
                        style={{ backgroundColor: `${tagColor}1A`, color: tagColor }}
                      >
                        {tagLabel}
                        {log.component_code ? ` • ${log.component_code}` : ''}
                      </span>
                      <span className="vg-num text-[10px] font-semibold" style={{ color: 'var(--vg-text-muted)' }}>
                        {formatShortDate(log.performed_at, timezone, lang)}
                      </span>
                    </div>
                    <div className="text-xs font-extrabold" dir="auto">
                      {log.engineer_name}
                    </div>
                    <p className="text-[11px] leading-relaxed" style={{ color: 'var(--vg-text-secondary)' }}>
                      {log.notes}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* ================================================================= */}
      {/* SECTION C — MOBILE PREFERENCES & WORKSPACE VIEWS                  */}
      {/* ================================================================= */}
      <section className="vg-card rounded-3xl p-4 flex flex-col gap-3" data-testid="mobile-preferences-section">
        <h2 className="text-xs font-extrabold uppercase tracking-wider" style={{ color: 'var(--vg-text-muted)' }}>
          {t.mobile.safety.preferencesTitle}
        </h2>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            className="h-11 rounded-2xl border px-3 flex items-center justify-between text-xs font-bold cursor-pointer"
            style={{ backgroundColor: 'var(--vg-surface-subtle)', borderColor: 'var(--vg-border)' }}
          >
            <span>{t.mobile.safety.themeLabel}</span>
            <span className="inline-flex items-center gap-1 font-extrabold">
              {isDark ? <Sun className="w-3.5 h-3.5 text-[#F59E0B]" /> : <Moon className="w-3.5 h-3.5 text-[#005EFF]" />}
              <span>{isDark ? t.topbar.dayMode : t.topbar.nightMode}</span>
            </span>
          </button>

          <button
            type="button"
            onClick={toggleLang}
            className="h-11 rounded-2xl border px-3 flex items-center justify-between text-xs font-bold cursor-pointer"
            style={{ backgroundColor: 'var(--vg-surface-subtle)', borderColor: 'var(--vg-border)' }}
          >
            <span>{t.mobile.safety.languageLabel}</span>
            <span className="inline-flex items-center gap-1 font-extrabold">
              <Globe className="w-3.5 h-3.5 text-[#00B8E6]" />
              <span>{lang === 'en' ? 'عربي' : 'EN'}</span>
            </span>
          </button>
        </div>

        {/* Signed-in Account Session Card */}
        {user && (() => {
          const rStyle = getRoleBadgeStyle(user.role);
          const rLabel = t.mobile.roles[user.role as keyof typeof t.mobile.roles] ?? user.role;
          return (
            <div
              className="rounded-2xl p-3 border flex flex-col gap-2.5"
              style={{ backgroundColor: 'var(--vg-surface-subtle)', borderColor: 'var(--vg-border)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <EngineerAvatar
                    name={user.full_name}
                    photoUrl={user.photo_url}
                    size="sm"
                    ringColor={rStyle.color}
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold truncate" dir="auto">
                      {user.full_name}
                    </div>
                    <div className="text-[11px] truncate" style={{ color: 'var(--vg-text-muted)' }}>
                      {user.biometric_id} • {user.team}
                    </div>
                  </div>
                </div>
                <span
                  className="shrink-0 text-[10px] font-extrabold px-2 py-0.5 rounded-full border"
                  style={{
                    backgroundColor: rStyle.bg,
                    borderColor: rStyle.border,
                    color: rStyle.color,
                  }}
                >
                  {rLabel}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={onOpenProfile}
                  className="h-9 rounded-xl border text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer hover:bg-[var(--vg-surface-hover)] transition-colors"
                  style={{
                    backgroundColor: 'var(--vg-surface)',
                    borderColor: 'var(--vg-border-strong)',
                    color: 'var(--vg-text)',
                  }}
                >
                  <UserCog className="w-3.5 h-3.5 text-[#005EFF]" />
                  <span>{t.mobile.auth.openProfileBtn}</span>
                </button>

                <button
                  type="button"
                  onClick={logout}
                  className="h-9 rounded-xl border text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer text-[#EF4444] hover:bg-[#EF4444]/10 transition-colors"
                  style={{
                    backgroundColor: 'rgba(239, 68, 68, 0.08)',
                    borderColor: 'rgba(239, 68, 68, 0.35)',
                  }}
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{t.mobile.auth.logoutBtn}</span>
                </button>
              </div>
            </div>
          );
        })()}

        {/* Workspace Switcher Links (hidden when ?strict=1) */}
        {!isStrict && (
          <div className="grid grid-cols-2 gap-2 pt-1">
            <Link
              to="/kiosk"
              className="h-10 rounded-xl border text-xs font-extrabold inline-flex items-center justify-center gap-1.5 hover:bg-[var(--vg-surface-hover)] transition-colors"
              style={{
                backgroundColor: 'var(--vg-surface-subtle)',
                borderColor: 'var(--vg-border)',
                color: 'var(--vg-text)',
              }}
            >
              <Monitor className="w-3.5 h-3.5 text-[#005EFF]" />
              <span>{t.mobile.header.openKiosk}</span>
            </Link>

            <Link
              to="/simulator"
              className="h-10 rounded-xl border text-xs font-extrabold inline-flex items-center justify-center gap-1.5 hover:bg-[var(--vg-surface-hover)] transition-colors"
              style={{
                backgroundColor: 'var(--vg-surface-subtle)',
                borderColor: 'var(--vg-border)',
                color: 'var(--vg-text)',
              }}
            >
              <Cpu className="w-3.5 h-3.5 text-[#00B8E6]" />
              <span>{t.mobile.header.openSimulator}</span>
            </Link>
          </div>
        )}
      </section>

      {/* Admin Maintenance Modals */}
      {isAdminOrAbove && (
        <>
          <CompleteMaintenanceModal
            open={completeModalOpen}
            engineers={engineers}
            onClose={() => setCompleteModalOpen(false)}
            onCompleted={() => {
              onStateMutated();
              void loadHistories();
              showMaintBanner(t.mobile.safety.maintenanceLoggedSuccess);
            }}
          />

          <ScheduleConfigModal
            open={scheduleModalOpen}
            schedule={maintenance}
            onClose={() => setScheduleModalOpen(false)}
            onSaved={() => {
              onStateMutated();
              showMaintBanner(t.mobile.safety.scheduleUpdatedSuccess);
            }}
          />
        </>
      )}
    </div>
  );
}
