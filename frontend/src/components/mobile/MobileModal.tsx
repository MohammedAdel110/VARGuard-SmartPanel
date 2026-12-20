import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

interface MobileModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  dismissDisabled?: boolean;
  children: ReactNode;
  footer?: ReactNode;
  testId?: string;
}

export function MobileModal({
  open,
  title,
  subtitle,
  onClose,
  dismissDisabled = false,
  children,
  footer,
  testId,
}: MobileModalProps) {
  const { t } = useLanguage();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !dismissDisabled) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose, dismissDisabled]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-testid={testId}
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-[#040A18]/75 backdrop-blur-sm"
        onClick={dismissDisabled ? undefined : onClose}
        aria-hidden="true"
      />

      {/* Modal Sheet */}
      <div
        className="relative z-10 w-full max-w-lg max-h-[90dvh] flex flex-col rounded-t-3xl sm:rounded-3xl border overflow-hidden"
        style={{
          backgroundColor: 'var(--vg-surface)',
          borderColor: 'var(--vg-border-strong)',
          boxShadow: '0 24px 60px -16px rgba(0, 0, 0, 0.55)',
          color: 'var(--vg-text)',
        }}
      >
        {/* Sticky Header */}
        <div
          className="shrink-0 flex items-start justify-between gap-3 px-5 py-4 border-b"
          style={{
            backgroundColor: 'var(--vg-surface)',
            borderColor: 'var(--vg-border)',
          }}
        >
          <div className="min-w-0">
            <h2 className="text-base font-extrabold tracking-tight leading-snug">{title}</h2>
            {subtitle && (
              <p className="text-xs mt-0.5 leading-relaxed" style={{ color: 'var(--vg-text-muted)' }}>
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={dismissDisabled ? undefined : onClose}
            disabled={dismissDisabled}
            aria-label={t.mobile.common.close}
            className="w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 transition-colors cursor-pointer hover:bg-[var(--vg-surface-hover)] disabled:opacity-40 disabled:cursor-not-allowed"
            style={{
              backgroundColor: 'var(--vg-surface-subtle)',
              borderColor: 'var(--vg-border)',
              color: 'var(--vg-text-secondary)',
            }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4">{children}</div>

        {/* Sticky Footer */}
        {footer && (
          <div
            className="shrink-0 px-5 py-3.5 border-t pb-[max(0.875rem,env(safe-area-inset-bottom))]"
            style={{
              backgroundColor: 'var(--vg-surface-subtle)',
              borderColor: 'var(--vg-border)',
            }}
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
