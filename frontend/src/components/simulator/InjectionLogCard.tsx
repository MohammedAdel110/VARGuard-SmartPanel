import { Terminal, Trash2 } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import type { InjectionLogEntry } from './types';

interface InjectionLogCardProps {
  entries: InjectionLogEntry[];
  onClear: () => void;
}

function statusPillStyle(status: number, ok: boolean): { color: string; bg: string; border: string } {
  if (ok || (status >= 200 && status < 300)) {
    return {
      color: '#10B981',
      bg: 'rgba(16, 185, 129, 0.14)',
      border: 'rgba(16, 185, 129, 0.4)',
    };
  }
  if (status === 401 || status === 403 || status === 409) {
    return {
      color: '#F59E0B',
      bg: 'rgba(245, 158, 11, 0.14)',
      border: 'rgba(245, 158, 11, 0.45)',
    };
  }
  return {
    color: '#EF4444',
    bg: 'rgba(239, 68, 68, 0.14)',
    border: 'rgba(239, 68, 68, 0.45)',
  };
}

export function InjectionLogCard({ entries, onClear }: InjectionLogCardProps) {
  const { t } = useLanguage();

  return (
    <section
      data-testid="sim-injection-log"
      className="vg-card rounded-2xl p-4 sm:p-5 flex flex-col gap-3"
    >
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#08183A] text-[#00DCFF] flex items-center justify-center shrink-0">
            <Terminal className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm sm:text-base font-extrabold tracking-tight">
                {t.simulator.log.title}
              </h2>
              <span
                className="vg-num text-[10px] font-bold px-2 py-0.5 rounded-full border"
                style={{
                  backgroundColor: 'var(--vg-surface-subtle)',
                  borderColor: 'var(--vg-border)',
                  color: 'var(--vg-text-muted)',
                }}
              >
                {entries.length} / 40 {t.simulator.log.entriesCount}
              </span>
            </div>
            <p className="text-[11px] mt-0.5" style={{ color: 'var(--vg-text-muted)' }}>
              {t.simulator.log.subtitle}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClear}
          disabled={entries.length === 0}
          data-testid="sim-clear-log-btn"
          className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold border transition-colors cursor-pointer hover:bg-[var(--vg-surface-hover)] disabled:opacity-40"
          style={{
            backgroundColor: 'var(--vg-surface-subtle)',
            borderColor: 'var(--vg-border)',
          }}
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>{t.simulator.log.clearBtn}</span>
        </button>
      </div>

      {/* Console List */}
      <div
        className="rounded-xl border overflow-hidden"
        style={{
          backgroundColor: 'var(--vg-surface-subtle)',
          borderColor: 'var(--vg-border)',
        }}
      >
        {entries.length === 0 ? (
          <div className="p-6 text-center text-xs" style={{ color: 'var(--vg-text-muted)' }}>
            {t.simulator.log.empty}
          </div>
        ) : (
          <div className="max-h-72 overflow-y-auto divide-y" style={{ borderColor: 'var(--vg-border)' }}>
            {entries.map((entry) => {
              const pill = statusPillStyle(entry.status, entry.ok);
              return (
                <div
                  key={entry.id}
                  className="px-3 py-2 flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3 text-xs"
                  style={{ borderColor: 'var(--vg-border)' }}
                >
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="vg-num text-[11px]" style={{ color: 'var(--vg-text-subtle)' }}>
                      {entry.timestamp}
                    </span>
                    <span
                      className="vg-num text-[10px] font-extrabold px-1.5 py-0.5 rounded border"
                      style={{
                        color: pill.color,
                        backgroundColor: pill.bg,
                        borderColor: pill.border,
                      }}
                    >
                      {entry.status === 0 ? 'NET' : entry.status}
                    </span>
                    <span className="vg-num text-[10px] font-bold text-[#005EFF]">
                      {entry.method}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2">
                    <span className="vg-num text-[11px] font-bold truncate" dir="ltr">
                      {entry.endpoint}
                    </span>
                    <span className="text-[11px] truncate" style={{ color: 'var(--vg-text-muted)' }}>
                      — {entry.action}: {entry.detail}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
