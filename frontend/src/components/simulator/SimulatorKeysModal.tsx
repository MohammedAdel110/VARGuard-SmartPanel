import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { ApiError } from '../../api/panelApi';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { MobileModal } from '../mobile/MobileModal';

interface SimulatorKeysModalProps {
  open: boolean;
  notice: string | null;
  onClose: () => void;
  onAuthReady?: () => void;
}

export function SimulatorKeysModal({
  open,
  notice,
  onClose,
  onAuthReady,
}: SimulatorKeysModalProps) {
  const { t } = useLanguage();
  const {
    user,
    isAdminOrAbove,
    login,
    logout,
    hardwareKey,
    isHardwareUnlocked,
    setHardwareKey,
    clearHardwareKey,
  } = useAuth();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [hwInput, setHwInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showHw, setShowHw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setHwInput(hardwareKey ?? '');
      setIdentifier('');
      setPassword('');
      setShowPassword(false);
      setShowHw(false);
      setError(null);
    }
  }, [open, hardwareKey]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);

    const cleanHw = hwInput.trim();
    const wantsLogin = identifier.trim().length > 0 || password.length > 0;

    setBusy(true);
    try {
      setHardwareKey(cleanHw || null);
      if (wantsLogin) {
        if (!identifier.trim() || !password) {
          setError(t.mobile.login.missingFieldsError);
          setBusy(false);
          return;
        }
        await login(identifier.trim(), password);
      }
      onClose();
      onAuthReady?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : t.mobile.login.invalidCredentialsError);
    } finally {
      setBusy(false);
    }
  };

  return (
    <MobileModal
      open={open}
      title={t.simulator.keysModal.title}
      subtitle={t.simulator.keysModal.subtitle}
      onClose={() => !busy && onClose()}
      dismissDisabled={busy}
      testId="sim-keys-modal"
      footer={
        <div className="flex items-center justify-between gap-2.5 flex-wrap">
          {user || isHardwareUnlocked ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                logout();
                clearHardwareKey();
                onClose();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold border border-[#EF4444]/40 text-[#EF4444] bg-[#EF4444]/10 hover:bg-[#EF4444]/15 transition-colors cursor-pointer disabled:opacity-50"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{t.simulator.keysModal.clearAllBtn}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="rounded-xl px-4 py-2 text-xs font-bold border transition-colors cursor-pointer disabled:opacity-50"
              style={{
                backgroundColor: 'var(--vg-surface)',
                borderColor: 'var(--vg-border)',
                color: 'var(--vg-text-secondary)',
              }}
            >
              {t.simulator.keysModal.cancelBtn}
            </button>
          )}

          <button
            type="submit"
            form="sim-keys-form"
            disabled={busy}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl px-5 py-2 text-xs font-bold text-white bg-[#005EFF] hover:bg-[#004ED6] disabled:opacity-60 transition-colors cursor-pointer"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <KeyRound className="w-3.5 h-3.5" />}
            <span>{t.simulator.keysModal.saveKeysBtn}</span>
          </button>
        </div>
      }
    >
      <form id="sim-keys-form" onSubmit={handleSubmit} className="flex flex-col gap-4">
        {notice && (
          <div
            role="alert"
            className="rounded-2xl p-3 border flex items-start gap-2.5 text-xs"
            style={{
              backgroundColor: 'rgba(245, 158, 11, 0.12)',
              borderColor: 'rgba(245, 158, 11, 0.45)',
              color: 'var(--vg-text)',
            }}
          >
            <ShieldAlert className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" />
            <span className="leading-relaxed">{notice}</span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-2xl p-3 border border-[#EF4444]/40 bg-[#EF4444]/10 text-xs font-semibold text-[#EF4444] flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Current Status Badges */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div
            className="rounded-xl p-2.5 border flex items-center gap-2 text-xs font-semibold"
            style={{
              backgroundColor: isAdminOrAbove ? 'rgba(16, 185, 129, 0.1)' : 'var(--vg-surface-subtle)',
              borderColor: isAdminOrAbove ? 'rgba(16, 185, 129, 0.35)' : 'var(--vg-border)',
            }}
          >
            {isAdminOrAbove ? (
              <ShieldCheck className="w-4 h-4 text-[#10B981] shrink-0" />
            ) : (
              <Lock className="w-4 h-4 text-[var(--vg-text-muted)] shrink-0" />
            )}
            <span className="truncate">
              {isAdminOrAbove && user
                ? `${user.biometric_id} (${user.role})`
                : t.simulator.keysModal.adminUnset}
            </span>
          </div>

          <div
            className="rounded-xl p-2.5 border flex items-center gap-2 text-xs font-semibold"
            style={{
              backgroundColor: isHardwareUnlocked
                ? 'rgba(0, 184, 230, 0.1)'
                : 'var(--vg-surface-subtle)',
              borderColor: isHardwareUnlocked ? 'rgba(0, 184, 230, 0.35)' : 'var(--vg-border)',
            }}
          >
            {isHardwareUnlocked ? (
              <ShieldCheck className="w-4 h-4 text-[#00B8E6] shrink-0" />
            ) : (
              <Lock className="w-4 h-4 text-[var(--vg-text-muted)] shrink-0" />
            )}
            <span>
              {isHardwareUnlocked
                ? t.simulator.keysModal.hardwareActive
                : t.simulator.keysModal.hardwareUnset}
            </span>
          </div>
        </div>

        {/* Admin JWT Sign-in (for PATCH /api/v1/simulator/settings) */}
        <div
          className="rounded-2xl p-3.5 border flex flex-col gap-2.5"
          style={{ backgroundColor: 'var(--vg-surface-subtle)', borderColor: 'var(--vg-border)' }}
        >
          <div className="flex items-center gap-1.5 text-xs font-extrabold">
            <LogIn className="w-3.5 h-3.5 text-[#005EFF]" />
            <span>{t.simulator.keysModal.adminKeyLabel}</span>
          </div>
          <p className="text-[11px]" style={{ color: 'var(--vg-text-muted)' }}>
            {t.simulator.keysModal.adminKeyHint}
          </p>

          <input
            type="text"
            dir="ltr"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder={t.simulator.keysModal.adminKeyPlaceholder}
            autoComplete="username"
            className="w-full rounded-xl border px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#005EFF]/40"
            style={{
              backgroundColor: 'var(--vg-surface)',
              borderColor: 'var(--vg-border-strong)',
              color: 'var(--vg-text)',
            }}
          />

          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              dir="ltr"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t.mobile.login.passwordPlaceholder}
              autoComplete="current-password"
              className="w-full rounded-xl border px-3 py-2 pe-10 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#005EFF]/40"
              style={{
                backgroundColor: 'var(--vg-surface)',
                borderColor: 'var(--vg-border-strong)',
                color: 'var(--vg-text)',
              }}
            />
            <button
              type="button"
              onClick={() => setShowPassword((s) => !s)}
              className="absolute inset-y-0 end-0 px-3 flex items-center text-[var(--vg-text-muted)] cursor-pointer"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Optional Edge Hardware Key Input */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="vg-sim-hw-key" className="text-xs font-bold">
            {t.simulator.keysModal.hardwareKeyLabel}
          </label>
          <div className="relative">
            <input
              id="vg-sim-hw-key"
              type={showHw ? 'text' : 'password'}
              value={hwInput}
              onChange={(e) => setHwInput(e.target.value)}
              placeholder={t.simulator.keysModal.hardwareKeyPlaceholder}
              autoComplete="off"
              spellCheck={false}
              dir="ltr"
              className="w-full rounded-xl border px-3.5 py-2.5 pe-10 text-sm vg-num focus:outline-none focus:ring-2 focus:ring-[#005EFF]/40"
              style={{
                backgroundColor: 'var(--vg-surface-subtle)',
                borderColor: 'var(--vg-border-strong)',
                color: 'var(--vg-text)',
              }}
            />
            <button
              type="button"
              onClick={() => setShowHw((s) => !s)}
              aria-label={showHw ? 'Hide hardware key' : 'Show hardware key'}
              className="absolute inset-y-0 end-0 px-3 flex items-center text-[var(--vg-text-muted)] cursor-pointer"
            >
              {showHw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          <p className="text-[11px]" style={{ color: 'var(--vg-text-muted)' }}>
            {t.simulator.keysModal.hardwareKeyHint}
          </p>
        </div>

        <p className="text-[11px] leading-relaxed" style={{ color: 'var(--vg-text-muted)' }}>
          {t.simulator.keysModal.sessionStorageNote}
        </p>
      </form>
    </MobileModal>
  );
}
