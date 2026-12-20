import {
  DoorClosed,
  DoorOpen,
  Fingerprint,
  RefreshCw,
  ShieldAlert,
  Timer,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import type { SimulatorAuthMethod } from '../../api/panelApi';
import type { BiometricRosterItem } from '../../schemas/mobile';

interface AccessControlSimCardProps {
  engineers: BiometricRosterItem[];
  loadingEngineers: boolean;
  onReloadEngineers: () => void;
  selectedBiometricId: string;
  onSelectBiometricId: (bioId: string) => void;
  authMethod: SimulatorAuthMethod;
  onSelectAuthMethod: (method: SimulatorAuthMethod) => void;
  unknownBiometricId: string;
  onChangeUnknownBiometricId: (val: string) => void;
  doorAjarThresholdSeconds: number;
  busy: boolean;
  onAuthorizedOpen: () => void;
  onCloseDoor: () => void;
  onUnauthorizedAttempt: () => void;
  onSetDoorAjarThreshold: (seconds: number) => void;
}

const AUTH_METHODS: SimulatorAuthMethod[] = ['FINGERPRINT', 'FACE', 'PIN', 'RFID', 'MANUAL_SIM'];

export function AccessControlSimCard({
  engineers,
  loadingEngineers,
  onReloadEngineers,
  selectedBiometricId,
  onSelectBiometricId,
  authMethod,
  onSelectAuthMethod,
  unknownBiometricId,
  onChangeUnknownBiometricId,
  doorAjarThresholdSeconds,
  busy,
  onAuthorizedOpen,
  onCloseDoor,
  onUnauthorizedAttempt,
  onSetDoorAjarThreshold,
}: AccessControlSimCardProps) {
  const { t } = useLanguage();
  const activeEngineers = engineers.filter((e) => e.is_active);

  return (
    <section
      data-testid="sim-access-card"
      className="vg-card rounded-2xl p-4 sm:p-5 flex flex-col gap-4"
    >
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-[#00B8E6]/14 text-[#00B8E6] flex items-center justify-center shrink-0">
          <Fingerprint className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <h2 className="text-base font-extrabold tracking-tight">{t.simulator.access.title}</h2>
          <p className="text-xs mt-0.5 leading-relaxed" style={{ color: 'var(--vg-text-muted)' }}>
            {t.simulator.access.subtitle}
          </p>
        </div>
      </div>

      {/* Enrolled Engineer Selector + Auth Method */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div className="sm:col-span-2 flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="sim-engineer-select" className="text-xs font-bold">
              {t.simulator.access.selectEngineer}
            </label>
            <button
              type="button"
              onClick={onReloadEngineers}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-[#005EFF] cursor-pointer hover:underline"
            >
              <RefreshCw className={`w-3 h-3 ${loadingEngineers ? 'animate-spin' : ''}`} />
              <span>{t.simulator.access.reloadEngineers}</span>
            </button>
          </div>
          <select
            id="sim-engineer-select"
            data-testid="sim-engineer-select"
            value={selectedBiometricId}
            onChange={(e) => onSelectBiometricId(e.target.value)}
            disabled={loadingEngineers || activeEngineers.length === 0}
            className="w-full rounded-xl border px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#005EFF]/40"
            style={{
              backgroundColor: 'var(--vg-surface-subtle)',
              borderColor: 'var(--vg-border-strong)',
              color: 'var(--vg-text)',
            }}
          >
            {loadingEngineers ? (
              <option value="">{t.simulator.access.loadingEngineers}</option>
            ) : activeEngineers.length === 0 ? (
              <option value="">{t.simulator.access.noEngineers}</option>
            ) : (
              activeEngineers.map((eng) => (
                <option key={eng.id} value={eng.biometric_id}>
                  {eng.full_name} ({eng.biometric_id})
                </option>
              ))
            )}
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="sim-auth-method" className="text-xs font-bold">
            {t.simulator.access.authMethod}
          </label>
          <select
            id="sim-auth-method"
            value={authMethod}
            onChange={(e) => onSelectAuthMethod(e.target.value as SimulatorAuthMethod)}
            className="w-full rounded-xl border px-3 py-2 text-xs font-bold vg-num focus:outline-none focus:ring-2 focus:ring-[#005EFF]/40"
            style={{
              backgroundColor: 'var(--vg-surface-subtle)',
              borderColor: 'var(--vg-border-strong)',
              color: 'var(--vg-text)',
            }}
          >
            {AUTH_METHODS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Open & Close Action Buttons */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <button
          type="button"
          disabled={busy || !selectedBiometricId}
          onClick={onAuthorizedOpen}
          data-testid="sim-authorized-open-btn"
          className="inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold text-white bg-[#005EFF] hover:bg-[#004ED6] transition-colors cursor-pointer disabled:opacity-50"
        >
          <DoorOpen className="w-4 h-4 shrink-0" />
          <span>{t.simulator.access.authorizedOpenBtn}</span>
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={onCloseDoor}
          data-testid="sim-close-door-btn"
          className="inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold border border-[#10B981]/45 text-[#10B981] bg-[#10B981]/10 hover:bg-[#10B981]/20 transition-colors cursor-pointer disabled:opacity-50"
        >
          <DoorClosed className="w-4 h-4 shrink-0" />
          <span>{t.simulator.access.closeLatchBtn}</span>
        </button>
      </div>

      {/* Unauthorized Biometric Attempt */}
      <div
        className="rounded-xl p-3.5 border flex flex-col gap-2.5"
        style={{
          backgroundColor: 'rgba(239, 68, 68, 0.06)',
          borderColor: 'rgba(239, 68, 68, 0.35)',
        }}
      >
        <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#EF4444]">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{t.simulator.access.unauthorizedSectionTitle}</span>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2">
          <div className="flex-1 flex flex-col gap-1">
            <label htmlFor="sim-unknown-bio-id" className="text-[11px] font-semibold">
              {t.simulator.access.unknownIdLabel}
            </label>
            <input
              id="sim-unknown-bio-id"
              data-testid="sim-unknown-bio-input"
              type="text"
              dir="ltr"
              value={unknownBiometricId}
              onChange={(e) => onChangeUnknownBiometricId(e.target.value)}
              placeholder={t.simulator.access.unknownIdPlaceholder}
              className="w-full rounded-xl border px-3 py-2 text-xs vg-num focus:outline-none focus:ring-2 focus:ring-[#EF4444]/40"
              style={{
                backgroundColor: 'var(--vg-surface)',
                borderColor: 'var(--vg-border-strong)',
                color: 'var(--vg-text)',
              }}
            />
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={onUnauthorizedAttempt}
            data-testid="sim-unauthorized-btn"
            className="shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold text-white bg-[#EF4444] hover:bg-[#DC2626] transition-colors cursor-pointer disabled:opacity-50"
          >
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
            <span>{t.simulator.access.unauthorizedBtn}</span>
          </button>
        </div>

        <p className="text-[11px]" style={{ color: 'var(--vg-text-muted)' }}>
          {t.simulator.access.unauthorizedZeroAttribNote}
        </p>
      </div>

      {/* Fast Door-Ajar Demo Helper */}
      <div
        className="rounded-xl p-3.5 border flex flex-col gap-2.5"
        style={{
          backgroundColor: 'var(--vg-surface-subtle)',
          borderColor: 'var(--vg-border)',
        }}
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 text-xs font-extrabold">
            <Timer className="w-4 h-4 text-[#F59E0B] shrink-0" />
            <span>{t.simulator.access.doorAjarHelperTitle}</span>
          </div>
          <span
            className="vg-num text-[11px] font-bold px-2 py-0.5 rounded-md border"
            style={{
              backgroundColor:
                doorAjarThresholdSeconds <= 30
                  ? 'rgba(245, 158, 11, 0.14)'
                  : 'var(--vg-surface)',
              borderColor:
                doorAjarThresholdSeconds <= 30
                  ? 'rgba(245, 158, 11, 0.45)'
                  : 'var(--vg-border)',
              color: doorAjarThresholdSeconds <= 30 ? '#F59E0B' : 'var(--vg-text)',
            }}
            data-testid="sim-door-ajar-threshold"
          >
            {t.simulator.access.doorAjarCurrentThreshold}: {doorAjarThresholdSeconds}s
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            disabled={busy}
            onClick={() => onSetDoorAjarThreshold(10)}
            data-testid="sim-door-ajar-10s-btn"
            className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold border border-[#F59E0B]/50 text-[#F59E0B] bg-[#F59E0B]/12 hover:bg-[#F59E0B]/20 transition-colors cursor-pointer disabled:opacity-50"
          >
            <span>{t.simulator.access.setDemo10sBtn}</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => onSetDoorAjarThreshold(300)}
            data-testid="sim-door-ajar-300s-btn"
            className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold border transition-colors cursor-pointer hover:bg-[var(--vg-surface-hover)] disabled:opacity-50"
            style={{
              backgroundColor: 'var(--vg-surface)',
              borderColor: 'var(--vg-border-strong)',
            }}
          >
            <span>{t.simulator.access.restore300sBtn}</span>
          </button>
        </div>

        <p className="text-[11px]" style={{ color: 'var(--vg-text-muted)' }}>
          {t.simulator.access.doorAjarCountdownHint}
        </p>
      </div>
    </section>
  );
}
