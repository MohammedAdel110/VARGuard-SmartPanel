import { AlertTriangle, WifiOff } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import type { WsConnectionState } from '../../hooks/useLivePanel';
import { formatDuration } from '../../utils/format';

interface WatchdogBannerProps {
  wsState: WsConnectionState;
  heartbeatAgeSeconds: number | null;
}

export function WatchdogBanner({ wsState, heartbeatAgeSeconds }: WatchdogBannerProps) {
  const { t, lang } = useLanguage();
  const wsDown = wsState !== 'connected';

  return (
    <div
      role="alert"
      data-testid="watchdog-banner"
      className="rounded-2xl px-4 py-2.5 border flex items-center justify-between gap-3 flex-wrap shrink-0"
      style={{
        backgroundColor: 'rgba(245, 158, 11, 0.14)',
        borderColor: 'rgba(245, 158, 11, 0.5)',
        color: 'var(--vg-text)',
      }}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="w-8 h-8 rounded-xl bg-[#F59E0B]/20 text-[#F59E0B] flex items-center justify-center shrink-0 animate-pulse">
          {wsDown ? <WifiOff className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
        </div>
        <div className="min-w-0">
          <div className="text-xs sm:text-sm font-extrabold tracking-wide text-[#F59E0B]">
            {t.watchdog.title}
          </div>
          <p className="text-[11px] sm:text-xs" style={{ color: 'var(--vg-text-secondary)' }}>
            {wsDown ? t.watchdog.wsDisconnected : t.watchdog.staleWarning}
          </p>
        </div>
      </div>

      <div
        className="text-xs font-bold px-3 py-1 rounded-xl border shrink-0"
        style={{
          backgroundColor: 'var(--vg-surface)',
          borderColor: 'rgba(245, 158, 11, 0.45)',
          color: '#F59E0B',
        }}
      >
        {heartbeatAgeSeconds !== null ? (
          <span className="inline-flex items-center gap-1.5">
            <span>{t.watchdog.lastUpdateAgo}</span>
            <span
              className="font-mono tabular-nums"
              dir={lang === 'ar' ? 'rtl' : 'ltr'}
            >
              {formatDuration(heartbeatAgeSeconds, lang)}
            </span>
          </span>
        ) : (
          <span>{t.watchdog.noHeartbeatYet}</span>
        )}
      </div>
    </div>
  );
}
