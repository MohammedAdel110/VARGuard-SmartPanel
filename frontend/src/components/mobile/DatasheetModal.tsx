import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, Loader2, Save } from 'lucide-react';
import { ApiError, panelApi, type DatasheetUpdatePayload } from '../../api/panelApi';
import { useLanguage } from '../../context/LanguageContext';
import type { PanelComponent } from '../../schemas/panel';
import { MobileModal } from './MobileModal';

interface DatasheetModalProps {
  component: PanelComponent | null;
  onClose: () => void;
  onSaved: (updated: PanelComponent) => void;
}

interface FormValues {
  name: string;
  manufacturer: string;
  model_number: string;
  rated_voltage_v: string;
  rated_current_a: string;
  rated_capacitance_uf: string;
  rated_kvar: string;
  rated_inductance_mh: string;
  detuning_factor_pct: string;
  expected_life_hours: string;
  rated_temp_c: string;
  max_overvoltage_ratio: string;
  max_overcurrent_ratio: string;
  thermal_doubling_c: string;
  harmonic_thd_limit_pct: string;
}

function toStr(v: number | null | undefined): string {
  return v === null || v === undefined ? '' : String(v);
}

function parseFiniteNum(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

export function DatasheetModal({ component, onClose, onSaved }: DatasheetModalProps) {
  const { t } = useLanguage();

  const [form, setForm] = useState<FormValues | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!component) {
      setForm(null);
      setError(null);
      return;
    }
    setForm({
      name: component.name,
      manufacturer: component.manufacturer,
      model_number: component.model_number,
      rated_voltage_v: String(component.rated_voltage_v),
      rated_current_a: String(component.rated_current_a),
      rated_capacitance_uf: toStr(component.rated_capacitance_uf),
      rated_kvar: toStr(component.rated_kvar),
      rated_inductance_mh: toStr(component.rated_inductance_mh),
      detuning_factor_pct: toStr(component.detuning_factor_pct),
      expected_life_hours: String(component.expected_life_hours),
      rated_temp_c: String(component.rated_temp_c),
      max_overvoltage_ratio: String(component.max_overvoltage_ratio),
      max_overcurrent_ratio: String(component.max_overcurrent_ratio),
      thermal_doubling_c: String(component.thermal_doubling_c),
      harmonic_thd_limit_pct: String(component.harmonic_thd_limit_pct),
    });
    setError(null);
  }, [component]);

  if (!component || !form) return null;

  const isCapacitor = component.component_type === 'CAPACITOR';
  const isReactor = component.component_type === 'DETUNED_REACTOR';

  const setField = (key: keyof FormValues, value: string) => {
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
    if (error) setError(null);
  };

  const buildValidatedPayload = (): DatasheetUpdatePayload | string => {
    const name = form.name.trim();
    const manufacturer = form.manufacturer.trim();
    const model = form.model_number.trim();
    if (name.length < 2) return `${t.mobile.assets.componentName}: ${t.mobile.assets.validationMinChars}`;
    if (!manufacturer) return `${t.mobile.assets.manufacturer}: ${t.mobile.assets.validationRequired}`;
    if (!model) return `${t.mobile.assets.modelNumber}: ${t.mobile.assets.validationRequired}`;

    const rv = parseFiniteNum(form.rated_voltage_v);
    if (rv === null || rv <= 0 || rv > 1500) {
      return `${t.mobile.assets.ratedVoltage}: ${t.mobile.assets.validationRange} (0–1500 V)`;
    }

    const ri = parseFiniteNum(form.rated_current_a);
    if (ri === null || ri <= 0 || ri > 2000) {
      return `${t.mobile.assets.ratedCurrent}: ${t.mobile.assets.validationRange} (0–2000 A)`;
    }

    const life = parseFiniteNum(form.expected_life_hours);
    if (life === null || life <= 0 || life > 2_000_000) {
      return `${t.mobile.assets.expectedLife}: ${t.mobile.assets.validationPositive}`;
    }

    const rtemp = parseFiniteNum(form.rated_temp_c);
    if (rtemp === null || rtemp < -20 || rtemp > 150) {
      return `${t.mobile.assets.ratedTemp}: ${t.mobile.assets.validationRange} (-20–150 °C)`;
    }

    const maxOv = parseFiniteNum(form.max_overvoltage_ratio);
    if (maxOv === null || maxOv <= 1.0 || maxOv > 2.0) {
      return `${t.mobile.assets.maxOvervoltage}: ${t.mobile.assets.validationRange} (1.01–2.0)`;
    }

    const maxOc = parseFiniteNum(form.max_overcurrent_ratio);
    if (maxOc === null || maxOc <= 1.0 || maxOc > 3.0) {
      return `${t.mobile.assets.maxOvercurrent}: ${t.mobile.assets.validationRange} (1.01–3.0)`;
    }

    const thDbl = parseFiniteNum(form.thermal_doubling_c);
    if (thDbl === null || thDbl < 2.0 || thDbl > 30.0) {
      return `${t.mobile.assets.thermalDoubling}: ${t.mobile.assets.validationRange} (2–30 °C)`;
    }

    const thdLim = parseFiniteNum(form.harmonic_thd_limit_pct);
    if (thdLim === null || thdLim < 0.0 || thdLim > 50.0) {
      return `${t.mobile.assets.thdLimit}: ${t.mobile.assets.validationRange} (0–50%)`;
    }

    const payload: DatasheetUpdatePayload = {
      name,
      manufacturer,
      model_number: model,
      rated_voltage_v: rv,
      rated_current_a: ri,
      expected_life_hours: life,
      rated_temp_c: rtemp,
      max_overvoltage_ratio: maxOv,
      max_overcurrent_ratio: maxOc,
      thermal_doubling_c: thDbl,
      harmonic_thd_limit_pct: thdLim,
    };

    if (isCapacitor) {
      const cap = parseFiniteNum(form.rated_capacitance_uf);
      if (cap === null || cap <= 0 || cap > 100000) {
        return `${t.mobile.assets.capacitance}: ${t.mobile.assets.validationPositive}`;
      }
      payload.rated_capacitance_uf = cap;

      if (form.rated_kvar.trim()) {
        const kvar = parseFiniteNum(form.rated_kvar);
        if (kvar === null || kvar <= 0 || kvar > 5000) {
          return `${t.mobile.assets.reactivePower}: ${t.mobile.assets.validationPositive}`;
        }
        payload.rated_kvar = kvar;
      }
    }

    if (isReactor) {
      const detune = parseFiniteNum(form.detuning_factor_pct);
      if (detune === null || detune <= 0 || detune > 25) {
        return `${t.mobile.assets.detuningFactor}: ${t.mobile.assets.validationRange} (0.1–25%)`;
      }
      payload.detuning_factor_pct = detune;

      if (form.rated_inductance_mh.trim()) {
        const ind = parseFiniteNum(form.rated_inductance_mh);
        if (ind === null || ind <= 0 || ind > 1000) {
          return `${t.mobile.assets.inductance}: ${t.mobile.assets.validationPositive}`;
        }
        payload.rated_inductance_mh = ind;
      }
    }

    return payload;
  };

  const executeSubmit = async (payload: DatasheetUpdatePayload) => {
    setSubmitting(true);
    setError(null);
    try {
      const updated = await panelApi.updateComponentDatasheet(component.id, payload);
      onSaved(updated);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : 'Failed to update component datasheet.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const result = buildValidatedPayload();
    if (typeof result === 'string') {
      setError(result);
      return;
    }
    void executeSubmit(result);
  };

  const inputClass =
    'w-full rounded-xl border px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#005EFF]/40';
  const inputStyle = {
    backgroundColor: 'var(--vg-surface-subtle)',
    borderColor: 'var(--vg-border-strong)',
    color: 'var(--vg-text)',
  };

  const handleClose = () => {
    if (!submitting) onClose();
  };

  return (
    <MobileModal
      open={Boolean(component)}
      title={t.mobile.assets.datasheetModalTitle}
      subtitle={`${component.code} • ${component.manufacturer}`}
      onClose={handleClose}
      dismissDisabled={submitting}
      testId="datasheet-modal"
      footer={
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={handleClose}
            disabled={submitting}
            className="rounded-xl px-4 py-2.5 text-xs font-bold border cursor-pointer disabled:opacity-50"
            style={{
              backgroundColor: 'var(--vg-surface)',
              borderColor: 'var(--vg-border)',
              color: 'var(--vg-text-secondary)',
            }}
          >
            {t.mobile.assets.cancel}
          </button>
          <button
            type="submit"
            form="datasheet-edit-form"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-xs font-extrabold text-white bg-[#005EFF] hover:bg-[#004ED6] disabled:opacity-60 cursor-pointer transition-colors"
          >
            {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>{submitting ? t.mobile.assets.saving : t.mobile.assets.saveChanges}</span>
          </button>
        </div>
      }
    >
      <form id="datasheet-edit-form" onSubmit={handleSubmit} className="flex flex-col gap-4">
        {error && (
          <div
            role="alert"
            className="rounded-2xl p-3 border border-[#EF4444]/40 bg-[#EF4444]/10 text-xs font-semibold text-[#EF4444] flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Basic Identification */}
        <div className="flex flex-col gap-2.5">
          <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-[#005EFF]">
            {t.mobile.assets.basicSpecs}
          </h3>
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-bold">{t.mobile.assets.componentName}</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setField('name', e.target.value)}
              className={inputClass}
              style={inputStyle}
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-bold">{t.mobile.assets.manufacturer}</label>
              <input
                type="text"
                value={form.manufacturer}
                onChange={(e) => setField('manufacturer', e.target.value)}
                className={inputClass}
                style={inputStyle}
                required
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-bold">{t.mobile.assets.modelNumber}</label>
              <input
                type="text"
                dir="ltr"
                value={form.model_number}
                onChange={(e) => setField('model_number', e.target.value)}
                className={`${inputClass} vg-num`}
                style={inputStyle}
                required
              />
            </div>
          </div>
        </div>

        {/* Electrical Ratings */}
        <div className="flex flex-col gap-2.5">
          <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-[#005EFF]">
            {t.mobile.assets.electricalRatings}
          </h3>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-bold">{t.mobile.assets.ratedVoltage} (V)</label>
              <input
                type="number"
                step="any"
                value={form.rated_voltage_v}
                onChange={(e) => setField('rated_voltage_v', e.target.value)}
                className={`${inputClass} vg-num`}
                style={inputStyle}
                required
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-bold">{t.mobile.assets.ratedCurrent} (A)</label>
              <input
                type="number"
                step="any"
                value={form.rated_current_a}
                onChange={(e) => setField('rated_current_a', e.target.value)}
                className={`${inputClass} vg-num`}
                style={inputStyle}
                required
              />
            </div>

            {isCapacitor && (
              <>
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-bold">{t.mobile.assets.capacitance} (µF)</label>
                  <input
                    type="number"
                    step="any"
                    value={form.rated_capacitance_uf}
                    onChange={(e) => setField('rated_capacitance_uf', e.target.value)}
                    className={`${inputClass} vg-num`}
                    style={inputStyle}
                    required
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-bold">{t.mobile.assets.reactivePower} (kVAR)</label>
                  <input
                    type="number"
                    step="any"
                    value={form.rated_kvar}
                    onChange={(e) => setField('rated_kvar', e.target.value)}
                    className={`${inputClass} vg-num`}
                    style={inputStyle}
                  />
                </div>
              </>
            )}

            {isReactor && (
              <>
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-bold">{t.mobile.assets.detuningFactor} (%)</label>
                  <input
                    type="number"
                    step="any"
                    value={form.detuning_factor_pct}
                    onChange={(e) => setField('detuning_factor_pct', e.target.value)}
                    className={`${inputClass} vg-num`}
                    style={inputStyle}
                    required
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-bold">{t.mobile.assets.inductance} (mH)</label>
                  <input
                    type="number"
                    step="any"
                    value={form.rated_inductance_mh}
                    onChange={(e) => setField('rated_inductance_mh', e.target.value)}
                    className={`${inputClass} vg-num`}
                    style={inputStyle}
                  />
                </div>
              </>
            )}

            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-bold">{t.mobile.assets.ratedTemp} (°C)</label>
              <input
                type="number"
                step="any"
                value={form.rated_temp_c}
                onChange={(e) => setField('rated_temp_c', e.target.value)}
                className={`${inputClass} vg-num`}
                style={inputStyle}
                required
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-bold">{t.mobile.assets.expectedLife} (h)</label>
              <input
                type="number"
                step="any"
                value={form.expected_life_hours}
                onChange={(e) => setField('expected_life_hours', e.target.value)}
                className={`${inputClass} vg-num`}
                style={inputStyle}
                required
              />
            </div>
          </div>
        </div>

        {/* Stress & Aging Limits */}
        <div className="flex flex-col gap-2.5">
          <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-[#005EFF]">
            {t.mobile.assets.stressModelParams}
          </h3>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-bold">{t.mobile.assets.maxOvervoltage}</label>
              <input
                type="number"
                step="0.01"
                value={form.max_overvoltage_ratio}
                onChange={(e) => setField('max_overvoltage_ratio', e.target.value)}
                className={`${inputClass} vg-num`}
                style={inputStyle}
                required
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-bold">{t.mobile.assets.maxOvercurrent}</label>
              <input
                type="number"
                step="0.01"
                value={form.max_overcurrent_ratio}
                onChange={(e) => setField('max_overcurrent_ratio', e.target.value)}
                className={`${inputClass} vg-num`}
                style={inputStyle}
                required
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-bold">{t.mobile.assets.thermalDoubling} (°C)</label>
              <input
                type="number"
                step="any"
                value={form.thermal_doubling_c}
                onChange={(e) => setField('thermal_doubling_c', e.target.value)}
                className={`${inputClass} vg-num`}
                style={inputStyle}
                required
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-bold">{t.mobile.assets.thdLimit} (%)</label>
              <input
                type="number"
                step="any"
                value={form.harmonic_thd_limit_pct}
                onChange={(e) => setField('harmonic_thd_limit_pct', e.target.value)}
                className={`${inputClass} vg-num`}
                style={inputStyle}
                required
              />
            </div>
          </div>
        </div>
      </form>
    </MobileModal>
  );
}
