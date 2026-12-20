import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { Layers, Loader2, RefreshCw, WifiOff } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useLivePanel } from '../hooks/useLivePanel';
import { useSirenAudio } from '../hooks/useSirenAudio';
import { OnboardingSplash } from '../components/OnboardingSplash';
import { ModeSwitcherPill } from '../components/ModeSwitcherPill';
import { KioskTopBar } from '../components/kiosk/KioskTopBar';
import { WatchdogBanner } from '../components/kiosk/WatchdogBanner';
import { BatteryHealthGauge } from '../components/kiosk/BatteryHealthGauge';
import { TelemetryPanel } from '../components/kiosk/TelemetryPanel';
import { AccessControlCard } from '../components/kiosk/AccessControlCard';
import { MaintenanceCard } from '../components/kiosk/MaintenanceCard';
import { CoverScreensaver } from '../components/kiosk/CoverScreensaver';
import { FireAlarmOverlay } from '../components/kiosk/FireAlarmOverlay';

const ONBOARDING_SESSION_KEY = 'varguard.onboardingSeen';

function shouldShowInitialOnboarding(): boolean {
  try {
    return sessionStorage.getItem(ONBOARDING_SESSION_KEY) !== '1';
  } catch {
    return true;
  }
}

export function KioskPage() {
  const { t } = useLanguage();
  const {
    snapshot,
    telemetryHistory,
    wsState,
    isHydrating,
    hydrationError,
    nowMs,
    isHardwareStale,
    heartbeatAgeSeconds,
    doorOpenElapsedSeconds,
    effectiveSystemStatus,
    latestUnauthorizedAlert,
    wakeEventSeq,
    refreshNow,
  } = useLivePanel();

  const [showOnboarding, setShowOnboarding] = useState<boolean>(shouldShowInitialOnboarding);
  const [onboardingRunId, setOnboardingRunId] = useState<number>(1);
  const [isCoverMode, setIsCoverMode] = useState<boolean>(false);
  const [isRetrying, setIsRetrying] = useState<boolean>(false);

  const handleRetryHydration = useCallback(async () => {
    setIsRetrying(true);
    try {
      await refreshNow();
    } finally {
      setIsRetrying(false);
    }
  }, [refreshNow]);

  const isFireEmergency =
    snapshot?.fire_alarm.state === 'ACTIVE' || snapshot?.fire_alarm.state === 'ACKNOWLEDGED';
  const requiresSiren = snapshot?.fire_alarm.state === 'ACTIVE';

  const siren = useSirenAudio(Boolean(requiresSiren));

  const idleTimerRef = useRef<number | null>(null);
  const lastWakeSeqRef = useRef<number>(wakeEventSeq);

  const completeOnboarding = useCallback(() => {
    try {
      sessionStorage.setItem(ONBOARDING_SESSION_KEY, '1');
    } catch {
      // ignore storage errors
    }
    setShowOnboarding(false);
  }, []);

  const handleReplayIntro = useCallback(() => {
    if (isFireEmergency) return;
    setIsCoverMode(false);
    setOnboardingRunId((id) => id + 1);
    setShowOnboarding(true);
  }, [isFireEmergency]);

  // Safety Override Rule: Immediately bypass Onboarding & Cover Mode on ANY active/acknowledged fire emergency
  useEffect(() => {
    if (isFireEmergency) {
      setShowOnboarding(false);
      setIsCoverMode(false);
    }
  }, [isFireEmergency]);

  // Instant Cover Mode wake on incoming access_event, fire_alarm_update, or critical notification
  useEffect(() => {
    if (wakeEventSeq !== lastWakeSeqRef.current) {
      lastWakeSeqRef.current = wakeEventSeq;
      setIsCoverMode(false);
    }
  }, [wakeEventSeq]);

  // Kiosk Idle Timeout -> auto-enter Cover Mode (disabled during Onboarding, Cover, or Fire Emergency)
  const idleTimeoutSeconds =
    snapshot?.config.kioskIdleTimeoutSeconds ??
    snapshot?.hardware.kiosk_idle_timeout_seconds ??
    45;

  useEffect(() => {
    if (showOnboarding || isCoverMode || isFireEmergency) {
      if (idleTimerRef.current !== null) {
        window.clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
      return;
    }

    const resetIdleTimer = () => {
      if (idleTimerRef.current !== null) {
        window.clearTimeout(idleTimerRef.current);
      }
      idleTimerRef.current = window.setTimeout(() => {
        setIsCoverMode(true);
      }, Math.max(5, idleTimeoutSeconds) * 1000);
    };

    resetIdleTimer();

    const events: (keyof WindowEventMap)[] = ['pointerdown', 'mousemove', 'keydown', 'touchstart', 'wheel'];
    events.forEach((ev) => window.addEventListener(ev, resetIdleTimer, { passive: true }));

    return () => {
      if (idleTimerRef.current !== null) {
        window.clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
      events.forEach((ev) => window.removeEventListener(ev, resetIdleTimer));
    };
  }, [idleTimeoutSeconds, isCoverMode, isFireEmergency, showOnboarding]);

  const panelId = snapshot?.config.panelId ?? snapshot?.hardware.panel_id ?? 'PANEL-01';
  const panelLocation = snapshot?.config.panelLocation ?? 'Main LV Switchroom — Bay B2';
  const timezone = snapshot?.config.timezone ?? 'Africa/Cairo';
  const timeLapseMultiplier = snapshot?.hardware.time_lapse_multiplier ?? 1;

  return (
    <div
      className="min-h-screen lg:h-screen lg:overflow-hidden flex flex-col p-2.5 sm:p-3.5 gap-2.5 sm:gap-3 vg-dot-grid relative"
      style={{ backgroundColor: 'var(--vg-canvas)', color: 'var(--vg-text)' }}
      data-testid="kiosk-root"
    >
      {/* 1. Fire Alarm Full-Screen Crisis Takeover (Absolute Highest Priority — Non-Dismissible) */}
      {isFireEmergency && snapshot && (
        <FireAlarmOverlay
          fireAlarm={snapshot.fire_alarm}
          panelId={panelId}
          timezone={timezone}
          sirenMuted={siren.isMuted}
          autoplayBlocked={siren.autoplayBlocked}
          onToggleMute={siren.toggleMute}
          onUnlockAudio={() => void siren.unlockAudio()}
        />
      )}

      {/* 2. Cinematic GSAP VARGuard Logo-Assembly Onboarding Splash */}
      <AnimatePresence>
        {!isFireEmergency && showOnboarding && (
          <OnboardingSplash
            key={onboardingRunId}
            wsState={wsState}
            hasSnapshot={snapshot !== null}
            hardwareOnline={Boolean(snapshot && !isHardwareStale)}
            panelId={panelId}
            onComplete={completeOnboarding}
          />
        )}
      </AnimatePresence>

      {/* 3. Sleek Cover / Screensaver Mode */}
      <AnimatePresence>
        {!isFireEmergency && !showOnboarding && isCoverMode && (
          <CoverScreensaver
            panelId={panelId}
            panelLocation={panelLocation}
            timezone={timezone}
            nowMs={nowMs}
            systemStatus={effectiveSystemStatus}
            onWake={() => setIsCoverMode(false)}
          />
        )}
      </AnimatePresence>

      {/* 4. Top Industrial HMI Header Bar */}
      <KioskTopBar
        panelId={panelId}
        timezone={timezone}
        nowMs={nowMs}
        wsState={wsState}
        isHardwareStale={isHardwareStale}
        effectiveSystemStatus={effectiveSystemStatus}
        timeLapseMultiplier={timeLapseMultiplier}
        sirenMuted={siren.isMuted}
        onToggleMute={siren.toggleMute}
        onUnlockAudio={() => void siren.unlockAudio()}
        onReplayIntro={handleReplayIntro}
        onEnterCover={() => setIsCoverMode(true)}
      />

      {/* 5. Dual-Watchdog Stale Data / Hardware Offline Banner */}
      {isHardwareStale && !isHydrating && (
        <WatchdogBanner wsState={wsState} heartbeatAgeSeconds={heartbeatAgeSeconds} />
      )}

      {/* 6. Main Live HMI Dashboard Grid (Zero Awkward Scrolling on 1280x800 & 1080p) */}
      {!snapshot ? (
        <main className="flex-1 flex items-center justify-center p-4">
          {!isHydrating && hydrationError ? (
            <div
              className="vg-card rounded-2xl p-6 max-w-md w-full flex flex-col items-center text-center gap-3"
              data-testid="hydration-error-card"
            >
              <div className="w-12 h-12 rounded-2xl flex items-center justify-center bg-[#EF4444]/12 border border-[#EF4444]/30 text-[#EF4444]">
                <WifiOff className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-base font-extrabold" style={{ color: 'var(--vg-text)' }}>
                  {t.onboarding.connectionErrorTitle}
                </h2>
                <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--vg-text-muted)' }}>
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
                title={hydrationError}
              >
                {hydrationError}
              </div>
              <button
                type="button"
                onClick={() => void handleRetryHydration()}
                disabled={isRetrying}
                data-testid="hydration-retry-btn"
                className="mt-1 inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold text-white bg-[#005EFF] hover:bg-[#004ED6] disabled:opacity-60 transition-colors cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRetrying ? 'animate-spin' : ''}`} />
                <span>{t.onboarding.retryButton}</span>
              </button>
            </div>
          ) : (
            <div className="vg-card rounded-2xl px-6 py-5 flex items-center gap-3 text-sm font-semibold">
              <Loader2 className="w-5 h-5 text-[#005EFF] animate-spin" />
              <span>{t.onboarding.connecting}</span>
            </div>
          )}
        </main>
      ) : (
        <main className="flex-1 min-h-0 flex flex-col gap-2.5 sm:gap-3 lg:overflow-y-auto">
          {/* Row 1: Capacitor Bank & Detuned Reactor Health Gauges */}
          <section className="shrink-0 flex flex-col gap-2" aria-label={t.health.sectionTitle}>
            <div className="flex items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2 min-w-0">
                <Layers className="w-4 h-4 text-[#005EFF] shrink-0" />
                <h1 className="text-xs sm:text-sm font-extrabold tracking-tight truncate">
                  {t.health.sectionTitle}
                </h1>
              </div>
              <span
                className="hidden md:inline text-[11px] font-medium truncate"
                style={{ color: 'var(--vg-text-muted)' }}
              >
                {t.health.sectionSubtitle}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
              {snapshot.components.map((comp) => (
                <BatteryHealthGauge key={comp.id} component={comp} stale={isHardwareStale} />
              ))}
            </div>
          </section>

          {/* Row 2: Live Electrical Telemetry (8 cols) + Access Control & Maintenance (4 cols) */}
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5 sm:gap-3">
            <div className="lg:col-span-8 min-h-0 flex flex-col">
              <TelemetryPanel
                latest={snapshot.latest_telemetry}
                history={telemetryHistory}
                timezone={timezone}
                stale={isHardwareStale}
              />
            </div>

            <div className="lg:col-span-4 min-h-0 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 lg:grid-rows-[1.05fr_0.95fr] gap-2.5">
              <AccessControlCard
                access={snapshot.access}
                recentLogs={snapshot.recent_access_logs}
                doorOpenElapsedSeconds={doorOpenElapsedSeconds}
                unauthorizedAlert={latestUnauthorizedAlert}
                timezone={timezone}
              />
              <MaintenanceCard maintenance={snapshot.maintenance} timezone={timezone} />
            </div>
          </div>
        </main>
      )}

      {/* Discreet Mode Switcher Pill (docked cleanly with zero card overlap; auto-hidden on ?strict=1) */}
      <ModeSwitcherPill inline hidden={showOnboarding || isCoverMode || isFireEmergency} />
    </div>
  );
}
