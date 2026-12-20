import { useState } from 'react';
import { CheckCircle2, Cpu, FileSliders, RotateCcw, Thermometer, Zap } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import type { Engineer } from '../../schemas/mobile';
import type { PanelComponent } from '../../schemas/panel';
import {
  formatRemainingLife,
  formatShortDate,
  localizeComponentTitle,
} from '../../utils/format';
import { DatasheetModal } from './DatasheetModal';
import { ReplaceComponentModal } from './ReplaceComponentModal';

interface AssetsTabProps {
  components: PanelComponent[];
  engineers: Engineer[];
  timezone: string;
  onComponentChanged: () => void;
}

function getStressVisual(stress: string, soh: number) {
  if (stress === 'CRITICAL' || soh <= 30) {
    return { color: '#EF4444', bg: 'rgba(239, 68, 68, 0.14)', border: 'rgba(239, 68, 68, 0.4)' };
  }
  if (stress === 'OVERSTRESS' || stress === 'ELEVATED' || soh <= 70) {
    return { color: '#F59E0B', bg: 'rgba(245, 158, 11, 0.14)', border: 'rgba(245, 158, 11, 0.4)' };
  }
  if (stress === 'IDLE') {
    return { color: '#64748B', bg: 'rgba(100, 116, 139, 0.14)', border: 'rgba(100, 116, 139, 0.35)' };
  }
  return { color: '#10B981', bg: 'rgba(16, 185, 129, 0.14)', border: 'rgba(16, 185, 129, 0.4)' };
}

