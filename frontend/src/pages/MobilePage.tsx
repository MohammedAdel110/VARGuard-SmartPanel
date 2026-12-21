import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { App as CapacitorApp } from '@capacitor/app';
import { BellRing, Loader2, RefreshCw, Settings, ShieldAlert, WifiOff } from 'lucide-react';
import { panelApi } from '../api/panelApi';
import { ServerConnectionModal } from '../components/ServerConnectionModal';
import { WatchdogBanner } from '../components/kiosk/WatchdogBanner';
import { AlertsAccessTab } from '../components/mobile/AlertsAccessTab';
import { AssetsTab } from '../components/mobile/AssetsTab';
import { EngineersTab } from '../components/mobile/EngineersTab';
import { FireEmergencyStrip } from '../components/mobile/FireEmergencyStrip';
import { MobileBottomNav, type MobileTabId } from '../components/mobile/MobileBottomNav';
import { MobileHeader } from '../components/mobile/MobileHeader';
import { NotificationToast } from '../components/mobile/NotificationToast';
import { OverviewTab } from '../components/mobile/OverviewTab';
import { ProfileModal } from '../components/mobile/ProfileModal';
import { SafetyMaintenanceTab } from '../components/mobile/SafetyMaintenanceTab';
import { useLanguage } from '../context/LanguageContext';
import { useLivePanel } from '../hooks/useLivePanel';
import { useSirenAudio } from '../hooks/useSirenAudio';
import type { Engineer } from '../schemas/mobile';
import type { FireAlarmState, NotificationEvent } from '../schemas/panel';
import {
  getNativeFireMonitorStatus,
  isAndroidNative,
  openNativeFullScreenAlarmSettings,
  requestNativeNotificationPermission,
  silenceNativeFireAlarm,
  type FireMonitorStatus,
} from '../utils/nativeFireMonitor';
import { registerPwaServiceWorker } from '../utils/pwa';

const VALID_TABS: readonly MobileTabId[] = ['overview', 'alerts', 'assets', 'engineers', 'safety'];

function parseTabParam(raw: string | null): MobileTabId {
  if (raw && (VALID_TABS as readonly string[]).includes(raw)) {
    return raw as MobileTabId;
  }
  return 'overview';
}

