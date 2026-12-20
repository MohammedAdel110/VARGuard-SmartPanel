import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { translations, type Language } from '../i18n/translations';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected UI exception',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[VARGuard ErrorBoundary]', error, info.componentStack);
  }

  private getLang(): Language {
    try {
      const saved = localStorage.getItem('varguard.lang');
      if (saved === 'ar' || saved === 'en') return saved;
    } catch {
      // ignore
    }
    return document.documentElement.lang === 'ar' ? 'ar' : 'en';
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const lang = this.getLang();
    const copy = translations[lang].errorBoundary;

    return (
      <div
        dir={lang === 'ar' ? 'rtl' : 'ltr'}
        className="min-h-screen w-full flex items-center justify-center p-6 vg-dot-grid"
        style={{ backgroundColor: 'var(--vg-canvas)', color: 'var(--vg-text)' }}
      >
        <div className="vg-card max-w-lg w-full rounded-2xl p-7 flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl flex items-center justify-center bg-[#EF4444]/15 text-[#EF4444] shrink-0">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-lg font-bold">{copy.title}</h1>
              <p className="text-sm text-[var(--vg-text-muted)]">{copy.subtitle}</p>
            </div>
          </div>

          <div
            className="rounded-xl p-3.5 text-xs vg-num border break-words"
            style={{
              backgroundColor: 'var(--vg-surface-subtle)',
              borderColor: 'var(--vg-border)',
              color: 'var(--vg-text-muted)',
            }}
          >
            <div className="font-semibold uppercase tracking-wider mb-1 text-[10px]">
              {copy.detailsLabel}
            </div>
            {this.state.errorMessage}
          </div>

          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white bg-[#005EFF] hover:bg-[#004ED6] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>{copy.reloadButton}</span>
          </button>
        </div>
      </div>
    );
  }
}
