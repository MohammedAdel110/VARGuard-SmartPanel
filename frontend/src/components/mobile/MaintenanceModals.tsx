import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertCircle, CalendarCog, CheckCircle2, ClipboardCheck, Loader2 } from 'lucide-react';
import { ApiError, panelApi } from '../../api/panelApi';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import type { Engineer } from '../../schemas/mobile';
import type { MaintenanceSchedule } from '../../schemas/panel';
import { MobileModal } from './MobileModal';

interface CompleteMaintenanceModalProps {
  open: boolean;
  engineers: Engineer[];
  onClose: () => void;
  onCompleted: () => void;
}

export function CompleteMaintenanceModal({
  open,
  engineers,
  onClose,
  onCompleted,
}: CompleteMaintenanceModalProps) {
  const { t } = useLanguage();
  const { user } = useAuth();

  const activeEngineers = useMemo(
    () => engineers.filter((e) => e.is_active),
    [engineers],
  );
  const [engineerId, setEngineerId] = useState('');
  const [signature, setSignature] = useState('');
  const [maintType, setMaintType] = useState<'ROUTINE' | 'CORRECTIVE'>('ROUTINE');
  const [checkedItems, setCheckedItems] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const preferred = activeEngineers.find((e) => e.id === user?.id) ?? activeEngineers[0];
    setEngineerId(preferred ? String(preferred.id) : '');
    setSignature(preferred ? preferred.full_name : user?.full_name ?? '');
    setMaintType('ROUTINE');
    setCheckedItems([t.mobile.safety.checklistItems[0], t.mobile.safety.checklistItems[1]]);
    setNotes('');
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (activeEngineers.length === 0) {
      if (engineerId !== '') setEngineerId('');
      return;
    }
    const stillValid = activeEngineers.some((e) => String(e.id) === engineerId);
    if (!stillValid) {
      const first = activeEngineers[0];
      setEngineerId(String(first.id));
      setSignature(first.full_name);
    }
  }, [open, activeEngineers, engineerId]);

  const toggleChecklist = (item: string) => {
    setCheckedItems((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item],
    );
  };

  const executeComplete = async (payload: {
    engineer_id: number;
    signature: string;
    maintenance_type: 'ROUTINE' | 'CORRECTIVE';
    notes: string;
    checklist: string[];
  }) => {
    setSubmitting(true);
    setError(null);
    try {
      await panelApi.completeMaintenance(payload);
      onCompleted();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : 'Failed to log maintenance.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const engId = Number(engineerId);
    if (!Number.isInteger(engId) || engId < 1) {
      setError(t.mobile.assets.validationSelectEngineer);
      return;
    }
    const cleanSig = signature.trim();
    if (cleanSig.length < 2) {
      setError(`${t.mobile.assets.signatureLabel}: ${t.mobile.assets.validationMinChars}`);
      return;
    }
    const cleanNotes = notes.trim();
    if (cleanNotes.length < 2) {
      setError(`${t.mobile.assets.notesLabel}: ${t.mobile.assets.validationMinChars}`);
      return;
    }
    void executeComplete({
      engineer_id: engId,
      signature: cleanSig,
      maintenance_type: maintType,
      notes: cleanNotes,
      checklist: checkedItems,
    });
  };

  const inputClass =
    'w-full rounded-xl border px-3 py-2.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#005EFF]/40';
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
      open={open}
      title={t.mobile.safety.completeModalTitle}
      onClose={handleClose}
      dismissDisabled={submitting}
      testId="complete-maintenance-modal"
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
            {t.mobile.common.cancel}
          </button>
          <button
            type="submit"
            form="complete-maintenance-form"
            disabled={submitting || activeEngineers.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-extrabold text-white bg-[#10B981] hover:bg-[#059669] disabled:opacity-50 cursor-pointer transition-colors"
          >
            {submitting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <ClipboardCheck className="w-3.5 h-3.5" />
            )}
            <span>
              {submitting ? t.mobile.safety.submittingBtn : t.mobile.safety.submitMaintenanceBtn}
            </span>
          </button>
        </div>
      }
    >
      <form id="complete-maintenance-form" onSubmit={handleSubmit} className="flex flex-col gap-3.5">
        {error && (
          <div
            role="alert"
            className="rounded-2xl p-3 border border-[#EF4444]/40 bg-[#EF4444]/10 text-xs font-semibold text-[#EF4444] flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {activeEngineers.length === 0 ? (
          <div className="rounded-2xl p-3 border border-[#F59E0B]/40 bg-[#F59E0B]/10 text-xs font-semibold">
            {t.mobile.assets.noActiveEngineers}
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-bold">{t.mobile.assets.signingEngineer}</label>
              <select
                value={engineerId}
                onChange={(e) => {
                  const id = e.target.value;
                  setEngineerId(id);
                  const found = activeEngineers.find((x) => String(x.id) === id);
                  if (found) setSignature(found.full_name);
                }}
                className={inputClass}
                style={inputStyle}
                required
              >
                <option value="">{t.mobile.assets.selectEngineer}</option>
                {activeEngineers.map((eng) => (
                  <option key={eng.id} value={eng.id}>
                    {eng.full_name} ({eng.biometric_id})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-bold">{t.mobile.assets.signatureLabel}</label>
                <input
                  type="text"
                  dir="auto"
                  value={signature}
                  onChange={(e) => setSignature(e.target.value)}
                  placeholder={t.mobile.assets.signaturePlaceholder}
                  className={inputClass}
                  style={inputStyle}
                  required
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-bold">{t.mobile.safety.maintenanceType}</label>
                <select
                  value={maintType}
                  onChange={(e) => setMaintType(e.target.value as 'ROUTINE' | 'CORRECTIVE')}
                  className={inputClass}
                  style={inputStyle}
                >
                  <option value="ROUTINE">{t.mobile.safety.typeRoutine}</option>
                  <option value="CORRECTIVE">{t.mobile.safety.typeCorrective}</option>
                </select>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-bold">{t.mobile.safety.checklistLabel}</span>
              <div className="flex flex-col gap-1.5">
                {t.mobile.safety.checklistItems.map((item) => {
                  const checked = checkedItems.includes(item);
                  return (
                    <label
                      key={item}
                      className="rounded-xl px-3 py-2 border flex items-center gap-2.5 text-xs cursor-pointer select-none"
                      style={{
                        backgroundColor: checked
                          ? 'rgba(16, 185, 129, 0.08)'
                          : 'var(--vg-surface-subtle)',
                        borderColor: checked ? 'rgba(16, 185, 129, 0.35)' : 'var(--vg-border)',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleChecklist(item)}
                        className="w-4 h-4 accent-[#10B981] shrink-0"
                      />
                      <span className="font-medium leading-snug">{item}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-bold">{t.mobile.assets.notesLabel}</label>
              <textarea
                rows={3}
                dir="auto"
                value={notes}
                onChange={(e) => {
                  setNotes(e.target.value);
                  if (error) setError(null);
                }}
                placeholder={t.mobile.safety.maintenanceNotesPlaceholder}
                className={inputClass}
                style={inputStyle}
                required
              />
            </div>
          </>
        )}
      </form>
    </MobileModal>
  );
}

interface ScheduleConfigModalProps {
  open: boolean;
  schedule: MaintenanceSchedule;
  onClose: () => void;
  onSaved: () => void;
}

export function ScheduleConfigModal({
  open,
  schedule,
  onClose,
  onSaved,
}: ScheduleConfigModalProps) {
  const { t } = useLanguage();

  const [days, setDays] = useState(String(schedule.interval_days));
  const [hours, setHours] = useState(String(schedule.interval_operating_hours));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setDays(String(schedule.interval_days));
    setHours(String(schedule.interval_operating_hours));
    setError(null);
  }, [open, schedule.interval_days, schedule.interval_operating_hours]);

  const executeUpdate = async (payload: {
    interval_days: number;
    interval_operating_hours: number;
  }) => {
    setSubmitting(true);
    setError(null);
    try {
      await panelApi.updateMaintenanceSchedule(payload);
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : 'Failed to update schedule.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const d = Number(days);
    const h = Number(hours);
    if (!Number.isInteger(d) || d < 1 || d > 1825) {
      setError(`${t.mobile.safety.scheduleIntervalDays}: ${t.mobile.assets.validationRange} (1–1825)`);
      return;
    }
    if (!Number.isFinite(h) || h <= 0 || h > 50000) {
      setError(`${t.mobile.safety.scheduleIntervalHours}: ${t.mobile.assets.validationRange} (1–50000)`);
      return;
    }
    void executeUpdate({ interval_days: d, interval_operating_hours: h });
  };

  const inputClass =
    'w-full rounded-xl border px-3 py-2.5 text-sm vg-num font-bold focus:outline-none focus:ring-2 focus:ring-[#005EFF]/40';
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
      open={open}
      title={t.mobile.safety.scheduleModalTitle}
      onClose={handleClose}
      dismissDisabled={submitting}
      testId="schedule-config-modal"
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
            {t.mobile.common.cancel}
          </button>
          <button
            type="submit"
            form="schedule-config-form"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-xs font-extrabold text-white bg-[#005EFF] hover:bg-[#004ED6] disabled:opacity-60 cursor-pointer transition-colors"
          >
            {submitting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <CalendarCog className="w-3.5 h-3.5" />
            )}
            <span>{submitting ? t.mobile.assets.saving : t.mobile.safety.saveScheduleBtn}</span>
          </button>
        </div>
      }
    >
      <form id="schedule-config-form" onSubmit={handleSubmit} className="flex flex-col gap-3.5">
        {error && (
          <div
            role="alert"
            className="rounded-2xl p-3 border border-[#EF4444]/40 bg-[#EF4444]/10 text-xs font-semibold text-[#EF4444] flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex flex-col gap-1">
          <label className="text-xs font-bold">{t.mobile.safety.scheduleIntervalDays}</label>
          <input
            type="number"
            min={1}
            max={1825}
            step={1}
            value={days}
            onChange={(e) => {
              setDays(e.target.value);
              if (error) setError(null);
            }}
            className={inputClass}
            style={inputStyle}
            required
          />
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-xs font-bold">{t.mobile.safety.scheduleIntervalHours}</label>
          <input
            type="number"
            min={1}
            max={50000}
            step="any"
            value={hours}
            onChange={(e) => {
              setHours(e.target.value);
              if (error) setError(null);
            }}
            className={inputClass}
            style={inputStyle}
            required
          />
        </div>

        <div className="rounded-xl p-3 border flex items-center gap-2 text-[11px]" style={{ backgroundColor: 'var(--vg-surface-subtle)', borderColor: 'var(--vg-border)', color: 'var(--vg-text-muted)' }}>
          <CheckCircle2 className="w-4 h-4 text-[#00B8E6] shrink-0" />
          <span>{t.maintenance.cycleProgress}</span>
        </div>
      </form>
    </MobileModal>
  );
}
