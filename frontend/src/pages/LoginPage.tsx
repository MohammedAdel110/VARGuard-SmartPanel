import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  Eye,
  EyeOff,
  Globe,
  Loader2,
  Lock,
  LogIn,
  Monitor,
  Moon,
  Server,
  Settings,
  ShieldCheck,
  Sun,
  User,
} from 'lucide-react';
import { ApiError } from '../api/panelApi';
import { ServerConnectionModal } from '../components/ServerConnectionModal';
import { VARGuardLogo } from '../components/VARGuardLogo';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import {
  getSavedServerUrl,
  isNativeApp,
  needsServerConfiguration,
  SERVER_URL_CHANGED_EVENT,
} from '../utils/serverUrl';

export function LoginPage() {
  const { t, lang, toggleLang } = useLanguage();
  const { isDark, toggleTheme } = useTheme();
  const { isAuthenticated, isInitializing, login } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [serverModalOpen, setServerModalOpen] = useState(false);
  const [savedServerUrl, setSavedServerUrlState] = useState<string>(() => getSavedServerUrl());
  const nativeApp = isNativeApp();

  useEffect(() => {
    const syncUrl = () => setSavedServerUrlState(getSavedServerUrl());
    window.addEventListener(SERVER_URL_CHANGED_EVENT, syncUrl);
    return () => window.removeEventListener(SERVER_URL_CHANGED_EVENT, syncUrl);
  }, []);

  const rawNext = searchParams.get('next');
  const safeNext =
    rawNext && rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '/mobile';

  if (isInitializing) {
    return (
      <div
        className="min-h-[100dvh] w-full flex items-center justify-center vg-dot-grid p-4"
        style={{ backgroundColor: 'var(--vg-canvas)', color: 'var(--vg-text)' }}
      >
        <div className="vg-card rounded-2xl px-6 py-4 flex items-center gap-3 text-xs font-bold">
          <Loader2 className="w-5 h-5 text-[#005EFF] animate-spin" />
          <span>{t.mobile.common.loading}</span>
        </div>
      </div>
    );
  }

  if (isAuthenticated) {
    return <Navigate to={safeNext} replace />;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const cleanId = identifier.trim();
    if (!cleanId || !password) {
      setError(t.mobile.login.missingFieldsError);
      return;
    }

    if (needsServerConfiguration()) {
      setError(
        lang === 'ar'
          ? 'يرجى ضبط رابط خادم VARGuard أولاً من أيقونة الإعدادات (⚙️).'
          : 'Configure your VARGuard Server URL first using the Server Connection (⚙️) button.',
      );
      setServerModalOpen(true);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await login(cleanId, password);
      navigate(safeNext, { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 403) {
          setError(t.mobile.login.inactiveAccountError);
        } else if (err.status === 401) {
          setError(t.mobile.login.invalidCredentialsError);
        } else {
          setError(err.detail);
        }
      } else {
        setError(t.mobile.login.invalidCredentialsError);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="min-h-[100dvh] w-full flex flex-col vg-dot-grid relative overflow-hidden"
      style={{ backgroundColor: 'var(--vg-canvas)', color: 'var(--vg-text)' }}
      data-testid="login-page"
    >
      {/* Top Bar */}
      <header className="w-full max-w-5xl mx-auto px-4 py-4 flex items-center justify-between gap-3">
        <VARGuardLogo variant="horizontal" />
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setServerModalOpen(true)}
            aria-label={lang === 'ar' ? 'إعدادات اتصال الخادم' : 'Server Connection'}
            title={lang === 'ar' ? 'إعدادات اتصال الخادم' : 'Server Connection'}
            data-testid="login-server-settings-btn"
            className="h-9 px-2.5 rounded-xl border inline-flex items-center gap-1.5 text-xs font-extrabold transition-colors cursor-pointer hover:bg-[var(--vg-surface-hover)]"
            style={{
              backgroundColor:
                nativeApp && !savedServerUrl ? 'rgba(245, 158, 11, 0.14)' : 'var(--vg-surface)',
              borderColor:
                nativeApp && !savedServerUrl ? 'rgba(245, 158, 11, 0.5)' : 'var(--vg-border)',
              color: nativeApp && !savedServerUrl ? '#F59E0B' : 'var(--vg-text)',
            }}
          >
            <Settings className="w-4 h-4 text-[#00B8E6]" />
            <span className="hidden sm:inline">
              {lang === 'ar' ? 'الخادم' : 'Server'}
            </span>
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? t.topbar.switchToDay : t.topbar.switchToNight}
            data-testid="login-theme-toggle"
            className="h-9 w-9 rounded-xl border inline-flex items-center justify-center transition-colors cursor-pointer"
            style={{
              backgroundColor: 'var(--vg-surface)',
              borderColor: 'var(--vg-border)',
            }}
          >
            {isDark ? (
              <Sun className="w-4 h-4 text-[#F59E0B]" />
            ) : (
              <Moon className="w-4 h-4 text-[#005EFF]" />
            )}
          </button>

          <button
            type="button"
            onClick={toggleLang}
            data-testid="login-lang-toggle"
            className="h-9 px-3 rounded-xl border inline-flex items-center gap-1.5 text-xs font-extrabold transition-colors cursor-pointer"
            style={{
              backgroundColor: 'var(--vg-surface)',
              borderColor: 'var(--vg-border)',
              color: 'var(--vg-text)',
            }}
          >
            <Globe className="w-3.5 h-3.5 text-[#00B8E6]" />
            <span>{lang === 'en' ? 'عربي' : 'EN'}</span>
          </button>
        </div>
      </header>

      {/* Main Centered Auth Card */}
      <main className="flex-1 flex items-center justify-center px-4 pb-10">
        <section
          className="vg-card rounded-3xl w-full max-w-md p-6 sm:p-7 relative overflow-hidden flex flex-col gap-5"
          style={{ boxShadow: 'var(--vg-card-shadow)' }}
        >
          <div
            className="absolute inset-x-0 top-0 h-1.5"
            style={{
              backgroundImage: 'linear-gradient(90deg, #005EFF 0%, #00B8E6 55%, #00DCFF 100%)',
            }}
          />

          <div className="flex flex-col items-center text-center gap-2 pt-1">
            <div className="w-12 h-12 rounded-2xl bg-[#005EFF]/14 border border-[#005EFF]/35 text-[#005EFF] flex items-center justify-center">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <h1 className="text-lg sm:text-xl font-extrabold tracking-tight">
              {t.mobile.login.pageTitle}
            </h1>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--vg-text-muted)' }}>
              {t.mobile.login.pageSubtitle}
            </p>
          </div>

          {/* Compact Server Connection Status Bar (always accessible; highlighted in Android APK) */}
          {(nativeApp || savedServerUrl) && (
            <button
              type="button"
              onClick={() => setServerModalOpen(true)}
              data-testid="login-server-status-pill"
              className="w-full rounded-2xl px-3.5 py-2.5 border flex items-center justify-between gap-2 text-start transition-colors cursor-pointer hover:bg-[var(--vg-surface-hover)]"
              style={{
                backgroundColor: savedServerUrl
                  ? 'var(--vg-surface-subtle)'
                  : 'rgba(245, 158, 11, 0.1)',
                borderColor: savedServerUrl
                  ? 'var(--vg-border)'
                  : 'rgba(245, 158, 11, 0.45)',
              }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Server
                  className="w-4 h-4 shrink-0"
                  style={{ color: savedServerUrl ? '#10B981' : '#F59E0B' }}
                />
                <div className="min-w-0">
                  <div
                    className="text-[10px] font-extrabold uppercase tracking-wider"
                    style={{ color: savedServerUrl ? 'var(--vg-text-muted)' : '#F59E0B' }}
                  >
                    {savedServerUrl
                      ? lang === 'ar'
                        ? 'خادم اللوحة المتصل'
                        : 'Panel Server Endpoint'
                      : lang === 'ar'
                        ? 'مطلوب ضبط رابط الخادم'
                        : 'Server URL Required'}
                  </div>
                  <div className="vg-num text-xs font-bold truncate" dir="ltr">
                    {savedServerUrl ||
                      (lang === 'ar'
                        ? 'اضغط هنا لإدخال رابط Cloudflare أو IP المحلي'
                        : 'Tap to paste Cloudflare Tunnel or LAN IP')}
                  </div>
                </div>
              </div>
              <Settings className="w-4 h-4 shrink-0 text-[#00B8E6]" />
            </button>
          )}

          {error && (
            <div
              role="alert"
              data-testid="login-error-alert"
              className="rounded-2xl p-3.5 border border-[#EF4444]/45 bg-[#EF4444]/12 text-xs font-semibold text-[#EF4444] flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="vg-login-identifier" className="text-xs font-bold">
                {t.mobile.login.identifierLabel}
              </label>
              <div className="relative">
                <User
                  className="w-4 h-4 absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none"
                  style={{ color: 'var(--vg-text-muted)' }}
                />
                <input
                  id="vg-login-identifier"
                  data-testid="login-identifier-input"
                  type="text"
                  dir="ltr"
                  autoComplete="username"
                  autoFocus
                  value={identifier}
                  onChange={(e) => {
                    setIdentifier(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder={t.mobile.login.identifierPlaceholder}
                  className="w-full h-11 rounded-xl border ps-10 pe-3.5 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#005EFF]/45"
                  style={{
                    backgroundColor: 'var(--vg-surface-subtle)',
                    borderColor: 'var(--vg-border-strong)',
                    color: 'var(--vg-text)',
                  }}
                  required
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="vg-login-password" className="text-xs font-bold">
                {t.mobile.login.passwordLabel}
              </label>
              <div className="relative">
                <Lock
                  className="w-4 h-4 absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none"
                  style={{ color: 'var(--vg-text-muted)' }}
                />
                <input
                  id="vg-login-password"
                  data-testid="login-password-input"
                  type={showPassword ? 'text' : 'password'}
                  dir="ltr"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder={t.mobile.login.passwordPlaceholder}
                  className="w-full h-11 rounded-xl border ps-10 pe-11 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#005EFF]/45"
                  style={{
                    backgroundColor: 'var(--vg-surface-subtle)',
                    borderColor: 'var(--vg-border-strong)',
                    color: 'var(--vg-text)',
                  }}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 end-0 px-3.5 flex items-center cursor-pointer"
                  style={{ color: 'var(--vg-text-muted)' }}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              data-testid="login-submit-btn"
              className="mt-1 h-11 w-full rounded-xl text-sm font-extrabold text-white bg-[#005EFF] hover:bg-[#004ED6] disabled:opacity-60 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <LogIn className="w-4 h-4" />
              )}
              <span>{submitting ? t.mobile.login.signingInBtn : t.mobile.login.signInBtn}</span>
            </button>
          </form>

          <div
            className="pt-3 border-t flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px]"
            style={{ borderColor: 'var(--vg-border)', color: 'var(--vg-text-muted)' }}
          >
            <span className="font-semibold">{t.mobile.login.secureBadge}</span>
            <Link
              to="/kiosk"
              className="inline-flex items-center gap-1 font-extrabold text-[#00B8E6] hover:underline"
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>{t.mobile.login.backToKiosk}</span>
            </Link>
          </div>
        </section>
      </main>

      <ServerConnectionModal
        open={serverModalOpen}
        onClose={() => setServerModalOpen(false)}
        onSaved={(url) => {
          setSavedServerUrlState(url);
          if (error) setError(null);
        }}
      />
    </div>
  );
}
