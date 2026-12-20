import {
  Clock,
  Cpu,
  Globe,
  MonitorPause,
  Moon,
  RotateCcw,
  Sun,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useTheme } from '../../context/ThemeContext';
import type { WsConnectionState } from '../../hooks/useLivePanel';
import type { SystemStatus } from '../../schemas/panel';
import { formatFacilityClock } from '../../utils/format';
import { VARGuardLogo } from '../VARGuardLogo';

interface KioskTopBarProps {
  panelId: string;
  timezone: string;
  nowMs: number;
  wsState: WsConnectionState;
  isHardwareStale: boolean;
  effectiveSystemStatus: SystemStatus;
  timeLapseMultiplier: number;
  sirenMuted: boolean;
  onToggleMute: () => void;
  onUnlockAudio: () => void;
  onReplayIntro: () => void;
  onEnterCover: () => void;
}

const STATUS_DOT: Record<SystemStatus, string> = {
  NOMINAL: '#10B981',
  MAINTENANCE_ATTENTION: '#F59E0B',
  SECURITY_WARNING: '#F59E0B',
  HARDWARE_OFFLINE: '#F59E0B',
  CRITICAL_HEALTH: '#EF4444',
  FIRE_EMERGENCY: '#EF4444',
};

export function KioskTopBar({
  panelId,
  timezone,
  nowMs,
  wsState,
  isHardwareStale,
  effectiveSystemStatus,
  timeLapseMultiplier,
  sirenMuted,
  onToggleMute,
  onUnlockAudio,
  onReplayIntro,
  onEnterCover,
}: KioskTopBarProps) {
  const { t, lang, toggleLang } = useLanguage();
  const { isDark, toggleTheme } = useTheme();

  const statusColor = STATUS_DOT[effectiveSystemStatus];
  const wsConnected = wsState === 'connected';
  const clockStr = formatFacilityClock(nowMs, timezone, lang);

  return (
    <header
      className="vg-card rounded-2xl px-3.5 py-2 flex items-center justify-between gap-2.5 flex-wrap shrink-0"
      data-testid="kiosk-topbar"
    >
      {/* Brand + Panel Identity + Overall Status */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onReplayIntro}
          title={t.topbar.replayIntro}
          className="cursor-pointer rounded-xl px-1 py-0.5 transition-opacity hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005EFF]"
        >
          <VARGuardLogo variant="horizontal" />
        </button>

        <div className="hidden sm:block h-6 w-px" style={{ backgroundColor: 'var(--vg-border)' }} />

        <div className="flex items-center gap-2 flex-wrap">
          <span
            className="vg-num text-xs font-bold px-2.5 py-1 rounded-lg border"
            style={{
              backgroundColor: 'var(--vg-surface-subtle)',
              borderColor: 'var(--vg-border)',
              color: 'var(--vg-text)',
            }}
          >
            {panelId}
          </span>

          <span
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-lg border"
            style={{
              backgroundColor: `${statusColor}18`,
              borderColor: `${statusColor}45`,
              color: statusColor,
            }}
          >
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: statusColor }} />
            <span className="hidden md:inline">{t.systemStatus[effectiveSystemStatus]}</span>
          </span>

          {timeLapseMultiplier > 1 && (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold vg-num px-2 py-1 rounded-lg bg-[#005EFF]/12 text-[#005EFF] border border-[#005EFF]/30">
              <Zap className="w-3 h-3" />
              {t.topbar.timeLapse} ×{timeLapseMultiplier.toLocaleString('en-US')}
            </span>
          )}
        </div>
      </div>

      {/* Right Controls: Live Clock, Telemetry Badges, Theme, Lang, Audio, Replay, Cover */}
      <div className="flex items-center gap-1.5 flex-wrap">
        {/* Live Facility Clock */}
        <div
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-bold"
          style={{
            backgroundColor: 'var(--vg-surface-subtle)',
            borderColor: 'var(--vg-border)',
            color: 'var(--vg-text)',
          }}
          title={timezone}
        >
          <Clock className="w-3.5 h-3.5 text-[#00B8E6]" />
          <span className="vg-num">{clockStr}</span>
        </div>

        {/* WebSocket Badge */}
        <div
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-bold"
          style={{
            backgroundColor: wsConnected ? 'rgba(16, 185, 129, 0.11)' : 'rgba(245, 158, 11, 0.13)',
            borderColor: wsConnected ? 'rgba(16, 185, 129, 0.34)' : 'rgba(245, 158, 11, 0.4)',
            color: wsConnected ? '#10B981' : '#F59E0B',
          }}
        >
          {wsConnected ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
          <span className="hidden xl:inline">
            {wsConnected ? t.topbar.live : t.topbar.reconnecting}
          </span>
        </div>

        {/* Hardware Heartbeat Badge */}
        <div
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-bold"
          style={{
            backgroundColor: !isHardwareStale ? 'rgba(0, 184, 230, 0.11)' : 'rgba(239, 68, 68, 0.13)',
            borderColor: !isHardwareStale ? 'rgba(0, 184, 230, 0.34)' : 'rgba(239, 68, 68, 0.4)',
            color: !isHardwareStale ? '#00B8E6' : '#EF4444',
          }}
        >
          <Cpu className="w-3.5 h-3.5" />
          <span className="hidden xl:inline">
            {!isHardwareStale ? t.topbar.hwOnline : t.topbar.hwOffline}
          </span>
        </div>

        <div className="h-5 w-px mx-0.5 hidden sm:block" style={{ backgroundColor: 'var(--vg-border)' }} />

        {/* Day / Night Theme Toggle */}
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={isDark ? t.topbar.switchToDay : t.topbar.switchToNight}
          title={isDark ? t.topbar.switchToDay : t.topbar.switchToNight}
          data-testid="theme-toggle"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer hover:border-[#005EFF]/50"
          style={{
            backgroundColor: 'var(--vg-surface-subtle)',
            borderColor: 'var(--vg-border)',
            color: 'var(--vg-text)',
          }}
        >
          {isDark ? (
            <Sun className="w-3.5 h-3.5 text-[#F59E0B]" />
          ) : (
            <Moon className="w-3.5 h-3.5 text-[#005EFF]" />
          )}
          <span className="hidden lg:inline">{isDark ? t.topbar.dayMode : t.topbar.nightMode}</span>
        </button>

        {/* Bilingual AR / EN Toggle */}
        <button
          type="button"
          onClick={toggleLang}
          aria-label="Toggle Language"
          data-testid="lang-toggle"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer hover:border-[#005EFF]/50"
          style={{
            backgroundColor: 'var(--vg-surface-subtle)',
            borderColor: 'var(--vg-border)',
            color: 'var(--vg-text)',
          }}
        >
          <Globe className="w-3.5 h-3.5 text-[#00B8E6]" />
          <span>{lang === 'en' ? 'عربي' : 'EN'}</span>
        </button>

        {/* Audio Siren Arm / Mute Toggle */}
        <button
          type="button"
          onClick={() => {
            if (sirenMuted) {
              onUnlockAudio();
            }
            onToggleMute();
          }}
          title={sirenMuted ? t.topbar.audioMuted : t.topbar.audioArmed}
          aria-label={sirenMuted ? t.topbar.audioMuted : t.topbar.audioArmed}
          className="inline-flex items-center justify-center w-8 h-8 rounded-xl border transition-colors cursor-pointer hover:border-[#005EFF]/50"
          style={{
            backgroundColor: sirenMuted ? 'rgba(245, 158, 11, 0.12)' : 'var(--vg-surface-subtle)',
            borderColor: sirenMuted ? 'rgba(245, 158, 11, 0.4)' : 'var(--vg-border)',
            color: sirenMuted ? '#F59E0B' : 'var(--vg-text-secondary)',
          }}
        >
          {sirenMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
        </button>

        {/* Replay Intro Button */}
        <button
          type="button"
          onClick={onReplayIntro}
          title={t.topbar.replayIntro}
          aria-label={t.topbar.replayIntro}
          data-testid="replay-intro-btn"
          className="inline-flex items-center justify-center w-8 h-8 rounded-xl border transition-colors cursor-pointer hover:border-[#005EFF]/50"
          style={{
            backgroundColor: 'var(--vg-surface-subtle)',
            borderColor: 'var(--vg-border)',
            color: 'var(--vg-text-secondary)',
          }}
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>

        {/* Cover Screensaver Button */}
        <button
          type="button"
          onClick={onEnterCover}
          title={t.topbar.coverMode}
          data-testid="cover-mode-btn"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer hover:border-[#005EFF]/50"
          style={{
            backgroundColor: 'var(--vg-surface-subtle)',
            borderColor: 'var(--vg-border)',
            color: 'var(--vg-text)',
          }}
        >
          <MonitorPause className="w-3.5 h-3.5 text-[#005EFF]" />
          <span className="hidden lg:inline">{t.topbar.coverMode}</span>
        </button>
      </div>
    </header>
  );
}