export function AssetsTab({
  components,
  engineers,
  timezone,
  onComponentChanged,
}: AssetsTabProps) {
  const { t, lang } = useLanguage();
  const { isAdminOrAbove } = useAuth();
  const [editingComp, setEditingComp] = useState<PanelComponent | null>(null);
  const [replacingComp, setReplacingComp] = useState<PanelComponent | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const showBanner = (msg: string) => {
    setBanner(msg);
    window.setTimeout(() => setBanner((cur) => (cur === msg ? null : cur)), 4500);
  };

  return (
    <div className="flex flex-col gap-3.5" data-testid="mobile-assets-tab">
      <div className="px-0.5">
        <div className="flex items-center gap-2">
          <Cpu className="w-4 h-4 text-[#005EFF]" />
          <h1 className="text-sm font-extrabold tracking-tight">{t.health.sectionTitle}</h1>
        </div>
        <p className="text-[11px] mt-0.5" style={{ color: 'var(--vg-text-muted)' }}>
          {t.mobile.assets.sectionSubtitle}
        </p>
      </div>

      {banner && (
        <div
          role="status"
          className="rounded-2xl p-3 border border-[#10B981]/40 bg-[#10B981]/12 text-xs font-bold text-[#10B981] flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{banner}</span>
        </div>
      )}

      <div className="flex flex-col gap-3">
        {components.map((comp) => {
          const vis = getStressVisual(comp.stress_status, comp.soh_percent);
          const stressKey = comp.stress_status as keyof typeof t.health.stress;
          const stressLabel = t.health.stress[stressKey] ?? comp.stress_status;
          const rul = formatRemainingLife(
            comp.remaining_useful_life_days,
            comp.remaining_useful_life_hours,
            lang,
          );
          const sohClamped = Math.max(0, Math.min(100, comp.soh_percent));
          const isReactor = comp.component_type === 'DETUNED_REACTOR';

          return (
            <article
              key={comp.id}
              data-testid={`asset-card-${comp.code}`}
              className="vg-card rounded-3xl p-4 flex flex-col gap-3"
            >
              {/* Header */}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="vg-num text-xs font-extrabold px-2 py-0.5 rounded-lg bg-[#005EFF]/12 text-[#005EFF]">
                      {comp.code}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold">
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: comp.is_energized ? '#10B981' : '#64748B' }}
                      />
                      <span style={{ color: comp.is_energized ? '#10B981' : 'var(--vg-text-muted)' }}>
                        {comp.is_energized ? t.health.energized : t.health.standby}
                      </span>
                    </span>
                  </div>
                  <h2 className="text-sm font-extrabold mt-1.5 leading-snug">
                    {localizeComponentTitle(comp, lang)}
                  </h2>
                  <p className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--vg-text-muted)' }}>
                    {comp.manufacturer} • <span className="vg-num">{comp.model_number}</span>
                  </p>
                </div>

                {/* Exact Backend Stress Status Badge */}
                <span
                  className="shrink-0 text-[10px] font-extrabold px-2.5 py-1 rounded-full border"
                  style={{
                    backgroundColor: vis.bg,
                    borderColor: vis.border,
                    color: vis.color,
                  }}
                >
                  {stressLabel}
                </span>
              </div>

              {/* Liquid SoH Bar & RUL */}
              <div
                className="rounded-2xl p-3 border flex flex-col gap-2"
                style={{
                  backgroundColor: 'var(--vg-surface-subtle)',
                  borderColor: 'var(--vg-border)',
                }}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-bold uppercase" style={{ color: 'var(--vg-text-muted)' }}>
                      {t.health.sohLabel}
                    </span>
                    <div className="vg-num text-2xl font-extrabold leading-tight" style={{ color: vis.color }}>
                      {comp.soh_percent.toFixed(1)}%
                    </div>
                  </div>
                  <div className="text-end">
                    <span className="text-[10px] font-bold uppercase" style={{ color: 'var(--vg-text-muted)' }}>
                      {t.health.rulLabel}
                    </span>
                    <div className="vg-num text-sm font-extrabold">{rul.primary}</div>
                    <div className="vg-num text-[10px]" style={{ color: 'var(--vg-text-muted)' }}>
                      {rul.secondary}
                    </div>
                  </div>
                </div>

                <div
                  className="w-full h-2.5 rounded-full overflow-hidden"
                  style={{ backgroundColor: 'var(--vg-border)' }}
                >
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${sohClamped}%`,
                      backgroundImage: `linear-gradient(90deg, ${vis.color}, #00DCFF)`,
                    }}
                  />
                </div>
              </div>

              {/* Live Measurements Strip */}
              <div className="grid grid-cols-4 gap-1.5 text-center">
                <div
                  className="rounded-xl py-2 px-1.5 border"
                  style={{ backgroundColor: 'var(--vg-surface-subtle)', borderColor: 'var(--vg-border)' }}
                >
                  <div className="text-[10px] font-semibold flex items-center justify-center gap-0.5" style={{ color: 'var(--vg-text-muted)' }}>
                    <Zap className="w-2.5 h-2.5 text-[#005EFF]" /> V
                  </div>
                  <div className="vg-num text-xs font-extrabold mt-0.5">{comp.last_voltage_v.toFixed(1)}</div>
                </div>
                <div
                  className="rounded-xl py-2 px-1.5 border"
                  style={{ backgroundColor: 'var(--vg-surface-subtle)', borderColor: 'var(--vg-border)' }}
                >
                  <div className="text-[10px] font-semibold" style={{ color: 'var(--vg-text-muted)' }}>I (A)</div>
                  <div className="vg-num text-xs font-extrabold mt-0.5">{comp.last_current_a.toFixed(1)}</div>
                </div>
                <div
                  className="rounded-xl py-2 px-1.5 border"
                  style={{ backgroundColor: 'var(--vg-surface-subtle)', borderColor: 'var(--vg-border)' }}
                >
                  <div className="text-[10px] font-semibold flex items-center justify-center gap-0.5" style={{ color: 'var(--vg-text-muted)' }}>
                    <Thermometer className="w-2.5 h-2.5 text-[#F59E0B]" /> °C
                  </div>
                  <div className="vg-num text-xs font-extrabold mt-0.5">{comp.last_temperature_c.toFixed(1)}</div>
                </div>
                <div
                  className="rounded-xl py-2 px-1.5 border"
                  style={{ backgroundColor: 'var(--vg-surface-subtle)', borderColor: 'var(--vg-border)' }}
                >
                  <div className="text-[10px] font-semibold" style={{ color: 'var(--vg-text-muted)' }}>
                    {t.health.accelFactor}
                  </div>
                  <div
                    className="vg-num text-xs font-extrabold mt-0.5"
                    style={{ color: comp.last_acceleration_factor > 2 ? '#F59E0B' : 'var(--vg-text)' }}
                  >
                    {comp.last_acceleration_factor.toFixed(2)}×
                  </div>
                </div>
              </div>

              {/* Rated Specs Summary */}
              <div
                className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] pt-1 border-t"
                style={{ borderColor: 'var(--vg-border)', color: 'var(--vg-text-muted)' }}
              >
                <span>
                  {t.mobile.assets.ratedVoltage}:{' '}
                  <strong className="vg-num" style={{ color: 'var(--vg-text)' }}>
                    {comp.rated_voltage_v}V
                  </strong>
                </span>
                <span>
                  {t.mobile.assets.ratedCurrent}:{' '}
                  <strong className="vg-num" style={{ color: 'var(--vg-text)' }}>
                    {comp.rated_current_a}A
                  </strong>
                </span>
                {isReactor ? (
                  comp.detuning_factor_pct !== null && (
                    <span>
                      {t.mobile.assets.detuningFactor}:{' '}
                      <strong className="vg-num" style={{ color: 'var(--vg-text)' }}>
                        {comp.detuning_factor_pct}%
                      </strong>
                    </span>
                  )
                ) : (
                  comp.rated_capacitance_uf !== null && (
                    <span>
                      {t.mobile.assets.capacitance}:{' '}
                      <strong className="vg-num" style={{ color: 'var(--vg-text)' }}>
                        {comp.rated_capacitance_uf}µF
                      </strong>
                    </span>
                  )
                )}
                <span>
                  {t.mobile.assets.lastReplaced}:{' '}
                  <strong style={{ color: 'var(--vg-text)' }}>
                    {comp.last_replaced_at
                      ? formatShortDate(comp.last_replaced_at, timezone, lang)
                      : t.mobile.assets.neverReplaced}
                  </strong>
                </span>
              </div>

              {/* Action Buttons (ADMIN & SUPER_ADMIN only) */}
              {isAdminOrAbove && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setEditingComp(comp)}
                    data-testid={`edit-datasheet-${comp.code}`}
                    className="h-10 rounded-xl border text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer hover:bg-[var(--vg-surface-hover)]"
                    style={{
                      backgroundColor: 'var(--vg-surface-subtle)',
                      borderColor: 'var(--vg-border-strong)',
                      color: 'var(--vg-text)',
                    }}
                  >
                    <FileSliders className="w-3.5 h-3.5 text-[#005EFF]" />
                    <span>{t.mobile.assets.editDatasheet}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setReplacingComp(comp)}
                    data-testid={`replace-component-${comp.code}`}
                    className="h-10 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 text-white bg-[#005EFF] hover:bg-[#004ED6] transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{t.mobile.assets.logReplacement}</span>
                  </button>
                </div>
              )}
            </article>
          );
        })}
      </div>

      {/* Admin Modals */}
      {isAdminOrAbove && (
        <>
          <DatasheetModal
            component={editingComp}
            onClose={() => setEditingComp(null)}
            onSaved={() => {
              onComponentChanged();
              showBanner(t.mobile.assets.savedSuccess);
            }}
          />

          <ReplaceComponentModal
            component={replacingComp}
            engineers={engineers}
            onClose={() => setReplacingComp(null)}
            onReplaced={() => {
              onComponentChanged();
              showBanner(t.mobile.assets.replacedSuccess);
            }}
          />
        </>
      )}
    </div>
  );
}
