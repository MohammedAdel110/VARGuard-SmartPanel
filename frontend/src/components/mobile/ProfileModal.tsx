import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Phone,
  Save,
  Server,
  Settings,
  Shield,
  Upload,
} from 'lucide-react';
import { ApiError, panelApi } from '../../api/panelApi';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { getSavedServerUrl } from '../../utils/serverUrl';
import { EngineerAvatar } from '../EngineerAvatar';
import { MobileModal } from './MobileModal';

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

interface ProfileModalProps {
  open: boolean;
  onClose: () => void;
  onProfileUpdated?: () => void;
  onOpenServerSettings?: () => void;
}

export function getRoleBadgeStyle(role: string) {
  if (role === 'SUPER_ADMIN') {
    return { bg: 'rgba(139, 92, 246, 0.16)', border: 'rgba(139, 92, 246, 0.45)', color: '#A78BFA' };
  }
  if (role === 'ADMIN') {
    return { bg: 'rgba(0, 94, 255, 0.14)', border: 'rgba(0, 94, 255, 0.45)', color: '#005EFF' };
  }
  return { bg: 'rgba(16, 185, 129, 0.14)', border: 'rgba(16, 185, 129, 0.4)', color: '#10B981' };
}

export function ProfileModal({
  open,
  onClose,
  onProfileUpdated,
  onOpenServerSettings,
}: ProfileModalProps) {
  const { t, lang } = useLanguage();
  const { user, updateCurrentUser, updateToken, logout } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Photo state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);

  // Phone state
  const [phone, setPhone] = useState('');
  const [phoneBusy, setPhoneBusy] = useState(false);

  // Password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);

  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!open || !user) return;
    setPhone(user.phone ?? '');
    setSelectedFile(null);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setShowPasswords(false);
    setBanner(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, [open, user]);

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [selectedFile]);

  if (!user) return null;

  const isBusy = photoBusy || phoneBusy || pwBusy;
  const roleStyle = getRoleBadgeStyle(user.role);
  const roleLabel =
    t.mobile.roles[user.role as keyof typeof t.mobile.roles] ?? user.role;

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    setBanner(null);
    const file = e.target.files?.[0] ?? null;
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      setSelectedFile(null);
      setBanner({ type: 'err', text: t.mobile.engineers.photoInvalidType });
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setSelectedFile(null);
      setBanner({ type: 'err', text: t.mobile.engineers.photoTooLarge });
      return;
    }
    setSelectedFile(file);
  };

  const handleUploadPhoto = async () => {
    if (!selectedFile || photoBusy) return;
    setPhotoBusy(true);
    setBanner(null);
    try {
      const updated = await panelApi.uploadMyPhoto(selectedFile);
      updateCurrentUser(updated);
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setBanner({ type: 'ok', text: t.mobile.profile.photoSavedSuccess });
      onProfileUpdated?.();
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? err.detail : 'Failed to upload profile photo.',
      });
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleSavePhone = async (e: FormEvent) => {
    e.preventDefault();
    if (phoneBusy) return;
    setPhoneBusy(true);
    setBanner(null);
    try {
      const updated = await panelApi.updateMyProfile({ phone: phone.trim() || null });
      updateCurrentUser(updated);
      setBanner({ type: 'ok', text: t.mobile.profile.phoneSavedSuccess });
      onProfileUpdated?.();
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? err.detail : 'Failed to update phone number.',
      });
    } finally {
      setPhoneBusy(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (pwBusy) return;
    setBanner(null);

    if (newPassword.trim().length < 6) {
      setBanner({ type: 'err', text: t.mobile.profile.passwordTooShortError });
      return;
    }
    if (newPassword !== confirmPassword) {
      setBanner({ type: 'err', text: t.mobile.profile.passwordMismatchError });
      return;
    }

    setPwBusy(true);
    try {
      const res = await panelApi.changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      if (res.access_token) {
        updateToken(res.access_token);
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setBanner({ type: 'ok', text: t.mobile.profile.passwordSavedSuccess });
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? err.detail : 'Failed to update password.',
      });
    } finally {
      setPwBusy(false);
    }
  };

  const inputClass =
    'w-full rounded-xl border px-3 py-2.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#005EFF]/40';
  const inputStyle = {
    backgroundColor: 'var(--vg-surface-subtle)',
    borderColor: 'var(--vg-border-strong)',
    color: 'var(--vg-text)',
  };

  return (
    <MobileModal
      open={open}
      title={t.mobile.profile.title}
      subtitle={t.mobile.profile.subtitle}
      onClose={() => !isBusy && onClose()}
      dismissDisabled={isBusy}
      testId="profile-modal"
      footer={
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => {
              onClose();
              logout();
            }}
            data-testid="profile-logout-btn"
            className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs font-extrabold border border-[#EF4444]/40 text-[#EF4444] bg-[#EF4444]/10 hover:bg-[#EF4444]/15 cursor-pointer disabled:opacity-50 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{t.mobile.profile.logoutBtn}</span>
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={onClose}
            className="rounded-xl px-4 py-2.5 text-xs font-bold border cursor-pointer disabled:opacity-50"
            style={{
              backgroundColor: 'var(--vg-surface)',
              borderColor: 'var(--vg-border)',
              color: 'var(--vg-text-secondary)',
            }}
          >
            {t.mobile.common.close}
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {banner && (
          <div
            role={banner.type === 'err' ? 'alert' : 'status'}
            className="rounded-2xl p-3 border text-xs font-bold flex items-start gap-2"
            style={{
              backgroundColor:
                banner.type === 'ok' ? 'rgba(16, 185, 129, 0.12)' : 'rgba(239, 68, 68, 0.12)',
              borderColor:
                banner.type === 'ok' ? 'rgba(16, 185, 129, 0.4)' : 'rgba(239, 68, 68, 0.45)',
              color: banner.type === 'ok' ? '#10B981' : '#EF4444',
            }}
          >
            {banner.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{banner.text}</span>
          </div>
        )}

        {/* 1. Profile Photo Self-Service */}
        <section
          className="rounded-2xl p-3.5 border flex flex-col gap-3"
          style={{ backgroundColor: 'var(--vg-surface-subtle)', borderColor: 'var(--vg-border)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-extrabold">{t.mobile.profile.photoSectionTitle}</h3>
            <span
              className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-full border"
              style={{
                backgroundColor: roleStyle.bg,
                borderColor: roleStyle.border,
                color: roleStyle.color,
              }}
            >
              <Shield className="w-3 h-3" />
              <span>{roleLabel}</span>
            </span>
          </div>

          <div className="flex items-center gap-3.5">
            {previewUrl ? (
              <img
                src={previewUrl}
                alt={user.full_name}
                className="w-16 h-16 rounded-2xl object-cover border-2 border-[#005EFF] shrink-0"
              />
            ) : (
              <EngineerAvatar name={user.full_name} photoUrl={user.photo_url} size="md" />
            )}

            <div className="flex-1 min-w-0 flex flex-col gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleFileChange}
                className="hidden"
                data-testid="profile-photo-input"
              />
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={photoBusy}
                  className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold border cursor-pointer hover:bg-[var(--vg-surface-hover)] transition-colors"
                  style={{
                    backgroundColor: 'var(--vg-surface)',
                    borderColor: 'var(--vg-border-strong)',
                    color: 'var(--vg-text)',
                  }}
                >
                  <Camera className="w-3.5 h-3.5 text-[#005EFF]" />
                  <span>{t.mobile.profile.changePhotoBtn}</span>
                </button>

                {selectedFile && (
                  <button
                    type="button"
                    onClick={() => void handleUploadPhoto()}
                    disabled={photoBusy}
                    data-testid="profile-photo-upload-btn"
                    className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-extrabold text-white bg-[#005EFF] hover:bg-[#004ED6] disabled:opacity-60 cursor-pointer transition-colors"
                  >
                    {photoBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <span>{t.mobile.profile.uploadPhotoBtn}</span>
                  </button>
                )}
              </div>
              <p className="text-[10px]" style={{ color: 'var(--vg-text-muted)' }}>
                {selectedFile ? `${selectedFile.name} (${(selectedFile.size / 1024).toFixed(1)} KB)` : t.mobile.engineers.photoHint}
              </p>
            </div>
          </div>
        </section>

        {/* 2. Locked Core Identity (Read-Only) */}
        <section
          className="rounded-2xl p-3.5 border flex flex-col gap-2.5"
          style={{ backgroundColor: 'var(--vg-surface-subtle)', borderColor: 'var(--vg-border)' }}
        >
          <div className="flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-[var(--vg-text-muted)]" />
            <h3 className="text-xs font-extrabold">{t.mobile.profile.coreIdentityTitle}</h3>
          </div>
          <p className="text-[11px] leading-snug" style={{ color: 'var(--vg-text-muted)' }}>
            {t.mobile.profile.coreIdentityLockedHint}
          </p>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <div
              className="rounded-xl p-2.5 border"
              style={{ backgroundColor: 'var(--vg-surface)', borderColor: 'var(--vg-border)' }}
            >
              <div className="text-[10px] font-semibold" style={{ color: 'var(--vg-text-muted)' }}>
                {t.mobile.engineers.fullName}
              </div>
              <div className="font-extrabold mt-0.5 truncate" dir="auto">
                {user.full_name}
              </div>
            </div>

            <div
              className="rounded-xl p-2.5 border"
              style={{ backgroundColor: 'var(--vg-surface)', borderColor: 'var(--vg-border)' }}
            >
              <div className="text-[10px] font-semibold" style={{ color: 'var(--vg-text-muted)' }}>
                {t.mobile.engineers.biometricId}
              </div>
              <div className="vg-num font-extrabold mt-0.5 truncate">{user.biometric_id}</div>
            </div>

            <div
              className="rounded-xl p-2.5 border"
              style={{ backgroundColor: 'var(--vg-surface)', borderColor: 'var(--vg-border)' }}
            >
              <div className="text-[10px] font-semibold" style={{ color: 'var(--vg-text-muted)' }}>
                {t.mobile.engineers.role}
              </div>
              <div className="font-extrabold mt-0.5 truncate" style={{ color: roleStyle.color }}>
                {roleLabel}
              </div>
            </div>

            <div
              className="rounded-xl p-2.5 border"
              style={{ backgroundColor: 'var(--vg-surface)', borderColor: 'var(--vg-border)' }}
            >
              <div className="text-[10px] font-semibold" style={{ color: 'var(--vg-text-muted)' }}>
                {t.mobile.engineers.team}
              </div>
              <div className="font-extrabold mt-0.5 truncate">{user.team}</div>
            </div>

            <div
              className="col-span-2 rounded-xl p-2.5 border"
              style={{ backgroundColor: 'var(--vg-surface)', borderColor: 'var(--vg-border)' }}
            >
              <div className="text-[10px] font-semibold" style={{ color: 'var(--vg-text-muted)' }}>
                {t.mobile.engineers.email}
              </div>
              <div className="vg-num font-bold mt-0.5 truncate" dir="ltr">
                {user.email || '—'}
              </div>
            </div>
          </div>
        </section>

        {/* 3. Phone Self-Update */}
        <form
          onSubmit={handleSavePhone}
          className="rounded-2xl p-3.5 border flex flex-col gap-2.5"
          style={{ backgroundColor: 'var(--vg-surface-subtle)', borderColor: 'var(--vg-border)' }}
        >
          <div className="flex items-center gap-1.5">
            <Phone className="w-3.5 h-3.5 text-[#00B8E6]" />
            <h3 className="text-xs font-extrabold">{t.mobile.profile.contactSectionTitle}</h3>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="tel"
              dir="ltr"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder={t.mobile.profile.phonePlaceholder}
              data-testid="profile-phone-input"
              className={`${inputClass} vg-num flex-1`}
              style={inputStyle}
            />
            <button
              type="submit"
              disabled={phoneBusy}
              data-testid="profile-save-phone-btn"
              className="h-10 px-4 rounded-xl text-xs font-extrabold text-white bg-[#005EFF] hover:bg-[#004ED6] disabled:opacity-60 inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
            >
              {phoneBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>{t.mobile.profile.savePhoneBtn}</span>
            </button>
          </div>
        </form>

        {/* 4. Change Password */}
        <form
          onSubmit={handleChangePassword}
          className="rounded-2xl p-3.5 border flex flex-col gap-2.5"
          style={{ backgroundColor: 'var(--vg-surface-subtle)', borderColor: 'var(--vg-border)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-[#F59E0B]" />
              <h3 className="text-xs font-extrabold">{t.mobile.profile.securitySectionTitle}</h3>
            </div>
            <button
              type="button"
              onClick={() => setShowPasswords((s) => !s)}
              className="text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
              style={{ color: 'var(--vg-text-muted)' }}
            >
              {showPasswords ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
          </div>

          <input
            type={showPasswords ? 'text' : 'password'}
            dir="ltr"
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder={t.mobile.profile.currentPasswordLabel}
            data-testid="profile-current-password-input"
            className={inputClass}
            style={inputStyle}
            required
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type={showPasswords ? 'text' : 'password'}
              dir="ltr"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder={t.mobile.profile.newPasswordLabel}
              data-testid="profile-new-password-input"
              className={inputClass}
              style={inputStyle}
              required
            />
            <input
              type={showPasswords ? 'text' : 'password'}
              dir="ltr"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder={t.mobile.profile.confirmPasswordLabel}
              data-testid="profile-confirm-password-input"
              className={inputClass}
              style={inputStyle}
              required
            />
          </div>

          <button
            type="submit"
            disabled={pwBusy || !currentPassword || !newPassword || !confirmPassword}
            data-testid="profile-change-password-btn"
            className="h-10 rounded-xl text-xs font-extrabold text-white bg-[#10B981] hover:bg-[#059669] disabled:opacity-50 inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            {pwBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <KeyRound className="w-3.5 h-3.5" />}
            <span>{t.mobile.profile.updatePasswordBtn}</span>
          </button>
        </form>

        {/* 5. Server Connection Settings (Cloudflare Tunnel / LAN IP) */}
        {onOpenServerSettings && (
          <section
            className="rounded-2xl p-3.5 border flex items-center justify-between gap-3"
            style={{ backgroundColor: 'var(--vg-surface-subtle)', borderColor: 'var(--vg-border)' }}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#00B8E6]/12 border border-[#00B8E6]/35 text-[#00B8E6] flex items-center justify-center shrink-0">
                <Server className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-extrabold">
                  {lang === 'ar' ? 'إعدادات اتصال الخادم' : 'Server Connection'}
                </div>
                <div
                  className="vg-num text-[11px] truncate mt-0.5"
                  style={{ color: 'var(--vg-text-muted)' }}
                  dir="ltr"
                >
                  {getSavedServerUrl() || window.location.origin}
                </div>
              </div>
            </div>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => {
                onClose();
                onOpenServerSettings();
              }}
              data-testid="profile-server-settings-btn"
              className="h-9 px-3 rounded-xl text-xs font-extrabold border inline-flex items-center gap-1.5 shrink-0 cursor-pointer hover:bg-[var(--vg-surface-hover)] transition-colors"
              style={{
                backgroundColor: 'var(--vg-surface)',
                borderColor: 'var(--vg-border-strong)',
                color: 'var(--vg-text)',
              }}
            >
              <Settings className="w-3.5 h-3.5 text-[#00B8E6]" />
              <span>{lang === 'ar' ? 'تعديل' : 'Configure'}</span>
            </button>
          </section>
        )}
      </div>
    </MobileModal>
  );
}
