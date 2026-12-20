import {
  ExternalLink,
  Globe,
  KeyRound,
  Lock,
  Monitor,
  Moon,
  ShieldCheck,
  Smartphone,
  Sun,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import type { WsConnectionState } from '../../hooks/useLivePanel';
import { VARGuardLogo } from '../VARGuardLogo';

interface SimulatorTopBarProps {
  panelId: string;
  wsState: WsConnectionState;
  isHardwareStale: boolean;
  onOpenKeysModal: () => void;
}

export function SimulatorTopBar({
  panelId,
  wsState,
  isHardwareStale,
  onOpenKeysModal,
}: SimulatorTopBarProps) {
  const { t, lang, toggleLang } = useLanguage();
  const { isDark, toggleTheme } = useTheme();
  const { isAdminOrAbove, isHardwareUnlocked } = useAuth();

  const bothKeysSet = isAdminOrAbove && isHardwareUnlocked;
  const anyKeySet = isAdminOrAbove || isHardwareUnlocked;

  const wsBadge =
    wsState === 'connected'
      ? {
          label: t.topbar.live,
          color: '#10B981',
          bg: 'rgba(16, 185, 129, 0.12)',
          border: 'rgba(16, 185, 129, 0.35)',
          Icon: Wifi,
        }
      : wsState === 'reconnecting'
        ? {
            label: t.topbar.reconnecting,
            color: '#F59E0B',
            bg: 'rgba(245, 158, 11, 0.12)',
            border: 'rgba(245, 158, 11, 0.35)',
            Icon: Wifi,
          }
        : {
            label: t.topbar.disconnected,
            color: '#EF4444',
            bg: 'rgba(239, 68, 68, 0.12)',
            border: 'rgba(239, 68, 68, 0.35)',
            Icon: WifiOff,
          };

  const WsIcon = wsBadge.Icon;

  return (
    <header
      className="sticky top-0 z-30 w-full border-b backdrop-blur-md"
      style={{
        backgroundColor: 'color-mix(in srgb, var(--vg-surface) 92%, transparent)',
        borderColor: 'var(--vg-border)',
      }}
    >
      <div className="max-w-[1440px] mx-auto px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        {/* Brand + Panel ID + Live Badges */}
        <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
          <VARGuardLogo variant="horizontal" />

          <span
            className="hidden sm:inline-block h-5 w-px"
            style={{ backgroundColor: 'var(--vg-border-strong)' }}
            aria-hidden="true"
          />

          <span
            className="vg-num text-[11px] font-bold px-2.5 py-1 rounded-lg border"
            style={{
              backgroundColor: 'var(--vg-surface-subtle)',
              borderColor: 'var(--vg-border)',
              color: 'var(--vg-text)',
            }}
            data-testid="sim-panel-id"
          >
            {panelId}
          </span>

          {/* WS status pill */}
          <span
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border"
            style={{
              backgroundColor: wsBadge.bg,
              borderColor: wsBadge.border,
              color: wsBadge.color,
            }}
            data-testid="sim-ws-badge"
          >
            <WsIcon className="w-3 h-3 shrink-0" />
            <span>{wsBadge.label}</span>
          </span>

          {/* Hardware status pill */}
          <span
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border"
            style={{
              backgroundColor: isHardwareStale
                ? 'rgba(239, 68, 68, 0.12)'
                : 'rgba(0, 184, 230, 0.12)',
              borderColor: isHardwareStale
                ? 'rgba(239, 68, 68, 0.35)'
                : 'rgba(0, 184, 230, 0.35)',
              color: isHardwareStale ? '#EF4444' : '#00B8E6',
            }}
            data-testid="sim-hw-badge"
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isHardwareStale ? 'bg-[#EF4444]' : 'bg-[#00DCFF] animate-pulse'
              }`}
            />
            <span>{isHardwareStale ? t.topbar.hwOffline : t.topbar.hwOnline}</span>
          </span>
        </div>

        {/* Right Controls: Multi-screen Defense Helpers + Keys + Theme + Lang */}
        <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
          <a
            href="/kiosk"
            target="_blank"
            rel="noopener noreferrer"
            data-testid="sim-open-kiosk"
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold text-white bg-[#005EFF] hover:bg-[#004ED6] transition-colors"
          >
            <Monitor className="w-3.5 h-3.5 shrink-0" />
            <span>{t.simulator.topbar.openKiosk}</span>
            <ExternalLink className="w-3 h-3 opacity-80 shrink-0" />
          </a>

          <a
            href="/mobile"
            target="_blank"
            rel="noopener noreferrer"
            data-testid="sim-open-mobile"
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors hover:bg-[var(--vg-surface-hover)]"
            style={{
              backgroundColor: 'var(--vg-surface-subtle)',
              borderColor: 'rgba(0, 184, 230, 0.45)',
              color: 'var(--vg-text)',
            }}
          >
            <Smartphone className="w-3.5 h-3.5 text-[#00B8E6] shrink-0" />
            <span>{t.simulator.topbar.openMobile}</span>
            <ExternalLink className="w-3 h-3 opacity-70 shrink-0" />
          </a>

          <button
            type="button"
            onClick={onOpenKeysModal}
            data-testid="sim-keys-btn"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer hover:bg-[var(--vg-surface-hover)]"
            style={{
              backgroundColor: bothKeysSet
                ? 'rgba(16, 185, 129, 0.12)'
                : anyKeySet
                  ? 'rgba(245, 158, 11, 0.12)'
                  : 'var(--vg-surface-subtle)',
              borderColor: bothKeysSet
                ? 'rgba(16, 185, 129, 0.4)'
                : anyKeySet
                  ? 'rgba(245, 158, 11, 0.4)'
                  : 'var(--vg-border)',
              color: bothKeysSet ? '#10B981' : anyKeySet ? '#F59E0B' : 'var(--vg-text)',
            }}
          >
            {bothKeysSet ? (
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            ) : anyKeySet ? (
              <KeyRound className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Lock className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="hidden md:inline">
              {bothKeysSet
                ? t.simulator.topbar.keysUnlocked
                : anyKeySet
                  ? t.simulator.topbar.keysPartial
                  : t.simulator.topbar.keysBtn}
            </span>
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? t.topbar.switchToDay : t.topbar.switchToNight}
            data-testid="sim-theme-toggle"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer hover:bg-[var(--vg-surface-hover)] transition-colors"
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
            <span className="hidden sm:inline">
              {isDark ? t.topbar.dayMode : t.topbar.nightMode}
            </span>
          </button>

          <button
            type="button"
            onClick={toggleLang}
            data-testid="sim-lang-toggle"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-bold cursor-pointer hover:bg-[var(--vg-surface-hover)] transition-colors"
            style={{
              backgroundColor: 'var(--vg-surface-subtle)',
              borderColor: 'var(--vg-border)',
              color: 'var(--vg-text)',
            }}
          >
            <Globe className="w-3.5 h-3.5 text-[#00B8E6]" />
            <span>{lang === 'en' ? 'عربي' : 'EN'}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
