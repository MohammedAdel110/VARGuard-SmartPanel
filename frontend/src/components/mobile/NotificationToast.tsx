import { useEffect } from 'react';
import { AlertTriangle, Bell, Flame, Info, X } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import type { NotificationEvent } from '../../schemas/panel';

interface NotificationToastProps {
  notification: NotificationEvent | null;
  onDismiss: () => void;
  onInspect: (category: string) => void;
}

export function NotificationToast({
  notification,
  onDismiss,
  onInspect,
}: NotificationToastProps) {
  const { t } = useLanguage();

  useEffect(() => {
    if (!notification) return;
    const timeoutMs = notification.severity === 'CRITICAL' ? 9000 : 5500;
    const timer = window.setTimeout(onDismiss, timeoutMs);
    return () => window.clearTimeout(timer);
  }, [notification, onDismiss]);

  if (!notification) return null;

  const isFire = notification.category === 'FIRE';
  const isCritical = notification.severity === 'CRITICAL' || isFire;
  const isWarning = notification.severity === 'WARNING';

  const accent = isCritical ? '#EF4444' : isWarning ? '#F59E0B' : '#005EFF';
  const Icon = isFire ? Flame : isCritical || isWarning ? AlertTriangle : Info;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="mobile-notification-toast"
      className="fixed top-16 inset-x-0 z-40 px-3 pointer-events-none"
    >
      <div
        className="max-w-lg mx-auto rounded-2xl border p-3 flex items-start gap-2.5 pointer-events-auto shadow-lg backdrop-blur-md"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--vg-surface) 96%, transparent)',
          borderColor: accent,
          boxShadow: `0 12px 30px -10px ${accent}44`,
        }}
      >
        <div
          className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
          style={{
            backgroundColor: `${accent}1F`,
            color: accent,
          }}
        >
          {Icon ? <Icon className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold truncate" style={{ color: 'var(--vg-text)' }}>
              {notification.title}
            </span>
            <button
              type="button"
              onClick={onDismiss}
              aria-label={t.mobile.toast.dismiss}
              className="p-1 rounded-lg text-[var(--vg-text-muted)] hover:text-[var(--vg-text)] cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-[11px] leading-snug line-clamp-2 mt-0.5" style={{ color: 'var(--vg-text-secondary)' }}>
            {notification.message}
          </p>
          <div className="mt-1.5 flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onInspect(notification.category);
                onDismiss();
              }}
              className="text-[11px] font-extrabold cursor-pointer"
              style={{ color: accent }}
            >
              {t.mobile.toast.viewAlerts}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
