import { useEffect } from 'react';
import {
  AlertOctagon,
  CheckCircle2,
  Clock,
  Flame,
  Lock,
  MapPin,
  ShieldAlert,
  UserCheck,
  Volume2,
  VolumeX,
  Wind,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import type { FireAlarmState } from '../../schemas/panel';
import { formatShortTimestamp } from '../../utils/format';

interface FireAlarmOverlayProps {
  fireAlarm: FireAlarmState;
  panelId: string;
  timezone: string;
  sirenMuted: boolean;
  autoplayBlocked: boolean;
  onToggleMute: () => void;
  onUnlockAudio: () => void;
}

/**
 * Non-dismissible full-screen emergency crisis takeover.
 * Persists across F5 reload and overrides Onboarding, Cover Mode, and Live Dashboard
 * whenever `fireAlarm.state` is ACTIVE or ACKNOWLEDGED.
 */
export function FireAlarmOverlay({
  fireAlarm,
  panelId,
  timezone,
  sirenMuted,
  autoplayBlocked,
  onToggleMute,
  onUnlockAudio,
}: FireAlarmOverlayProps) {
  const { t, lang } = useLanguage();
  const isActive = fireAlarm.state === 'ACTIVE';

  // Explicitly block Escape key dismissal attempts while emergency overlay is active
  useEffect(() => {
    const trapEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', trapEscape, true);
    return () => window.removeEventListener('keydown', trapEscape, true);
  }, []);

  const primaryBg = isActive
    ? 'linear-gradient(160deg, #2A0509 0%, #450A0A 45%, #1E0508 100%)'
    : 'linear-gradient(160deg, #1E1105 0%, #2D1607 45%, #160B04 100%)';

  const accentColor = isActive ? '#EF4444' : '#F59E0B';

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="fire-emergency-heading"
      data-testid="fire-alarm-overlay"
      data-fire-state={fireAlarm.state}
      className={`fixed inset-0 z-[100] flex flex-col justify-between p-5 sm:p-8 text-white overflow-y-auto ${
        isActive ? 'vg-fire-strobe' : ''
      }`}
      style={{ background: primaryBg }}
    >
      {/* Top Emergency Bar */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div
          className={`inline-flex items-center gap-2.5 rounded-full px-4 py-2 border font-extrabold text-xs sm:text-sm tracking-wider uppercase ${
            isActive ? 'animate-pulse' : ''
          }`}
          style={{
            backgroundColor: isActive ? 'rgba(239, 68, 68, 0.25)' : 'rgba(245, 158, 11, 0.22)',
            borderColor: `${accentColor}99`,
            color: '#FFFFFF',
          }}
        >
          <Flame className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
          <span>{t.fire.criticalBanner}</span>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="vg-num text-sm font-extrabold px-3.5 py-1.5 rounded-xl bg-white/10 border border-white/20">
            {panelId}
          </span>

          {isActive && (
            <button
              type="button"
              onClick={() => {
                if (sirenMuted) {
                  onUnlockAudio();
                }
                onToggleMute();
              }}
              data-testid="fire-siren-toggle"
              className="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold border transition-colors cursor-pointer bg-white/10 hover:bg-white/20 border-white/25"
            >
              {sirenMuted ? (
                <>
                  <VolumeX className="w-4 h-4 text-[#FBBF24]" />
                  <span>{t.fire.unmuteSiren}</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-4 h-4 text-[#FCA5A5]" />
                  <span>{t.fire.muteSiren}</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Autoplay Blocked Clear Unlock Banner */}
      {isActive && autoplayBlocked && !sirenMuted && (
        <div className="my-3 max-w-2xl mx-auto w-full rounded-2xl p-3.5 bg-[#F59E0B]/20 border border-[#F59E0B] flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5 text-sm font-semibold text-[#FEF3C7]">
            <VolumeX className="w-5 h-5 text-[#FBBF24] shrink-0" />
            <span>{t.fire.autoplayBlocked}</span>
          </div>
          <button
            type="button"
            onClick={onUnlockAudio}
            className="rounded-xl px-4 py-2 text-xs font-extrabold uppercase tracking-wider bg-[#F59E0B] text-[#08183A] hover:bg-[#FBBF24] transition-colors cursor-pointer"
          >
            {t.fire.enableSirenNow}
          </button>
        </div>
      )}

      {/* Main Emergency Body */}
      <div className="my-auto py-4 max-w-5xl w-full mx-auto flex flex-col items-center text-center gap-5">
        <div
          className={`w-20 h-20 sm:w-24 sm:h-24 rounded-3xl flex items-center justify-center border-2 ${
            isActive ? 'animate-pulse' : ''
          }`}
          style={{
            backgroundColor: isActive ? 'rgba(239, 68, 68, 0.25)' : 'rgba(245, 158, 11, 0.2)',
            borderColor: accentColor,
            boxShadow: `0 0 50px ${accentColor}55`,
          }}
        >
          {isActive ? (
            <AlertOctagon className="w-11 h-11 sm:w-13 sm:h-13 text-[#FCA5A5]" />
          ) : (
            <ShieldAlert className="w-11 h-11 sm:w-13 sm:h-13 text-[#FDE68A]" />
          )}
        </div>

        <div>
          <h1
            id="fire-emergency-heading"
            className="text-3xl sm:text-5xl font-black tracking-tight text-white"
          >
            {isActive ? t.fire.emergencyHeading : t.fire.acknowledgedHeading}
          </h1>
          <p className="mt-3 text-sm sm:text-base text-white/85 max-w-3xl mx-auto leading-relaxed">
            {isActive ? t.fire.evacuateInstruction : t.fire.acknowledgedInstruction}
          </p>
        </div>

        {/* Critical Telemetry & Incident Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 w-full mt-2 text-start">
          <div className="rounded-2xl p-4 bg-black/35 border border-white/15 flex flex-col gap-1">
            <div className="text-[11px] uppercase tracking-wider text-white/60 inline-flex items-center gap-1.5 font-semibold">
              <MapPin className="w-3.5 h-3.5 text-[#FCA5A5]" />
              {t.fire.zone}
            </div>
            <div dir="auto" className="text-base sm:text-lg font-bold text-white">
              {fireAlarm.zone || 'Main Capacitor Compartment'}
            </div>
          </div>

          <div className="rounded-2xl p-4 bg-black/35 border border-white/15 flex flex-col gap-1">
            <div className="text-[11px] uppercase tracking-wider text-white/60 inline-flex items-center gap-1.5 font-semibold">
              <Wind className="w-3.5 h-3.5 text-[#FCA5A5]" />
              {t.fire.smokeLevel}
            </div>
            <div className="vg-num text-xl sm:text-2xl font-extrabold text-white">
              {fireAlarm.smoke_level_ppm != null ? `${fireAlarm.smoke_level_ppm.toFixed(0)} ppm` : 'HIGH'}
            </div>
          </div>

          <div className="rounded-2xl p-4 bg-black/35 border border-white/15 flex flex-col gap-1">
            <div className="text-[11px] uppercase tracking-wider text-white/60 inline-flex items-center gap-1.5 font-semibold">
              <Clock className="w-3.5 h-3.5 text-[#FCA5A5]" />
              {t.fire.triggeredAt}
            </div>
            <div className="vg-num text-lg sm:text-xl font-bold text-white">
              {formatShortTimestamp(fireAlarm.triggered_at, timezone, lang)}
            </div>
          </div>
        </div>

        {/* Physical Sensor Pin & Acknowledgment Block */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 w-full text-start">
          {/* Physical GPIO Sensor Pin Status */}
          <div
            className="rounded-2xl p-4 border flex items-center justify-between gap-3"
            style={{
              backgroundColor: fireAlarm.sensor_triggered
                ? 'rgba(239, 68, 68, 0.22)'
                : 'rgba(16, 185, 129, 0.18)',
              borderColor: fireAlarm.sensor_triggered
                ? 'rgba(239, 68, 68, 0.7)'
                : 'rgba(16, 185, 129, 0.65)',
            }}
          >
            <div>
              <div className="text-[11px] uppercase tracking-wider text-white/70 font-semibold">
                {t.fire.sensorStatus}
              </div>
              <div className="text-sm sm:text-base font-extrabold mt-1">
                {fireAlarm.sensor_triggered ? t.fire.sensorHigh : t.fire.sensorSafe}
              </div>
            </div>
            {fireAlarm.sensor_triggered ? (
              <Flame className="w-7 h-7 text-[#FCA5A5] shrink-0 animate-pulse" />
            ) : (
              <CheckCircle2 className="w-7 h-7 text-[#34D399] shrink-0" />
            )}
          </div>

          {/* Acknowledging Engineer / Next Step */}
          <div className="rounded-2xl p-4 bg-black/35 border border-white/15 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] uppercase tracking-wider text-white/60 font-semibold">
                {isActive ? t.fire.sirenActive : t.fire.acknowledgedBy}
              </div>
              {!isActive ? (
                <div className="mt-1">
                  <div dir="auto" className="text-base font-bold text-[#FDE68A] truncate">
                    {fireAlarm.acknowledged_by_name || t.fire.acknowledgedHeading}
                  </div>
                  {fireAlarm.acknowledged_at && (
                    <div className="vg-num text-xs text-white/70">
                      {formatShortTimestamp(fireAlarm.acknowledged_at, timezone, lang)}
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-sm font-bold text-white/90 mt-1">
                  {t.fire.awaitingMobileAck}
                </div>
              )}
            </div>
            <UserCheck className="w-7 h-7 text-white/70 shrink-0" />
          </div>
        </div>
      </div>

      {/* Bottom Read-Only Safety Interlock Notice */}
      <div className="flex items-center justify-between gap-3 flex-wrap pt-3 border-t border-white/15 text-xs text-white/75">
        <div className="inline-flex items-center gap-2 font-semibold">
          <Lock className="w-4 h-4 text-[#FCA5A5]" />
          <span>{t.fire.readOnlyKioskNote}</span>
        </div>
        <div className="font-semibold">
          {isActive ? t.fire.awaitingMobileAck : t.fire.awaitingMobileReset}
        </div>
      </div>
    </div>
  );
}
