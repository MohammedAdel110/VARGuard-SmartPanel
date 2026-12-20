import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, Eye, EyeOff, Loader2, Save, UserPlus } from 'lucide-react';
import {
  ApiError,
  panelApi,
  type EngineerCreatePayload,
  type EngineerUpdatePayload,
} from '../../api/panelApi';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import type { Engineer, UserRole } from '../../schemas/mobile';
import { MobileModal } from './MobileModal';

interface EngineerFormModalProps {
  open: boolean;
  engineer: Engineer | null;
  onClose: () => void;
  onSaved: (eng: Engineer, isNew: boolean) => void;
}

const DEFAULT_TEAMS = ['Team A', 'Team B', 'Core Operations'];

export function EngineerFormModal({ open, engineer, onClose, onSaved }: EngineerFormModalProps) {
  const { t } = useLanguage();
  const { isSuperAdmin } = useAuth();

  const isEdit = Boolean(engineer);

  const [biometricId, setBiometricId] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<UserRole>('ENGINEER');
  const [team, setTeam] = useState('Team A');
  const [department, setDepartment] = useState('Electrical Maintenance');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (engineer) {
      setBiometricId(engineer.biometric_id);
      setFullName(engineer.full_name);
      setRole(engineer.role);
      setTeam(engineer.team || 'Team A');
      setDepartment(engineer.department);
      setEmail(engineer.email ?? '');
      setPhone(engineer.phone ?? '');
      setPassword('');
      setIsActive(engineer.is_active);
    } else {
      setBiometricId('');
      setFullName('');
      setRole('ENGINEER');
      setTeam('Team A');
      setDepartment('Electrical Maintenance');
      setEmail('');
      setPhone('');
      setPassword('');
      setIsActive(true);
    }
    setShowPassword(false);
    setError(null);
  }, [open, engineer]);

  const allowedRoles: UserRole[] = isSuperAdmin
    ? ['ENGINEER', 'ADMIN', 'SUPER_ADMIN']
    : ['ENGINEER'];

  const executeSave = async (
    payload: EngineerCreatePayload | EngineerUpdatePayload,
    editId: number | null,
  ) => {
    setSubmitting(true);
    setError(null);
    try {
      const saved = editId
        ? await panelApi.updateEngineer(editId, payload as EngineerUpdatePayload)
        : await panelApi.createEngineer(payload as EngineerCreatePayload);
      onSaved(saved, !editId);
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setError(err.detail || t.mobile.auth.permissionDenied);
      } else if (err instanceof ApiError && err.status === 409) {
        const lower = err.detail.toLowerCase();
        if (lower.includes('biometric') || lower.includes('email')) {
          setError(t.mobile.engineers.duplicateBiometricError);
        } else if (lower.includes('super_admin') || lower.includes('admin')) {
          setError(t.mobile.engineers.lastAdminError);
        } else {
          setError(err.detail);
        }
      } else {
        setError(err instanceof ApiError ? err.detail : 'Unable to save account.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const cleanBio = biometricId.trim();
    const cleanName = fullName.trim();
    const cleanTeam = team.trim();
    const cleanDept = department.trim();

    if (cleanBio.length < 2) {
      setError(`${t.mobile.engineers.biometricId}: ${t.mobile.assets.validationMinChars}`);
      return;
    }
    if (cleanName.length < 2) {
      setError(`${t.mobile.engineers.fullName}: ${t.mobile.assets.validationMinChars}`);
      return;
    }
    if (cleanTeam.length < 2) {
      setError(`${t.mobile.engineers.team}: ${t.mobile.assets.validationMinChars}`);
      return;
    }
    if (cleanDept.length < 2) {
      setError(`${t.mobile.engineers.department}: ${t.mobile.assets.validationMinChars}`);
      return;
    }

    if (!isEdit && password.trim().length < 6) {
      setError(t.mobile.engineers.passwordMinHint);
      return;
    }
    if (isEdit && password.length > 0 && password.trim().length < 6) {
      setError(t.mobile.engineers.passwordMinHint);
      return;
    }

    const cleanEmail = email.trim() || null;
    const cleanPhone = phone.trim() || null;
    const effectiveRole: UserRole = isSuperAdmin ? role : 'ENGINEER';

    if (engineer) {
      const updatePayload: EngineerUpdatePayload = {
        biometric_id: cleanBio,
        full_name: cleanName,
        role: effectiveRole,
        team: cleanTeam,
        department: cleanDept,
        email: cleanEmail,
        phone: cleanPhone,
        is_active: isActive,
      };
      if (password.trim().length >= 6) {
        updatePayload.password = password;
      }
      void executeSave(updatePayload, engineer.id);
    } else {
      const createPayload: EngineerCreatePayload = {
        biometric_id: cleanBio,
        full_name: cleanName,
        role: effectiveRole,
        team: cleanTeam,
        department: cleanDept,
        email: cleanEmail,
        phone: cleanPhone,
        password,
        is_active: isActive,
      };
      void executeSave(createPayload, null);
    }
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
      title={isEdit ? t.mobile.engineers.editModalTitle : t.mobile.engineers.createModalTitle}
      subtitle={engineer ? `${engineer.biometric_id}` : undefined}
      onClose={handleClose}
      dismissDisabled={submitting}
      testId="engineer-form-modal"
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
            form="engineer-form"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-xs font-extrabold text-white bg-[#005EFF] hover:bg-[#004ED6] disabled:opacity-60 cursor-pointer transition-colors"
          >
            {submitting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : isEdit ? (
              <Save className="w-3.5 h-3.5" />
            ) : (
              <UserPlus className="w-3.5 h-3.5" />
            )}
            <span>
              {submitting
                ? t.mobile.engineers.savingBtn
                : isEdit
                  ? t.mobile.engineers.saveBtn
                  : t.mobile.engineers.createBtn}
            </span>
          </button>
        </div>
      }
    >
      <form id="engineer-form" onSubmit={handleSubmit} className="flex flex-col gap-3">
        {error && (
          <div
            role="alert"
            className="rounded-2xl p-3 border border-[#EF4444]/40 bg-[#EF4444]/10 text-xs font-semibold text-[#EF4444] flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-bold">{t.mobile.engineers.biometricId}</label>
            <input
              type="text"
              dir="ltr"
              value={biometricId}
              onChange={(e) => {
                setBiometricId(e.target.value);
                if (error) setError(null);
              }}
              placeholder="BIO-1005"
              className={`${inputClass} vg-num`}
              style={inputStyle}
              required
            />
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-bold">{t.mobile.engineers.fullName}</label>
            <input
              type="text"
              dir="auto"
              value={fullName}
              onChange={(e) => {
                setFullName(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Eng. Karim Mansour"
              className={inputClass}
              style={inputStyle}
              required
            />
          </div>
        </div>

        {/* Role & Team Selectors */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-bold">{t.mobile.engineers.role}</label>
            <select
              value={isSuperAdmin ? role : 'ENGINEER'}
              onChange={(e) => setRole(e.target.value as UserRole)}
              disabled={!isSuperAdmin}
              data-testid="engineer-role-select"
              className={`${inputClass} disabled:opacity-75`}
              style={inputStyle}
            >
              {allowedRoles.map((r) => (
                <option key={r} value={r}>
                  {t.mobile.roles[r]}
                </option>
              ))}
            </select>
            {!isSuperAdmin && (
              <span className="text-[10px]" style={{ color: 'var(--vg-text-muted)' }}>
                {t.mobile.engineers.adminRoleRestrictedHint}
              </span>
            )}
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-bold">{t.mobile.engineers.team}</label>
            <input
              type="text"
              list="varguard-team-options"
              value={team}
              onChange={(e) => setTeam(e.target.value)}
              placeholder="Team A"
              data-testid="engineer-team-input"
              className={inputClass}
              style={inputStyle}
              required
            />
            <datalist id="varguard-team-options">
              {DEFAULT_TEAMS.map((tm) => (
                <option key={tm} value={tm} />
              ))}
            </datalist>
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-bold">{t.mobile.engineers.department}</label>
          <input
            type="text"
            dir="auto"
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            className={inputClass}
            style={inputStyle}
            required
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-bold">
              {t.mobile.engineers.email}{' '}
              <span style={{ color: 'var(--vg-text-muted)' }}>({t.mobile.common.optional})</span>
            </label>
            <input
              type="email"
              dir="ltr"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="engineer@varguard.local"
              className={inputClass}
              style={inputStyle}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-bold">
              {t.mobile.engineers.phone}{' '}
              <span style={{ color: 'var(--vg-text-muted)' }}>({t.mobile.common.optional})</span>
            </label>
            <input
              type="tel"
              dir="ltr"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+20 10..."
              className={`${inputClass} vg-num`}
              style={inputStyle}
            />
          </div>
        </div>

        {/* Password Field (Required on Create, Optional Reset on Edit) */}
        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-bold">
            {isEdit ? t.mobile.engineers.resetPasswordOptional : t.mobile.engineers.initialPassword}{' '}
            {isEdit && (
              <span style={{ color: 'var(--vg-text-muted)' }}>({t.mobile.common.optional})</span>
            )}
          </label>
          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              dir="ltr"
              autoComplete="new-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (error) setError(null);
              }}
              placeholder={t.mobile.engineers.passwordPlaceholder}
              data-testid="engineer-password-input"
              className={`${inputClass} pe-10`}
              style={inputStyle}
              required={!isEdit}
              minLength={isEdit ? undefined : 6}
            />
            <button
              type="button"
              onClick={() => setShowPassword((s) => !s)}
              className="absolute inset-y-0 end-0 px-3 flex items-center cursor-pointer"
              style={{ color: 'var(--vg-text-muted)' }}
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <label
          className="rounded-xl p-3 border flex items-center justify-between gap-2 cursor-pointer mt-1"
          style={{ backgroundColor: 'var(--vg-surface-subtle)', borderColor: 'var(--vg-border)' }}
        >
          <span className="text-xs font-bold">{t.mobile.engineers.activeToggle}</span>
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
            className="w-4 h-4 accent-[#10B981]"
          />
        </label>
      </form>
    </MobileModal>
  );
}
