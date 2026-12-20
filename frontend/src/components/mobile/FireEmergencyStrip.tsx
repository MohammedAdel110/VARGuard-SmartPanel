import { AlertOctagon, Flame, ShieldAlert, Volume2, VolumeX } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import type { FireAlarmState } from '../../schemas/panel';

interface FireEmergencyStripProps {
  fireAlarm: FireAlarmState;
  onOpenFireControl: () => void;
  sirenAutoplayBlocked?: boolean;
  sirenMuted?: boolean;
  onToggleSirenMute?: () => void;
  onUnlockSiren?: () => void;
}

export function FireEmergencyStrip({
  fireAlarm,
  onOpenFireControl,
  sirenAutoplayBlocked = false,
  sirenMuted = false,
  onToggleSirenMute,
  onUnlockSiren,
}: FireEmergencyStripProps) {
  const { t } = useLanguage();

  if (fireAlarm.state !== 'ACTIVE' && fireAlarm.state !== 'ACKNOWLEDGED') {
    return null;
  }

  const isActive = fireAlarm.state === 'ACTIVE';
  const accentBg = isActive ? '#DC2626' : '#D97706';
  const borderCol = isActive ? '#FCA5A5' : '#FCD34D';
  const showEnableAudioCta = isActive && sirenAutoplayBlocked && !sirenMuted && Boolean(onUnlockSiren);

  return (
    <div
      role="alert"
      aria-live="assertive"
      data-testid="mobile-fire-emergency-strip"
      className={`sticky top-14 z-25 w-full border-b text-white ${isActive ? 'animate-pulse' : ''}`}
      style={{
        backgroundColor: accentBg,
        borderColor: borderCol,
      }}
    >
      <div className="max-w-lg mx-auto px-3 py-2.5 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              {isActive ? <Flame className="w-4 h-4" /> : <AlertOctagon className="w-4 h-4" />}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs font-extrabold tracking-wide uppercase">
                  {isActive ? t.mobile.fireStrip.activeTitle : t.mobile.fireStrip.acknowledgedTitle}
                </span>
                <span className="vg-num text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-black/25 border border-white/25">
                  {fireAlarm.sensor_triggered
                    ? t.mobile.fireStrip.sensorHighShort
                    : t.mobile.fireStrip.sensorSafeShort}
                </span>
              </div>
              <p className="text-[11px] text-white/90 truncate mt-0.5">
                {fireAlarm.zone || t.mobile.fireStrip.zoneFallback}
                {fireAlarm.smoke_level_ppm !== null && fireAlarm.smoke_level_ppm !== undefined
                  ? ` • ${Math.round(fireAlarm.smoke_level_ppm)} ppm`
                  : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {isActive && onToggleSirenMute && !showEnableAudioCta && (
              <button
                type="button"
                onClick={() => {
                  if (sirenMuted) {
                    onUnlockSiren?.();
                  }
                  onToggleSirenMute();
                }}
                aria-label={sirenMuted ? t.fire.unmuteSiren : t.fire.muteSiren}
                title={sirenMuted ? t.fire.unmuteSiren : t.fire.muteSiren}
                data-testid="fire-strip-siren-toggle"
                className="h-9 w-9 rounded-xl bg-black/25 hover:bg-black/40 border border-white/25 inline-flex items-center justify-center cursor-pointer transition-colors"
              >
                {sirenMuted ? (
                  <VolumeX className="w-4 h-4 text-[#FDE68A]" />
                ) : (
                  <Volume2 className="w-4 h-4 text-white" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (sirenAutoplayBlocked && !sirenMuted) {
                  onUnlockSiren?.();
                }
                onOpenFireControl();
              }}
              data-testid="fire-strip-cta"
              className="shrink-0 inline-flex items-center gap-1 rounded-xl px-3 py-2 text-[11px] font-extrabold bg-white text-[#991B1B] hover:bg-white/90 shadow-sm cursor-pointer transition-colors"
            >
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
              <span>{t.mobile.fireStrip.openFireControl}</span>
            </button>
          </div>
        </div>

        {showEnableAudioCta && (
          <button
            type="button"
            onClick={() => onUnlockSiren?.()}
            data-testid="fire-strip-enable-siren-btn"
            className="w-full rounded-xl px-3 py-2 text-xs font-black uppercase tracking-wide bg-[#F59E0B] hover:bg-[#FBBF24] text-[#08183A] shadow-sm inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <Volume2 className="w-3.5 h-3.5 shrink-0" />
            <span>{t.mobile.safety.tapToEnableSiren}</span>
          </button>
        )}
      </div>
    </div>
  );
}
