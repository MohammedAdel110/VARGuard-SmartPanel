import { CheckCircle2, ExternalLink, Flame, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import type { FireAlarmState } from '../../schemas/panel';

interface FireSensorSimCardProps {
  fireAlarm: FireAlarmState | null;
  zone: string;
  onChangeZone: (val: string) => void;
  smokePpm: number;
  onChangeSmokePpm: (val: number) => void;
  busy: boolean;
  onTriggerFireHigh: () => void;
  onClearFireSafe: () => void;
}

export function FireSensorSimCard({
  fireAlarm,
  zone,
  onChangeZone,
  smokePpm,
  onChangeSmokePpm,
  busy,
  onTriggerFireHigh,
  onClearFireSafe,
}: FireSensorSimCardProps) {
  const { t } = useLanguage();

  const fireState = fireAlarm?.state ?? 'NORMAL';
  const sensorHigh = Boolean(fireAlarm?.sensor_triggered);
  const isLatchedAfterClear = fireState !== 'NORMAL' && !sensorHigh;

  // Determine active step in 3-step live defense guide
  const currentStep: 1 | 2 | 3 =
    fireState === 'NORMAL' ? 1 : sensorHigh ? 2 : 3;

  return (
    <section
      data-testid="sim-fire-card"
      className="vg-card rounded-2xl p-4 sm:p-5 flex flex-col gap-4"
      style={{
        borderColor: fireState !== 'NORMAL' ? 'rgba(239, 68, 68, 0.55)' : undefined,
      }}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#EF4444]/14 text-[#EF4444] flex items-center justify-center shrink-0">
            <Flame className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-extrabold tracking-tight">{t.simulator.fire.title}</h2>
            <p className="text-xs mt-0.5 leading-relaxed" style={{ color: 'var(--vg-text-muted)' }}>
              {t.simulator.fire.subtitle}
            </p>
          </div>
        </div>

        <span
          className="vg-num text-[11px] font-extrabold px-2.5 py-1 rounded-full border shrink-0"
          style={{
            backgroundColor: sensorHigh
              ? 'rgba(239, 68, 68, 0.18)'
              : 'rgba(16, 185, 129, 0.12)',
            borderColor: sensorHigh ? 'rgba(239, 68, 68, 0.55)' : 'rgba(16, 185, 129, 0.4)',
            color: sensorHigh ? '#EF4444' : '#10B981',
          }}
          data-testid="sim-fire-pin-badge"
        >
          GPIO: {sensorHigh ? t.simulator.ribbon.pinHigh : t.simulator.ribbon.pinSafe}
        </span>
      </div>

      {/* Zone Input & Smoke Density Slider */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="sim-fire-zone" className="text-xs font-bold">
            {t.simulator.fire.zoneLabel}
          </label>
          <input
            id="sim-fire-zone"
            data-testid="sim-fire-zone-input"
            type="text"
            value={zone}
            onChange={(e) => onChangeZone(e.target.value)}
            placeholder={t.simulator.fire.zonePlaceholder}
            className="w-full rounded-xl border px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#EF4444]/40"
            style={{
              backgroundColor: 'var(--vg-surface-subtle)',
              borderColor: 'var(--vg-border-strong)',
              color: 'var(--vg-text)',
            }}
          />
        </div>

        <div
          className="rounded-xl p-2.5 border flex flex-col gap-1.5"
          style={{
            backgroundColor: 'var(--vg-surface-subtle)',
            borderColor: 'var(--vg-border)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="sim-smoke-slider" className="text-xs font-bold">
              {t.simulator.fire.smokeDensityLabel}
            </label>
            <span className="vg-num text-xs font-extrabold text-[#EF4444]">{smokePpm} ppm</span>
          </div>
          <input
            id="sim-smoke-slider"
            data-testid="sim-smoke-slider"
            type="range"
            min={50}
            max={1200}
            step={10}
            value={smokePpm}
            onChange={(e) => onChangeSmokePpm(Number(e.target.value))}
            className="w-full accent-[#EF4444] cursor-pointer"
          />
          <div
            className="vg-num flex items-center justify-between text-[10px]"
            style={{ color: 'var(--vg-text-subtle)' }}
          >
            <span>50 ppm</span>
            <span>1200 ppm</span>
          </div>
        </div>
      </div>

      {/* Primary Fire Pin Buttons */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <button
          type="button"
          disabled={busy}
          onClick={onTriggerFireHigh}
          data-testid="sim-fire-trigger-btn"
          className="inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold text-white bg-[#EF4444] hover:bg-[#DC2626] transition-colors cursor-pointer disabled:opacity-50 shadow-sm"
        >
          <Flame className="w-4 h-4 shrink-0" />
          <span>{t.simulator.fire.triggerHighBtn}</span>
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={onClearFireSafe}
          data-testid="sim-fire-clear-btn"
          className="inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold border border-[#10B981]/50 text-[#10B981] bg-[#10B981]/12 hover:bg-[#10B981]/20 transition-colors cursor-pointer disabled:opacity-50"
        >
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>{t.simulator.fire.clearSafeBtn}</span>
        </button>
      </div>

      {/* Latched Interlock Notice */}
      {isLatchedAfterClear && (
        <div
          role="status"
          data-testid="sim-fire-latched-notice"
          className="rounded-xl p-3 border flex items-start gap-2 text-xs font-semibold"
          style={{
            backgroundColor: 'rgba(245, 158, 11, 0.12)',
            borderColor: 'rgba(245, 158, 11, 0.45)',
            color: 'var(--vg-text)',
          }}
        >
          <ShieldAlert className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" />
          <span>{t.simulator.fire.latchedNotice}</span>
        </div>
      )}

      {/* 3-Step Visual Interlock Guide */}
      <div
        className="rounded-xl p-3.5 border flex flex-col gap-2.5"
        style={{
          backgroundColor: 'var(--vg-surface-subtle)',
          borderColor: 'var(--vg-border)',
        }}
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h3 className="text-xs font-extrabold uppercase tracking-wider">
            {t.simulator.fire.interlockGuideTitle}
          </h3>
          <a
            href="/mobile?tab=safety"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-bold text-[#005EFF] hover:underline"
          >
            <span>{t.simulator.fire.openMobileResetLink}</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        <ol className="grid grid-cols-1 gap-2">
          {[
            { step: 1 as const, title: t.simulator.fire.step1Title, desc: t.simulator.fire.step1Desc },
            { step: 2 as const, title: t.simulator.fire.step2Title, desc: t.simulator.fire.step2Desc },
            { step: 3 as const, title: t.simulator.fire.step3Title, desc: t.simulator.fire.step3Desc },
          ].map(({ step, title, desc }) => {
            const isActive = currentStep === step;
            const isCompleted = currentStep > step;
            return (
              <li
                key={step}
                className="rounded-lg p-2.5 border flex items-start gap-2.5 transition-colors"
                style={{
                  backgroundColor: isActive
                    ? 'rgba(0, 94, 255, 0.08)'
                    : 'var(--vg-surface)',
                  borderColor: isActive
                    ? 'rgba(0, 94, 255, 0.45)'
                    : isCompleted
                      ? 'rgba(16, 185, 129, 0.4)'
                      : 'var(--vg-border)',
                }}
              >
                <span className="mt-0.5 shrink-0">
                  {isCompleted ? (
                    <CheckCircle2 className="w-4 h-4 text-[#10B981]" />
                  ) : (
                    <span
                      className="vg-num w-4 h-4 rounded-full text-[10px] font-extrabold inline-flex items-center justify-center"
                      style={{
                        backgroundColor: isActive ? '#005EFF' : 'var(--vg-border-strong)',
                        color: isActive ? '#FFFFFF' : 'var(--vg-text)',
                      }}
                    >
                      {step}
                    </span>
                  )}
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold">{title}</div>
                  <p className="text-[11px] mt-0.5 leading-snug" style={{ color: 'var(--vg-text-muted)' }}>
                    {desc}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
