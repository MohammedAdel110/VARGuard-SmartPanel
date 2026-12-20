import { AlertTriangle, FastForward, RotateCcw } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

interface TimeLapseCardProps {
  currentMultiplier: number;
  updating: boolean;
  onSelectMultiplier: (value: number) => void;
}

const MULTIPLIER_PRESETS: Array<{ value: number; shortLabel: string }> = [
  { value: 0, shortLabel: '0×' },
  { value: 1, shortLabel: '1×' },
  { value: 100, shortLabel: '100×' },
  { value: 1_000, shortLabel: '1,000×' },
  { value: 10_000, shortLabel: '10,000×' },
  { value: 50_000, shortLabel: '50,000×' },
  { value: 100_000, shortLabel: '100,000×' },
];

export function TimeLapseCard({
  currentMultiplier,
  updating,
  onSelectMultiplier,
}: TimeLapseCardProps) {
  const { t } = useLanguage();
  const isAccelerated = currentMultiplier > 1;

  return (
    <section
      data-testid="sim-timelapse-card"
      className="vg-card rounded-2xl p-4 sm:p-5 flex flex-col gap-4"
    >
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#F59E0B]/14 text-[#F59E0B] flex items-center justify-center shrink-0">
            <FastForward className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-extrabold tracking-tight">{t.simulator.timelapse.title}</h2>
            <p className="text-xs mt-0.5 leading-relaxed" style={{ color: 'var(--vg-text-muted)' }}>
              {t.simulator.timelapse.subtitle}
            </p>
          </div>
        </div>

        <div
          className="rounded-xl px-3 py-1.5 border flex items-center gap-2 shrink-0"
          style={{
            backgroundColor: isAccelerated
              ? 'rgba(245, 158, 11, 0.14)'
              : 'var(--vg-surface-subtle)',
            borderColor: isAccelerated ? 'rgba(245, 158, 11, 0.5)' : 'var(--vg-border)',
          }}
        >
          <span className="text-[11px] font-semibold" style={{ color: 'var(--vg-text-muted)' }}>
            {t.simulator.timelapse.activeMultiplier}:
          </span>
          <span
            className="vg-num text-sm font-extrabold"
            style={{ color: isAccelerated ? '#F59E0B' : '#005EFF' }}
            data-testid="sim-active-multiplier"
          >
            {updating ? t.simulator.timelapse.updating : `${currentMultiplier.toLocaleString('en-US')}×`}
          </span>
        </div>
      </div>

      {/* Warning banner when > 1x */}
      {isAccelerated && (
        <div
          role="alert"
          data-testid="sim-timelapse-warning"
          className="rounded-xl p-3 border flex items-center justify-between gap-3 flex-wrap"
          style={{
            backgroundColor: 'rgba(245, 158, 11, 0.12)',
            borderColor: 'rgba(245, 158, 11, 0.45)',
          }}
        >
          <div className="flex items-center gap-2 text-xs font-bold text-[#F59E0B]">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{t.simulator.timelapse.acceleratedWarning}</span>
          </div>
          <button
            type="button"
            disabled={updating}
            onClick={() => onSelectMultiplier(1)}
            data-testid="sim-reset-timelapse-btn"
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-[#08183A] bg-[#F59E0B] hover:bg-[#D97706] transition-colors cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{t.simulator.timelapse.resetToOne}</span>
          </button>
        </div>
      )}

      {/* Preset Pills */}
      <div className="flex flex-wrap gap-2">
        {MULTIPLIER_PRESETS.map(({ value, shortLabel }) => {
          const isActive = Math.abs(currentMultiplier - value) < 0.001;
          const subtitle =
            value === 0
              ? t.simulator.timelapse.pauseLabel
              : value === 1
                ? t.simulator.timelapse.realTimeLabel
                : null;
          return (
            <button
              key={value}
              type="button"
              disabled={updating}
              onClick={() => onSelectMultiplier(value)}
              data-testid={`sim-mult-${value}`}
              className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold border transition-all cursor-pointer disabled:opacity-50"
              style={{
                backgroundColor: isActive
                  ? value > 1
                    ? '#F59E0B'
                    : '#005EFF'
                  : 'var(--vg-surface-subtle)',
                borderColor: isActive
                  ? value > 1
                    ? '#F59E0B'
                    : '#005EFF'
                  : 'var(--vg-border)',
                color: isActive ? (value > 1 ? '#08183A' : '#FFFFFF') : 'var(--vg-text)',
              }}
            >
              <span className="vg-num">{shortLabel}</span>
              {subtitle && <span className="text-[11px] font-semibold opacity-90">({subtitle})</span>}
            </button>
          );
        })}
      </div>
    </section>
  );
}