export function MobilePage() {
  const { t, lang } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  const androidNative = isAndroidNative();

  const {
    snapshot,
    wsState,
    isHydrating,
    hydrationError,
    nowMs,
    isHardwareStale,
    heartbeatAgeSeconds,
    doorOpenElapsedSeconds,
    effectiveSystemStatus,
    latestUnauthorizedAlert,
    latestNotification,
    refreshNow,
  } = useLivePanel();

  const activeTab = parseTabParam(searchParams.get('tab'));
  const [alertsSegment, setAlertsSegment] = useState<'notifications' | 'access'>('notifications');
  const [isRetrying, setIsRetrying] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [serverModalOpen, setServerModalOpen] = useState(false);
  const [nativeAlarmStatus, setNativeAlarmStatus] = useState<FireMonitorStatus | null>(null);

  // Refresh native Android alarm/full-screen notification permission state on mount & app resume
  useEffect(() => {
    if (!androidNative) return;
    let active = true;
    const refreshStatus = () => {
      void getNativeFireMonitorStatus().then((st) => {
        if (active) setNativeAlarmStatus(st);
      });
    };
    refreshStatus();

    const listenerPromise = CapacitorApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) refreshStatus();
    });

    return () => {
      active = false;
      void listenerPromise.then((h) => h.remove());
    };
  }, [androidNative]);

  // Shared engineers roster across Team, Assets (Replace), and Safety (Fire & Maintenance)
  const [engineers, setEngineers] = useState<Engineer[]>([]);
  const [loadingEngineers, setLoadingEngineers] = useState(true);

  // Dismissible live toast state
  const [toastNotification, setToastNotification] = useState<NotificationEvent | null>(null);
  const lastSeenNotifIdRef = useRef<number | null>(null);
  const prevFireStateRef = useRef<FireAlarmState['state'] | null>(null);

  const fireState = snapshot?.fire_alarm.state ?? null;
  const requiresSiren = fireState === 'ACTIVE';
  // On Android native, FireMonitorService plays the native alarm siren (R.raw.siren);
  // disable the duplicate Web Audio siren so only one crisp alarm plays.
  const siren = useSirenAudio(requiresSiren && !androidNative, { resetMuteWhenInactive: true });
  const [nativeSirenMuted, setNativeSirenMuted] = useState(false);

  useEffect(() => {
    if (!requiresSiren) {
      setNativeSirenMuted(false);
    }
  }, [requiresSiren]);

  const effectiveSirenMuted = androidNative ? nativeSirenMuted : siren.isMuted;

  const handleToggleSirenMute = useCallback(() => {
    if (androidNative) {
      void silenceNativeFireAlarm();
      setNativeSirenMuted(true);
      return;
    }
    siren.toggleMute();
  }, [androidNative, siren.toggleMute]);

  // Register Service Worker cleanly (no-op on non-HTTPS LAN without console errors)
  useEffect(() => {
    void registerPwaServiceWorker();
  }, []);

  const loadEngineers = useCallback(async () => {
    setLoadingEngineers(true);
    try {
      const list = await panelApi.listEngineers();
      setEngineers(list);
    } catch {
      // keep existing roster cleanly
    } finally {
      setLoadingEngineers(false);
    }
  }, []);

  useEffect(() => {
    void loadEngineers();
  }, [loadEngineers]);

  // Auto-recover engineers roster if backend finishes booting after initial mount
  const hasSnapshot = Boolean(snapshot);
  const isWsConnected = wsState === 'connected';
  const engineersCountRef = useRef(0);
  engineersCountRef.current = engineers.length;

  useEffect(() => {
    if ((hasSnapshot || isWsConnected) && engineersCountRef.current === 0) {
      void loadEngineers();
    }
  }, [hasSnapshot, isWsConnected, loadEngineers]);

  // Show slide-in toast when a fresh WebSocket notification arrives
  useEffect(() => {
    if (!latestNotification) return;
    if (lastSeenNotifIdRef.current === latestNotification.id) return;
    lastSeenNotifIdRef.current = latestNotification.id;
    setToastNotification(latestNotification);
  }, [latestNotification]);

  const scrollToFirePanel = useCallback(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        const panelEl = document.querySelector('[data-testid="fire-interlock-panel"]');
        if (panelEl) {
          panelEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      });
    });
  }, []);

  const handleSelectTab = useCallback(
    (tab: MobileTabId, opts?: { alertsSegment?: 'notifications' | 'access' }) => {
      if (opts?.alertsSegment) {
        setAlertsSegment(opts.alertsSegment);
      }
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (tab === 'overview') {
            next.delete('tab');
          } else {
            next.set('tab', tab);
          }
          return next;
        },
        { replace: true },
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [setSearchParams],
  );

  // Auto-jump to Fire Safety Interlock panel when fire_alarm transitions to ACTIVE (or loads ACTIVE)
  // without trapping the engineer if they intentionally navigate to another tab afterward.
  useEffect(() => {
    if (!fireState) return;
    const prevState = prevFireStateRef.current;
    prevFireStateRef.current = fireState;

    if (fireState === 'ACTIVE' && prevState !== 'ACTIVE') {
      setSearchParams(
        (prev) => {
          if (prev.get('tab') === 'safety') return prev;
          const next = new URLSearchParams(prev);
          next.set('tab', 'safety');
          return next;
        },
        { replace: true },
      );
      scrollToFirePanel();
    }
  }, [fireState, setSearchParams, scrollToFirePanel]);

  // Listen for Service Worker notification click routing messages so tapping any push notification
  // immediately switches to the exact target tab (safety, alerts, assets) even if PWA is already open.
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }

    const handleSwMessage = (event: MessageEvent) => {
      const data = event.data as { type?: unknown; url?: unknown } | null;
      if (!data) return;

      if (data.type === 'VARGUARD_FIRE_PUSH') {
        void refreshNow();
        if (!effectiveSirenMuted && !androidNative) {
          void siren.unlockAudio();
        }
        return;
      }

      if (data.type !== 'VARGUARD_NAVIGATE' || typeof data.url !== 'string') {
        return;
      }
      try {
        const parsed = new URL(data.url, window.location.origin);
        if (parsed.origin !== window.location.origin) return;
        const targetTab = parseTabParam(parsed.searchParams.get('tab'));
        handleSelectTab(
          targetTab,
          targetTab === 'alerts' ? { alertsSegment: 'notifications' } : undefined,
        );
        if (targetTab === 'safety') {
          scrollToFirePanel();
          void refreshNow();
          if (!effectiveSirenMuted && !androidNative) {
            void siren.unlockAudio();
          }
        }
      } catch {
        // ignore malformed URL payloads
      }
    };

    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    };
  }, [androidNative, effectiveSirenMuted, handleSelectTab, refreshNow, scrollToFirePanel, siren.unlockAudio]);

  const handleRetryHydration = useCallback(async () => {
    setIsRetrying(true);
    try {
      await Promise.all([refreshNow(), loadEngineers()]);
    } finally {
      setIsRetrying(false);
    }
  }, [refreshNow, loadEngineers]);

  const panelId = snapshot?.config.panelId ?? snapshot?.hardware.panel_id ?? 'PANEL-01';
  const timezone = snapshot?.config.timezone ?? 'Africa/Cairo';
  const hasFireEmergency =
    snapshot?.fire_alarm.state === 'ACTIVE' || snapshot?.fire_alarm.state === 'ACKNOWLEDGED';

  return (
    <div
      className="min-h-[100dvh] w-full flex flex-col vg-dot-grid overflow-x-hidden"
      style={{ backgroundColor: 'var(--vg-canvas)', color: 'var(--vg-text)' }}
      data-testid="mobile-pwa-root"
    >
      {/* 1. Sticky Mobile Header */}
      <MobileHeader
        panelId={panelId}
        wsState={wsState}
        isHardwareStale={isHardwareStale}
        onOpenProfile={() => setProfileOpen(true)}
      />

      {/* 2. Global Persistent Fire Emergency Strip (Highest Priority Across ALL 5 Tabs) */}
      {snapshot && hasFireEmergency && (
        <FireEmergencyStrip
          fireAlarm={snapshot.fire_alarm}
          sirenAutoplayBlocked={siren.autoplayBlocked}
          sirenMuted={effectiveSirenMuted}
          onToggleSirenMute={handleToggleSirenMute}
          onUnlockSiren={() => void siren.unlockAudio()}
          onOpenFireControl={() => {
            handleSelectTab('safety');
            scrollToFirePanel();
          }}
        />
      )}

      {/* 3. Live In-App Notification Toast */}
      <NotificationToast
        notification={toastNotification}
        onDismiss={() => setToastNotification(null)}
        onInspect={(category) => {
          const cat = category.toUpperCase();
          if (cat === 'FIRE' || cat === 'MAINTENANCE') {
            handleSelectTab('safety');
            if (cat === 'FIRE') {
              scrollToFirePanel();
            }
          } else if (cat === 'HEALTH') {
            handleSelectTab('assets');
          } else {
            handleSelectTab('alerts', { alertsSegment: 'notifications' });
          }
        }}
      />

      {/* 4. Main Centered Mobile Container */}
      <main className="flex-1 w-full max-w-lg mx-auto px-3 pt-3 pb-24 flex flex-col gap-3">
        {/* Android Native Full-Screen / Alarm Notification Permission Banner */}
        {androidNative &&
          nativeAlarmStatus &&
          (!nativeAlarmStatus.notificationsGranted || !nativeAlarmStatus.canUseFullScreenIntent) && (
            <div
              className="vg-card rounded-2xl p-3.5 border border-[#F59E0B]/50 flex flex-col gap-2.5"
              style={{ backgroundColor: 'rgba(245, 158, 11, 0.1)' }}
              data-testid="android-alarm-permission-banner"
            >
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" />
                <div className="min-w-0 text-xs">
                  <div className="font-extrabold text-[#F59E0B]">
                    {lang === 'ar'
                      ? 'يلزم تفعيل إشعارات إنذار الحريق'
                      : 'Fire Emergency Wake-Up Permission Needed'}
                  </div>
                  <p className="text-[11px] mt-0.5 leading-relaxed" style={{ color: 'var(--vg-text-secondary)' }}>
                    {lang === 'ar'
                      ? 'اسمح بإشعارات الشاشة الكاملة والتنبيهات لتشغيل صفارة الحريق تلقائياً فوق شاشة القفل.'
                      : 'Allow Full-Screen & Alarm Notifications so critical fire alarms can wake your phone and sound the siren over the lock screen.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={async () => {
                  const granted = await requestNativeNotificationPermission();
                  if (!granted || !nativeAlarmStatus.canUseFullScreenIntent) {
                    await openNativeFullScreenAlarmSettings();
                  }
                  const updated = await getNativeFireMonitorStatus();
                  setNativeAlarmStatus(updated);
                }}
                className="h-9 rounded-xl text-xs font-extrabold text-white bg-[#F59E0B] hover:bg-[#D97706] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <BellRing className="w-3.5 h-3.5" />
                <span>
                  {lang === 'ar'
                    ? 'منح صلاحية إشعارات الإنذار / الشاشة الكاملة'
                    : 'Grant Full-Screen / Alarm Notifications'}
                </span>
              </button>
            </div>
          )}

        {/* Compact Watchdog Banner when hardware is stale or WS is offline */}
        {isHardwareStale && !isHydrating && (
          <WatchdogBanner wsState={wsState} heartbeatAgeSeconds={heartbeatAgeSeconds} />
        )}

        {!snapshot ? (
          <div className="flex-1 flex items-center justify-center py-12">
            {!isHydrating && hydrationError ? (
              <div
                className="vg-card rounded-3xl p-6 w-full flex flex-col items-center text-center gap-3"
                data-testid="mobile-hydration-error-card"
              >
                <div className="w-12 h-12 rounded-2xl flex items-center justify-center bg-[#EF4444]/12 border border-[#EF4444]/30 text-[#EF4444]">
                  <WifiOff className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold">{t.onboarding.connectionErrorTitle}</h2>
                  <p
                    className="text-xs mt-1 leading-relaxed"
                    style={{ color: 'var(--vg-text-muted)' }}
                  >
                    {t.onboarding.connectionErrorSubtitle}
                  </p>
                </div>
                <div
                  className="vg-num text-[11px] px-3 py-1 rounded-lg border max-w-full truncate"
                  style={{
                    backgroundColor: 'var(--vg-surface-subtle)',
                    borderColor: 'var(--vg-border)',
                    color: 'var(--vg-text-subtle)',
                  }}
                >
                  {hydrationError}
                </div>
                <div className="mt-1 flex items-center gap-2 flex-wrap justify-center">
                  <button
                    type="button"
                    onClick={() => void handleRetryHydration()}
                    disabled={isRetrying}
                    data-testid="mobile-hydration-retry-btn"
                    className="inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-extrabold text-white bg-[#005EFF] hover:bg-[#004ED6] disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isRetrying ? 'animate-spin' : ''}`} />
                    <span>{t.onboarding.retryButton}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setServerModalOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-extrabold border cursor-pointer hover:bg-[var(--vg-surface-hover)] transition-colors"
                    style={{
                      backgroundColor: 'var(--vg-surface)',
                      borderColor: 'var(--vg-border-strong)',
                      color: 'var(--vg-text)',
                    }}
                  >
                    <Settings className="w-3.5 h-3.5 text-[#00B8E6]" />
                    <span>{lang === 'ar' ? 'إعدادات الخادم' : 'Server URL'}</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="vg-card rounded-2xl px-6 py-5 flex items-center gap-3 text-xs font-bold">
                <Loader2 className="w-5 h-5 text-[#005EFF] animate-spin" />
                <span>{t.onboarding.connecting}</span>
              </div>
            )}
          </div>
        ) : (
          <>
            {activeTab === 'overview' && (
              <OverviewTab
                snapshot={snapshot}
                effectiveSystemStatus={effectiveSystemStatus}
                nowMs={nowMs}
                isHardwareStale={isHardwareStale}
                doorOpenElapsedSeconds={doorOpenElapsedSeconds}
                latestUnauthorizedAlert={latestUnauthorizedAlert}
                onNavigateTab={handleSelectTab}
              />
            )}

            {activeTab === 'alerts' && (
              <AlertsAccessTab
                initialSegment={alertsSegment}
                timezone={timezone}
                latestNotification={latestNotification}
                recentAccessLogs={snapshot.recent_access_logs}
                onUnreadCountChanged={() => void refreshNow()}
              />
            )}

            {activeTab === 'assets' && (
              <AssetsTab
                components={snapshot.components}
                engineers={engineers}
                timezone={timezone}
                onComponentChanged={() => void refreshNow()}
              />
            )}

            {activeTab === 'engineers' && (
              <EngineersTab
                engineers={engineers}
                loading={loadingEngineers}
                onRefresh={loadEngineers}
              />
            )}

            {activeTab === 'safety' && (
              <SafetyMaintenanceTab
                fireAlarm={snapshot.fire_alarm}
                maintenance={snapshot.maintenance}
                engineers={engineers}
                timezone={timezone}
                onStateMutated={() => void refreshNow()}
                onOpenProfile={() => setProfileOpen(true)}
                sirenMuted={effectiveSirenMuted}
                sirenAutoplayBlocked={siren.autoplayBlocked}
                onToggleSirenMute={handleToggleSirenMute}
                onUnlockSiren={() => void siren.unlockAudio()}
              />
            )}
          </>
        )}
      </main>

      {/* 5. Sticky 5-Tab Bottom Navigation Bar (100% Unobstructed — No Floating ModeSwitcherPill) */}
      <MobileBottomNav
        activeTab={activeTab}
        onSelectTab={(tab) => handleSelectTab(tab)}
        unreadCount={snapshot?.unread_notifications ?? 0}
        hasFireEmergency={Boolean(hasFireEmergency)}
      />

      {/* 6. Self-Service My Profile Modal */}
      <ProfileModal
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        onProfileUpdated={() => void loadEngineers()}
        onOpenServerSettings={() => setServerModalOpen(true)}
      />

      {/* 7. Dynamic Server Connection Modal (Cloudflare Tunnel / LAN IP) */}
      <ServerConnectionModal
        open={serverModalOpen}
        onClose={() => setServerModalOpen(false)}
        onSaved={() => {
          void handleRetryHydration();
        }}
      />
    </div>
  );
}
