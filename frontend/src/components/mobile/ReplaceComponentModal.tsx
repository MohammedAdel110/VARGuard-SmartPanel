import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertCircle, AlertTriangle, Loader2, RotateCcw } from 'lucide-react';
import { ApiError, panelApi } from '../../api/panelApi';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import type { Engineer } from '../../schemas/mobile';
import type { PanelComponent } from '../../schemas/panel';
import { MobileModal } from './MobileModal';

interface ReplaceComponentModalProps {
  component: PanelComponent | null;
  engineers: Engineer[];
  onClose: () => void;
  onReplaced: (updated: PanelComponent) => void;
}

export function ReplaceComponentModal({
  component,
  engineers,
  onClose,
  onReplaced,
}: ReplaceComponentModalProps) {
  const { t } = useLanguage();
  const { user } = useAuth();

  const activeEngineers = useMemo(
    () => engineers.filter((e) => e.is_active),
    [engineers],
  );

  const [engineerId, setEngineerId] = useState<string>('');
  const [signature, setSignature] = useState<string>('');
  const [newUnitSpec, setNewUnitSpec] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [confirmed, setConfirmed] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!component) return;
    const preferred = activeEngineers.find((e) => e.id === user?.id) ?? activeEngineers[0];
    setEngineerId(preferred ? String(preferred.id) : '');
    setSignature(preferred ? preferred.full_name : user?.full_name ?? '');
    setNewUnitSpec('');
    setNotes('');
    setConfirmed(false);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [component]);

  useEffect(() => {
    if (!component) return;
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
  }, [component, activeEngineers, engineerId]);

  if (!component) return null;

  const handleEngineerChange = (idStr: string) => {
    setEngineerId(idStr);
    const chosen = activeEngineers.find((e) => String(e.id) === idStr);
    if (chosen) {
      setSignature(chosen.full_name);
    }
    if (error) setError(null);
  };

  const executeReplace = async (payload: { engineer_id: number; signature: string; notes: string }) => {
    setSubmitting(true);
    setError(null);
    try {
      const updated = await panelApi.replaceComponent(component.id, payload);
      onReplaced(updated);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : 'Failed to log component replacement.');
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

    const specPrefix = newUnitSpec.trim() ? `[Unit: ${newUnitSpec.trim()}] ` : '';
    const rawNotes = notes.trim();
    const combinedNotes = `${specPrefix}${rawNotes || 'Replaced with factory-new rated unit.'}`.trim();
    if (combinedNotes.length < 2) {
      setError(`${t.mobile.assets.notesLabel}: ${t.mobile.assets.validationMinChars}`);
      return;
    }

    if (!confirmed) {
      setError(t.mobile.assets.validationConfirmCheck);
      return;
    }

    void executeReplace({
      engineer_id: engId,
      signature: cleanSig,
      notes: combinedNotes.slice(0, 500),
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
      open={Boolean(component)}
      title={t.mobile.assets.replaceModalTitle}
      subtitle={`${component.code} • SoH ${component.soh_percent.toFixed(1)}%`}
      onClose={handleClose}
      dismissDisabled={submitting}
      testId="replace-component-modal"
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
            form="replace-component-form"
            disabled={submitting || activeEngineers.length === 0 || !confirmed}
            className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-extrabold text-white bg-[#10B981] hover:bg-[#059669] disabled:opacity-50 cursor-pointer transition-colors"
          >
            {submitting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RotateCcw className="w-3.5 h-3.5" />
            )}
            <span>{submitting ? t.mobile.assets.replacing : t.mobile.assets.confirmReplaceBtn}</span>
          </button>
        </div>
      }
    >
      <form id="replace-component-form" onSubmit={handleSubmit} className="flex flex-col gap-3.5">
        {/* Reset Warning Banner */}
        <div
          className="rounded-2xl p-3.5 border flex items-start gap-2.5"
          style={{
            backgroundColor: 'rgba(245, 158, 11, 0.12)',
            borderColor: 'rgba(245, 158, 11, 0.45)',
          }}
        >
          <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" />
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-[#F59E0B]">
              {t.mobile.assets.replaceWarningTitle}
            </div>
            <p className="text-[11px] mt-0.5 leading-relaxed" style={{ color: 'var(--vg-text-secondary)' }}>
              {t.mobile.assets.replaceWarningBody}
            </p>
          </div>
        </div>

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
                onChange={(e) => handleEngineerChange(e.target.value)}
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
              <label className="text-[11px] font-bold">
                {t.mobile.assets.newUnitSpecLabel}{' '}
                <span style={{ color: 'var(--vg-text-muted)' }}>({t.mobile.common.optional})</span>
              </label>
              <input
                type="text"
                dir="auto"
                value={newUnitSpec}
                onChange={(e) => setNewUnitSpec(e.target.value)}
                placeholder={t.mobile.assets.newUnitSpecPlaceholder}
                className={inputClass}
                style={inputStyle}
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-bold">{t.mobile.assets.notesLabel}</label>
              <textarea
                rows={3}
                dir="auto"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={t.mobile.assets.notesPlaceholder}
                className={inputClass}
                style={inputStyle}
              />
            </div>

            <label
              className="rounded-2xl p-3 border flex items-start gap-2.5 cursor-pointer select-none"
              style={{
                backgroundColor: confirmed ? 'rgba(16, 185, 129, 0.1)' : 'var(--vg-surface-subtle)',
                borderColor: confirmed ? 'rgba(16, 185, 129, 0.45)' : 'var(--vg-border)',
              }}
            >
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => {
                  setConfirmed(e.target.checked);
                  if (error) setError(null);
                }}
                className="mt-0.5 w-4 h-4 accent-[#10B981] shrink-0"
              />
              <span className="text-xs font-semibold leading-snug">
                {t.mobile.assets.confirmReplaceCheck}
              </span>
            </label>
          </>
        )}
      </form>
    </MobileModal>
  );
}
