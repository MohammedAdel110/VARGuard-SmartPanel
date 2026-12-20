import { useEffect, useState } from 'react';
import {
  AlertCircle,
  BellRing,
  CheckCircle2,
  Globe,
  Loader2,
  Radio,
  RotateCcw,
  Save,
  Server,
  ShieldAlert,
  Wifi,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import {
  getNativeFireMonitorStatus,
  isAndroidNative,
  openNativeFullScreenAlarmSettings,
  requestNativeNotificationPermission,
  type FireMonitorStatus,
} from '../utils/nativeFireMonitor';
import {
  getSavedServerUrl,
  isNativeApp,
  normalizeServerUrl,
  setSavedServerUrl,
  testServerConnection,
  type ServerHealthTestResult,
} from '../utils/serverUrl';
import { MobileModal } from './mobile/MobileModal';

interface ServerConnectionModalProps {
  open: boolean;
  onClose: () => void;
  onSaved?: (normalizedUrl: string) => void;
}

export function ServerConnectionModal({ open, onClose, onSaved }: ServerConnectionModalProps) {
  const { lang } = useLanguage();
  const isAr = lang === 'ar';
  const nativeApp = isNativeApp();
  const androidNative = isAndroidNative();

  const [urlInput, setUrlInput] = useState('');
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testResult, setTestResult] = useState<ServerHealthTestResult | null>(null);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [nativeStatus, setNativeStatus] = useState<FireMonitorStatus | null>(null);

  useEffect(() => {
    if (!open) return;
    setUrlInput(getSavedServerUrl());
    setTestResult(null);
    setSavedBanner(null);

    if (androidNative) {
      void getNativeFireMonitorStatus().then((st) => setNativeStatus(st));
    }
  }, [open, androidNative]);

  const busy = testing || saving;

  const handleTest = async () => {
    if (busy) return;
    setSavedBanner(null);
    const trimmed = urlInput.trim();
    if (!trimmed) {
      setTestResult({
        ok: false,
        normalizedUrl: '',
        latencyMs: 0,
        error: isAr
          ? 'أدخل رابط Cloudflare Tunnel أو عنوان IP المحلي للخادم.'
          : 'Enter a Cloudflare Tunnel URL or local LAN server address.',
      });
      return;
    }

    setTesting(true);
    setTestResult(null);
    try {
      const res = await testServerConnection(trimmed);
      setTestResult(res);
      if (res.normalizedUrl) {
        setUrlInput(res.normalizedUrl);
      }
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async () => {
    if (busy) return;
    setSaving(true);
    setSavedBanner(null);
    try {
      const trimmed = urlInput.trim();
      if (!trimmed) {
        if (nativeApp) {
          setTestResult({
            ok: false,
            normalizedUrl: '',
            latencyMs: 0,
            error: isAr
              ? 'يلزم إدخال رابط خادم VARGuard داخل تطبيق أندرويد.'
              : 'A backend server URL is required inside the Android app.',
          });
          return;
        }
        setSavedServerUrl('');
        setSavedBanner(
          isAr
            ? 'تمت إعادة التعيين لاستخدام نفس نطاق المتصفح الحالي.'
            : 'Reset to relative browser origin (default).',
        );
        onSaved?.('');
        return;
      }

      const normalized = normalizeServerUrl(trimmed);
      if (!normalized) {
        setTestResult({
          ok: false,
          normalizedUrl: '',
          latencyMs: 0,
          error: isAr
            ? 'صيغة الرابط غير صالحة. استخدم http:// أو https://'
            : 'Invalid URL format. Use https://... or http://192.168.x.x:8000',
        });
        return;
      }

      setUrlInput(normalized);
      setSavedServerUrl(normalized);
      setSavedBanner(
        isAr
          ? `تم حفظ خادم اللوحة: ${normalized}`
          : `Saved server endpoint: ${normalized}`,
      );
      onSaved?.(normalized);
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    if (busy) return;
    setUrlInput('');
    setTestResult(null);
    setSavedServerUrl('');
    setSavedBanner(
      nativeApp
        ? isAr
          ? 'تم مسح رابط الخادم المحفوظ.'
          : 'Cleared saved server URL.'
        : isAr
          ? 'تمت إعادة التعيين للاتصال النسبي الافتراضي.'
          : 'Restored default relative browser hosting.',
    );
    onSaved?.('');
  };

  const handleGrantAndroidPerms = async () => {
    await requestNativeNotificationPermission();
    await openNativeFullScreenAlarmSettings();
    const updated = await getNativeFireMonitorStatus();
    setNativeStatus(updated);
  };

  const title = isAr ? 'إعدادات اتصال الخادم' : 'Server Connection';
  const subtitle = isAr
    ? 'اربط التطبيق بخادم VARGuard عبر نفق Cloudflare أو شبكة Wi-Fi المحلية'
    : 'Connect VARGuard to your Cloudflare Tunnel URL or local LAN FastAPI server';

  return (
    <MobileModal
      open={open}
      title={title}
      subtitle={subtitle}
      onClose={() => !busy && onClose()}
      dismissDisabled={busy}
      testId="server-connection-modal"
      footer={
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <button
            type="button"
            disabled={busy}
            onClick={handleReset}
            data-testid="server-url-reset-btn"
            className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-bold border cursor-pointer hover:bg-[var(--vg-surface-hover)] disabled:opacity-50 transition-colors"
            style={{
              backgroundColor: 'var(--vg-surface)',
              borderColor: 'var(--vg-border)',
              color: 'var(--vg-text-secondary)',
            }}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{isAr ? 'إعادة تعيين' : 'Reset'}</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="rounded-xl px-3.5 py-2.5 text-xs font-bold border cursor-pointer disabled:opacity-50"
              style={{
                backgroundColor: 'var(--vg-surface)',
                borderColor: 'var(--vg-border)',
                color: 'var(--vg-text-secondary)',
              }}
            >
              {isAr ? 'إغلاق' : 'Close'}
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSave()}
              data-testid="server-url-save-btn"
              className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-extrabold text-white bg-[#005EFF] hover:bg-[#004ED6] disabled:opacity-50 cursor-pointer transition-colors"
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>{isAr ? 'حفظ الاتصال' : 'Save Server'}</span>
            </button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {/* Runtime Mode Chip */}
        <div
          className="rounded-2xl p-3 border flex items-center justify-between gap-2"
          style={{
            backgroundColor: 'var(--vg-surface-subtle)',
            borderColor: 'var(--vg-border)',
          }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[#005EFF]/14 border border-[#005EFF]/30 text-[#005EFF] flex items-center justify-center shrink-0">
              <Server className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-extrabold">
                {nativeApp
                  ? isAr
                    ? 'وضع تطبيق أندرويد الأصلي'
                    : 'Native Android APK Mode'
                  : isAr
                    ? 'وضع المتصفح القياسي'
                    : 'Standard Web Browser Mode'}
              </div>
              <div
                className="text-[11px] truncate"
                style={{ color: 'var(--vg-text-muted)' }}
                dir="ltr"
              >
                {getSavedServerUrl() ||
                  (nativeApp
                    ? isAr
                      ? 'لم يتم ضبط عنوان الخادم بعد'
                      : 'Not configured — paste server URL below'
                    : window.location.origin)}
              </div>
            </div>
          </div>
          <span
            className="text-[10px] font-extrabold px-2 py-0.5 rounded-full border shrink-0"
            style={{
              backgroundColor:
                getSavedServerUrl() || !nativeApp
                  ? 'rgba(16, 185, 129, 0.14)'
                  : 'rgba(245, 158, 11, 0.14)',
              borderColor:
                getSavedServerUrl() || !nativeApp
                  ? 'rgba(16, 185, 129, 0.4)'
                  : 'rgba(245, 158, 11, 0.45)',
              color: getSavedServerUrl() || !nativeApp ? '#10B981' : '#F59E0B',
            }}
          >
            {getSavedServerUrl()
              ? isAr
                ? 'مخصص'
                : 'CUSTOM'
              : nativeApp
                ? isAr
                  ? 'مطلوب'
                  : 'REQUIRED'
                : isAr
                  ? 'افتراضي'
                  : 'SAME ORIGIN'}
          </span>
        </div>

        {/* URL Input + Test Button */}
        <div className="flex flex-col gap-2">
          <label htmlFor="vg-server-url-input" className="text-xs font-extrabold">
            {isAr ? 'رابط خادم VARGuard الخلفي' : 'Backend Server URL'}
          </label>
          <div className="relative">
            <Globe
              className="w-4 h-4 absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none"
              style={{ color: 'var(--vg-text-muted)' }}
            />
            <input
              id="vg-server-url-input"
              data-testid="server-url-input"
              type="url"
              dir="ltr"
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={urlInput}
              onChange={(e) => {
                setUrlInput(e.target.value);
                if (testResult) setTestResult(null);
                if (savedBanner) setSavedBanner(null);
              }}
              placeholder="https://your-panel.trycloudflare.com or http://192.168.1.50:8000"
              className="w-full h-11 rounded-xl border ps-10 pe-3.5 text-xs vg-num font-semibold focus:outline-none focus:ring-2 focus:ring-[#005EFF]/45"
              style={{
                backgroundColor: 'var(--vg-surface-subtle)',
                borderColor: 'var(--vg-border-strong)',
                color: 'var(--vg-text)',
              }}
            />
          </div>

          <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setUrlInput('https://')}
                className="text-[10px] font-bold px-2 py-1 rounded-lg border cursor-pointer hover:bg-[var(--vg-surface-hover)]"
                style={{
                  backgroundColor: 'var(--vg-surface-subtle)',
                  borderColor: 'var(--vg-border)',
                  color: 'var(--vg-text-muted)',
                }}
              >
                Cloudflare https://
              </button>
              <button
                type="button"
                onClick={() => setUrlInput('http://192.168.1.100:8000')}
                className="text-[10px] font-bold px-2 py-1 rounded-lg border cursor-pointer hover:bg-[var(--vg-surface-hover)]"
                style={{
                  backgroundColor: 'var(--vg-surface-subtle)',
                  borderColor: 'var(--vg-border)',
                  color: 'var(--vg-text-muted)',
                }}
              >
                LAN http://192.168.x.x:8000
              </button>
            </div>

            <button
              type="button"
              disabled={busy || !urlInput.trim()}
              onClick={() => void handleTest()}
              data-testid="server-url-test-btn"
              className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold border border-[#00B8E6]/45 text-[#00B8E6] bg-[#00B8E6]/10 hover:bg-[#00B8E6]/18 disabled:opacity-50 cursor-pointer transition-colors"
            >
              {testing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Wifi className="w-3.5 h-3.5" />
              )}
              <span>{isAr ? 'اختبار /api/v1/health' : 'Test Connection'}</span>
            </button>
          </div>
        </div>

        {/* Test Result Card */}
        {testResult && (
          <div
            role={testResult.ok ? 'status' : 'alert'}
            data-testid="server-url-test-result"
            className="rounded-2xl p-3 border text-xs font-semibold flex items-start gap-2.5"
            style={{
              backgroundColor: testResult.ok
                ? 'rgba(16, 185, 129, 0.12)'
                : 'rgba(239, 68, 68, 0.12)',
              borderColor: testResult.ok
                ? 'rgba(16, 185, 129, 0.4)'
                : 'rgba(239, 68, 68, 0.45)',
              color: testResult.ok ? '#10B981' : '#EF4444',
            }}
          >
            {testResult.ok ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <div className="min-w-0 flex-1">
              {testResult.ok ? (
                <>
                  <div className="font-extrabold">
                    {isAr
                      ? `الاتصال ناجح (${testResult.latencyMs} مللي ثانية)`
                      : `Panel backend reachable (${testResult.latencyMs} ms)`}
                  </div>
                  <div className="text-[11px] opacity-90 mt-0.5 truncate" dir="ltr">
                    {[testResult.brand, testResult.panelId].filter(Boolean).join(' • ') ||
                      testResult.normalizedUrl}
                  </div>
                </>
              ) : (
                <div>{testResult.error}</div>
              )}
            </div>
          </div>
        )}

        {/* Saved Confirmation */}
        {savedBanner && (
          <div
            role="status"
            className="rounded-2xl p-3 border border-[#005EFF]/40 bg-[#005EFF]/12 text-[#005EFF] text-xs font-bold flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span className="truncate">{savedBanner}</span>
          </div>
        )}

        {/* Native Android Background Fire Monitor Status & Full-Screen Alarm Permissions */}
        {androidNative && (
          <div
            className="rounded-2xl p-3.5 border flex flex-col gap-2.5"
            style={{
              backgroundColor: 'var(--vg-surface-subtle)',
              borderColor: 'var(--vg-border)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5 text-[#EF4444]" />
                <span className="text-xs font-extrabold">
                  {isAr ? 'مراقبة إنذار الحريق بالخلفية' : 'Native Fire Alarm Monitor'}
                </span>
              </div>
              <span
                className="text-[10px] font-extrabold px-2 py-0.5 rounded-full border"
                style={{
                  backgroundColor: nativeStatus?.running
                    ? 'rgba(16, 185, 129, 0.14)'
                    : 'rgba(148, 163, 184, 0.16)',
                  borderColor: nativeStatus?.running
                    ? 'rgba(16, 185, 129, 0.4)'
                    : 'rgba(148, 163, 184, 0.35)',
                  color: nativeStatus?.running ? '#10B981' : 'var(--vg-text-muted)',
                }}
              >
                {nativeStatus?.running
                  ? isAr
                    ? 'نشط'
                    : 'ACTIVE'
                  : isAr
                    ? 'متوقف'
                    : 'STANDBY'}
              </span>
            </div>

            {nativeStatus &&
              (!nativeStatus.notificationsGranted || !nativeStatus.canUseFullScreenIntent) && (
                <div className="rounded-xl p-2.5 border border-[#F59E0B]/45 bg-[#F59E0B]/10 flex flex-col gap-2">
                  <div className="flex items-start gap-2 text-[11px] font-semibold text-[#F59E0B]">
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      {isAr
                        ? 'فعّل إشعارات الشاشة الكاملة والتنبيهات لتشغيل صفارة الحريق فوق شاشة القفل.'
                        : 'Grant Full-Screen & Alarm Notifications so fire emergencies can wake the screen and sound the siren over the lock screen.'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleGrantAndroidPerms()}
                    className="h-9 rounded-xl text-xs font-extrabold text-white bg-[#F59E0B] hover:bg-[#D97706] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <BellRing className="w-3.5 h-3.5" />
                    <span>
                      {isAr
                        ? 'تفعيل إشعارات الإنذار / الشاشة الكاملة'
                        : 'Grant Full-Screen / Alarm Notifications'}
                    </span>
                  </button>
                </div>
              )}
          </div>
        )}
      </div>
    </MobileModal>
  );
}
