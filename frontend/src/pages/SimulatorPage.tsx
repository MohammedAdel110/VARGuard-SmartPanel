import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ApiError,
  panelApi,
  type SimulatorAuthMethod,
} from '../api/panelApi';
import { ModeSwitcherPill } from '../components/ModeSwitcherPill';
import { AccessControlSimCard } from '../components/simulator/AccessControlSimCard';
import { FireSensorSimCard } from '../components/simulator/FireSensorSimCard';
import { InjectionLogCard } from '../components/simulator/InjectionLogCard';
import { MiniStatusRibbon } from '../components/simulator/MiniStatusRibbon';
import { SimulatorKeysModal } from '../components/simulator/SimulatorKeysModal';
import { SimulatorTopBar } from '../components/simulator/SimulatorTopBar';
import { TelemetryEngineCard } from '../components/simulator/TelemetryEngineCard';
import { TimeLapseCard } from '../components/simulator/TimeLapseCard';
import {
  buildTelemetryPayload,
  createDefaultOverrides,
  DEFAULT_SLIDERS,
  SIMULATOR_PRESETS,
  type ComponentOverridesMap,
  type InjectionLogEntry,
  type SimulatorPresetId,
  type TelemetrySliders,
} from '../components/simulator/types';
import { useLanguage } from '../context/LanguageContext';
import { useLivePanel } from '../hooks/useLivePanel';
import type { BiometricRosterItem } from '../schemas/mobile';
import { formatFacilityClock } from '../utils/format';

const MAX_LOG_ENTRIES = 40;
const TELEMETRY_INTERVAL_MS = 2000;
const HEARTBEAT_INTERVAL_MS = 5000;

export function SimulatorPage() {
  const { t, lang } = useLanguage();
  const [keysModalOpen, setKeysModalOpen] = useState(false);
  const [keysModalNotice, setKeysModalNotice] = useState<string | null>(null);
  const pendingAuthRetryRef = useRef<(() => void) | null>(null);

  const openAuthModal = useCallback((notice?: string | null, retryFn?: () => void) => {
    setKeysModalNotice(notice ?? null);
    pendingAuthRetryRef.current = retryFn ?? null;
    setKeysModalOpen(true);
  }, []);
  const {
    snapshot,
    wsState,
    nowMs,
    isHardwareStale,
    doorOpenElapsedSeconds,
    effectiveSystemStatus,
  } = useLivePanel();

  const panelId = snapshot?.hardware.panel_id ?? snapshot?.config.panelId ?? 'PANEL-01';
  const timezone = snapshot?.config.timezone ?? 'Africa/Cairo';
  const components = snapshot?.components ?? [];
  const currentMultiplier = snapshot?.hardware.time_lapse_multiplier ?? 1;
  const heartbeatTimeoutSeconds =
    snapshot?.hardware.heartbeat_timeout_seconds ??
    snapshot?.config.hardwareHeartbeatTimeoutSeconds ??
    10;
  const doorAjarThresholdSeconds =
    snapshot?.hardware.door_ajar_threshold_seconds ??
    snapshot?.config.doorAjarThresholdSeconds ??
    300;

  // Telemetry & Heartbeat state
  const [sliders, setSliders] = useState<TelemetrySliders>(DEFAULT_SLIDERS);
  const [overrides, setOverrides] = useState<ComponentOverridesMap>(() => createDefaultOverrides());
  const [microJitter, setMicroJitter] = useState<boolean>(true);
  const [telemetryLoopRunning, setTelemetryLoopRunning] = useState<boolean>(false);
  const [heartbeatLoopRunning, setHeartbeatLoopRunning] = useState<boolean>(false);
  const [activePreset, setActivePreset] = useState<SimulatorPresetId | null>('nominal');
  const [framesSentCount, setFramesSentCount] = useState<number>(0);
  const [heartbeatsSentCount, setHeartbeatsSentCount] = useState<number>(0);
  const [sendingFrame, setSendingFrame] = useState<boolean>(false);
  const [sendingHeartbeat, setSendingHeartbeat] = useState<boolean>(false);

  // Watchdog Disconnect simulation state
  const [disconnectStartedAtMs, setDisconnectStartedAtMs] = useState<number | null>(null);

  // Time-Lapse state
  const [updatingSettings, setUpdatingSettings] = useState<boolean>(false);

  // Access Control state
  const [engineers, setEngineers] = useState<BiometricRosterItem[]>([]);
  const [loadingEngineers, setLoadingEngineers] = useState<boolean>(false);
  const [selectedBiometricId, setSelectedBiometricId] = useState<string>('');
  const [authMethod, setAuthMethod] = useState<SimulatorAuthMethod>('FINGERPRINT');
  const [unknownBiometricId, setUnknownBiometricId] = useState<string>('BIO-INTRUDER-999');
  const [accessBusy, setAccessBusy] = useState<boolean>(false);

  // Fire Sensor state
  const [fireZone, setFireZone] = useState<string>('Main Capacitor Compartment');
  const [smokePpm, setSmokePpm] = useState<number>(420);
  const [fireBusy, setFireBusy] = useState<boolean>(false);

  // Live Event Injection Log (capped at 40 entries, newest first)
  const [logEntries, setLogEntries] = useState<InjectionLogEntry[]>([]);

  // Refs for safe interval access & overlap protection
  const mountedRef = useRef<boolean>(true);
  const inFlightTelemetryRef = useRef<boolean>(false);
  const inFlightHeartbeatRef = useRef<boolean>(false);
  const uptimeStartRef = useRef<number>(Date.now());
  const logSeqRef = useRef<number>(0);
  const slidersRef = useRef<TelemetrySliders>(sliders);
  const overridesRef = useRef<ComponentOverridesMap>(overrides);
  const microJitterRef = useRef<boolean>(microJitter);
  const componentsRef = useRef(components);
  const panelIdRef = useRef(panelId);

  slidersRef.current = sliders;
  overridesRef.current = overrides;
  microJitterRef.current = microJitter;
  componentsRef.current = components;
  panelIdRef.current = panelId;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Ensure dynamic components from backend snapshot have entries in overrides
  useEffect(() => {
    if (components.length === 0) return;
    setOverrides((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const comp of components) {
        if (!next[comp.code]) {
          next[comp.code] = { isEnergized: true, tempOffsetC: 0, currentOffsetA: 0 };
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [components]);

  const appendLog = useCallback(
    (entry: Omit<InjectionLogEntry, 'id' | 'timestamp'>) => {
      if (!mountedRef.current) return;
      const seq = ++logSeqRef.current;
      const ts = formatFacilityClock(Date.now(), timezone, lang);
      setLogEntries((prev) =>
        [
          {
            ...entry,
            id: `log-${seq}-${Date.now()}`,
            timestamp: ts,
          },
          ...prev,
        ].slice(0, MAX_LOG_ENTRIES),
      );
    },
    [timezone, lang],
  );

  const handleApiError = useCallback(
    (
      err: unknown,
      meta: {
        method: 'POST' | 'PATCH' | 'GET';
        endpoint: string;
        action: string;
        keyKind: 'hardware' | 'admin';
      },
      retryFn?: () => void,
    ) => {
      const apiErr = err instanceof ApiError ? err : null;
      const status = apiErr ? apiErr.status : 0;
      const detail = apiErr
        ? apiErr.detail
        : err instanceof Error
          ? err.message
          : 'Unexpected simulator error';

      appendLog({
        method: meta.method,
        endpoint: meta.endpoint,
        action: meta.action,
        status,
        ok: false,
        detail,
      });

      if (apiErr?.isAuthError) {
        // Pause auto-loops on 401/403 so we don't spam auth errors while user unlocks keys
        setTelemetryLoopRunning(false);
        setHeartbeatLoopRunning(false);
        const notice =
          meta.keyKind === 'hardware'
            ? t.simulator.keysModal.authRequiredHardware
            : t.simulator.keysModal.authRequiredAdmin;
        openAuthModal(notice, retryFn);
      }
    },
    [appendLog, openAuthModal, t],
  );

  // Load enrolled biometric roster for /simulator door-open demos (works seamlessly without login)
  const loadEngineers = useCallback(async () => {
    setLoadingEngineers(true);
    try {
      const list = await panelApi.listSimulatorBiometricRoster();
      if (!mountedRef.current) return;
      setEngineers(list);
      const active = list.filter((e) => e.is_active);
      setSelectedBiometricId((prev) => {
        if (prev && active.some((e) => e.biometric_id === prev)) return prev;
        return active[0]?.biometric_id ?? '';
      });
    } catch (err) {
      if (!mountedRef.current) return;
      const detail = err instanceof Error ? err.message : 'Failed to load biometric roster';
      appendLog({
        method: 'GET',
        endpoint: '/api/v1/simulator/biometric-roster',
        action: 'Load Biometric Roster',
        status: err instanceof ApiError ? err.status : 0,
        ok: false,
        detail,
      });
    } finally {
      if (mountedRef.current) {
        setLoadingEngineers(false);
      }
    }
  }, [appendLog]);

  useEffect(() => {
    void loadEngineers();
  }, [loadEngineers]);

  // Auto-recover engineers list on late hydration / reconnect
  const engineersLoadedOnceRef = useRef<boolean>(false);
  useEffect(() => {
    if (engineers.length > 0) {
      engineersLoadedOnceRef.current = true;
      return;
    }
    if (wsState === 'connected' && snapshot && !loadingEngineers && !engineersLoadedOnceRef.current) {
      engineersLoadedOnceRef.current = true;
      void loadEngineers();
    }
  }, [wsState, snapshot, engineers.length, loadingEngineers, loadEngineers]);

  // Send single telemetry frame (with inFlight guard & optional override payload params)
  const sendTelemetryFrame = useCallback(
    async (opts?: {
      customSliders?: TelemetrySliders;
      customOverrides?: ComponentOverridesMap;
      silentManual?: boolean;
      actionLabel?: string;
    }) => {
      if (inFlightTelemetryRef.current) return;
      inFlightTelemetryRef.current = true;
      if (!opts?.silentManual) setSendingFrame(true);

      const payload = buildTelemetryPayload({
        panelId: panelIdRef.current,
        sliders: opts?.customSliders ?? slidersRef.current,
        overrides: opts?.customOverrides ?? overridesRef.current,
        components: componentsRef.current,
        microJitter: microJitterRef.current,
        sampleIntervalSeconds: TELEMETRY_INTERVAL_MS / 1000,
      });

      try {
        const res = await panelApi.sendTelemetry(payload);
        if (!mountedRef.current) return;
        setFramesSentCount((c) => c + 1);
        setDisconnectStartedAtMs(null);
        const statuses = res.components
          .map((c) => `${c.component_code}:${c.stress_status}`)
          .join(', ');
        appendLog({
          method: 'POST',
          endpoint: '/api/v1/hardware/telemetry',
          action: opts?.actionLabel ?? 'Telemetry Frame',
          status: 200,
          ok: true,
          detail: `${payload.panel_voltage_v}V / ${payload.panel_current_a}A / THD ${payload.thd_voltage_pct}%${statuses ? ` (${statuses})` : ''}`,
        });
      } catch (err) {
        if (!mountedRef.current) return;
        handleApiError(
          err,
          {
            method: 'POST',
            endpoint: '/api/v1/hardware/telemetry',
            action: opts?.actionLabel ?? 'Telemetry Frame',
            keyKind: 'hardware',
          },
          opts?.silentManual ? undefined : () => void sendTelemetryFrame(opts),
        );
      } finally {
        inFlightTelemetryRef.current = false;
        if (mountedRef.current && !opts?.silentManual) {
          setSendingFrame(false);
        }
      }
    },
    [appendLog, handleApiError],
  );

  // Send single heartbeat (with inFlight guard)
  const sendHeartbeatPing = useCallback(
    async (opts?: { silentManual?: boolean }) => {
      if (inFlightHeartbeatRef.current) return;
      inFlightHeartbeatRef.current = true;
      if (!opts?.silentManual) setSendingHeartbeat(true);

      const uptimeSec = Math.max(1, Math.floor((Date.now() - uptimeStartRef.current) / 1000));
      const cpuTemp = Math.round((45.5 + (Math.random() * 2 - 1) * 1.4) * 10) / 10;

      try {
        const res = await panelApi.sendHeartbeat({
          panel_id: panelIdRef.current,
          source: 'varguard-web-simulator',
          firmware_version: '1.0.0-sim',
          uptime_seconds: uptimeSec,
          cpu_temp_c: cpuTemp,
          timestamp: new Date().toISOString(),
        });
        if (!mountedRef.current) return;
        setHeartbeatsSentCount((c) => c + 1);
        setDisconnectStartedAtMs(null);
        appendLog({
          method: 'POST',
          endpoint: '/api/v1/hardware/heartbeat',
          action: 'Heartbeat',
          status: 200,
          ok: true,
          detail: `online=${res.hardware_online}, timeout=${res.heartbeat_timeout_seconds}s, CPU ${cpuTemp}°C`,
        });
      } catch (err) {
        if (!mountedRef.current) return;
        handleApiError(
          err,
          {
            method: 'POST',
            endpoint: '/api/v1/hardware/heartbeat',
            action: 'Heartbeat',
            keyKind: 'hardware',
          },
          opts?.silentManual ? undefined : () => void sendHeartbeatPing(opts),
        );
      } finally {
        inFlightHeartbeatRef.current = false;
        if (mountedRef.current && !opts?.silentManual) {
          setSendingHeartbeat(false);
        }
      }
    },
    [appendLog, handleApiError],
  );

  // Managed 2s telemetry loop
  useEffect(() => {
    if (!telemetryLoopRunning) return;
    void sendTelemetryFrame({ silentManual: true, actionLabel: 'Telemetry Stream' });
    const id = window.setInterval(() => {
      void sendTelemetryFrame({ silentManual: true, actionLabel: 'Telemetry Stream' });
    }, TELEMETRY_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [telemetryLoopRunning, sendTelemetryFrame]);

  // Managed 5s heartbeat loop
  useEffect(() => {
    if (!heartbeatLoopRunning) return;
    void sendHeartbeatPing({ silentManual: true });
    const id = window.setInterval(() => {
      void sendHeartbeatPing({ silentManual: true });
    }, HEARTBEAT_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [heartbeatLoopRunning, sendHeartbeatPing]);

  // Watchdog Disconnect countdown calculation
  const disconnectSecondsRemaining = useMemo(() => {
    if (disconnectStartedAtMs === null) return null;
    const elapsedSec = Math.floor(Math.max(0, nowMs - disconnectStartedAtMs) / 1000);
    return Math.max(0, heartbeatTimeoutSeconds - elapsedSec);
  }, [disconnectStartedAtMs, nowMs, heartbeatTimeoutSeconds]);

  const handleSimulateDisconnect = useCallback(() => {
    setTelemetryLoopRunning(false);
    setHeartbeatLoopRunning(false);
    setDisconnectStartedAtMs(Date.now());
    appendLog({
      method: 'POST',
      endpoint: '/api/v1/hardware/heartbeat',
      action: 'Watchdog Fault Test',
      status: 200,
      ok: true,
      detail: `Stopped telemetry & heartbeat loops — offline in ${heartbeatTimeoutSeconds}s`,
    });
  }, [appendLog, heartbeatTimeoutSeconds]);

  const handleResumeLink = useCallback(() => {
    setDisconnectStartedAtMs(null);
    setHeartbeatLoopRunning(true);
    setTelemetryLoopRunning(true);
  }, []);

  // Update simulator settings (Time-lapse multiplier / Door ajar threshold)
  const updateRuntimeSettings = useCallback(
    async (
      patch: { time_lapse_multiplier?: number; door_ajar_threshold_seconds?: number },
      actionLabel: string,
    ) => {
      setUpdatingSettings(true);
      try {
        const res = await panelApi.updateSimulatorSettings(patch);
        if (!mountedRef.current) return;
        appendLog({
          method: 'PATCH',
          endpoint: '/api/v1/simulator/settings',
          action: actionLabel,
          status: 200,
          ok: true,
          detail: `multiplier=${res.time_lapse_multiplier}×, door_ajar=${res.door_ajar_threshold_seconds}s`,
        });
      } catch (err) {
        if (!mountedRef.current) return;
        handleApiError(
          err,
          {
            method: 'PATCH',
            endpoint: '/api/v1/simulator/settings',
            action: actionLabel,
            keyKind: 'admin',
          },
          () => void updateRuntimeSettings(patch, actionLabel),
        );
      } finally {
        if (mountedRef.current) {
          setUpdatingSettings(false);
        }
      }
    },
    [appendLog, handleApiError],
  );

  // 1-Click Defense Presets
  const handleApplyPreset = useCallback(
    (presetId: SimulatorPresetId) => {
      const def = SIMULATOR_PRESETS[presetId];
      const nextSliders = { ...def.sliders };
      const baseOverrides = createDefaultOverrides(
        componentsRef.current.length > 0
          ? componentsRef.current.map((c) => c.code)
          : undefined,
      );
      const nextOverrides: ComponentOverridesMap = { ...baseOverrides };
      for (const [code, ov] of Object.entries(def.overrides)) {
        if (ov) {
          nextOverrides[code] = { ...ov };
        }
      }

      setActivePreset(presetId);
      setSliders(nextSliders);
      setOverrides(nextOverrides);
      slidersRef.current = nextSliders;
      overridesRef.current = nextOverrides;

      if (
        def.recommendedTimeLapse !== undefined &&
        Math.abs(currentMultiplier - def.recommendedTimeLapse) > 0.001
      ) {
        void updateRuntimeSettings(
          { time_lapse_multiplier: def.recommendedTimeLapse },
          `Preset ${presetId} Time-Lapse`,
        );
      }

      void sendTelemetryFrame({
        customSliders: nextSliders,
        customOverrides: nextOverrides,
        actionLabel: `Preset: ${presetId}`,
      });
    },
    [currentMultiplier, sendTelemetryFrame, updateRuntimeSettings],
  );

  // Access Control actions
  const handleAuthorizedOpen = useCallback(async () => {
    if (!selectedBiometricId) return;
    setAccessBusy(true);
    try {
      const res = await panelApi.sendAccessEvent({
        panel_id: panelIdRef.current,
        event_type: 'DOOR_OPEN',
        biometric_id: selectedBiometricId,
        auth_method: authMethod,
        timestamp: new Date().toISOString(),
      });
      if (!mountedRef.current) return;
      appendLog({
        method: 'POST',
        endpoint: '/api/v1/hardware/access',
        action: 'Authorized Door Open',
        status: 200,
        ok: true,
        detail: `${res.status} (${res.door_state}) — ${res.message}`,
      });
    } catch (err) {
      if (!mountedRef.current) return;
      handleApiError(
        err,
        {
          method: 'POST',
          endpoint: '/api/v1/hardware/access',
          action: 'Authorized Door Open',
          keyKind: 'hardware',
        },
        () => void handleAuthorizedOpen(),
      );
    } finally {
      if (mountedRef.current) setAccessBusy(false);
    }
  }, [selectedBiometricId, authMethod, appendLog, handleApiError]);

  const handleCloseDoor = useCallback(async () => {
    setAccessBusy(true);
    try {
      const res = await panelApi.sendAccessEvent({
        panel_id: panelIdRef.current,
        event_type: 'DOOR_CLOSED',
        timestamp: new Date().toISOString(),
      });
      if (!mountedRef.current) return;
      appendLog({
        method: 'POST',
        endpoint: '/api/v1/hardware/access',
        action: 'Close & Latch Door',
        status: 200,
        ok: true,
        detail: `${res.status} (${res.door_state}) — ${res.message}`,
      });
    } catch (err) {
      if (!mountedRef.current) return;
      handleApiError(
        err,
        {
          method: 'POST',
          endpoint: '/api/v1/hardware/access',
          action: 'Close & Latch Door',
          keyKind: 'hardware',
        },
        () => void handleCloseDoor(),
      );
    } finally {
      if (mountedRef.current) setAccessBusy(false);
    }
  }, [appendLog, handleApiError]);

  const handleUnauthorizedAttempt = useCallback(async () => {
    const bioId = unknownBiometricId.trim() || 'BIO-INTRUDER-999';
    setAccessBusy(true);
    try {
      const res = await panelApi.sendAccessEvent({
        panel_id: panelIdRef.current,
        event_type: 'UNAUTHORIZED_ATTEMPT',
        biometric_id: bioId,
        auth_method: authMethod,
        timestamp: new Date().toISOString(),
      });
      if (!mountedRef.current) return;
      appendLog({
        method: 'POST',
        endpoint: '/api/v1/hardware/access',
        action: 'Unauthorized Attempt',
        status: 200,
        ok: true,
        detail: `${res.status} (${bioId}, engineer=${res.engineer_name ?? 'null'}) — ${res.message}`,
      });
    } catch (err) {
      if (!mountedRef.current) return;
      handleApiError(
        err,
        {
          method: 'POST',
          endpoint: '/api/v1/hardware/access',
          action: 'Unauthorized Attempt',
          keyKind: 'hardware',
        },
        () => void handleUnauthorizedAttempt(),
      );
    } finally {
      if (mountedRef.current) setAccessBusy(false);
    }
  }, [unknownBiometricId, authMethod, appendLog, handleApiError]);

  // Fire Sensor actions
  const handleFireSignal = useCallback(
    async (triggered: boolean) => {
      setFireBusy(true);
      const cleanZone = fireZone.trim() || 'Main Capacitor Compartment';
      const actionLabel = triggered ? 'Fire GPIO HIGH' : 'Fire GPIO SAFE';
      try {
        const res = await panelApi.sendFireAlarm({
          panel_id: panelIdRef.current,
          sensor_triggered: triggered,
          zone: cleanZone,
          smoke_level_ppm: triggered ? smokePpm : 0,
          source: 'sim-gpio-pin-17',
          timestamp: new Date().toISOString(),
        });
        if (!mountedRef.current) return;
        appendLog({
          method: 'POST',
          endpoint: '/api/v1/hardware/fire-alarm',
          action: actionLabel,
          status: 200,
          ok: true,
          detail: `state=${res.state}, sensor_triggered=${res.sensor_triggered}, can_reset=${res.can_reset}`,
        });
      } catch (err) {
        if (!mountedRef.current) return;
        handleApiError(
          err,
          {
            method: 'POST',
            endpoint: '/api/v1/hardware/fire-alarm',
            action: actionLabel,
            keyKind: 'hardware',
          },
          () => void handleFireSignal(triggered),
        );
      } finally {
        if (mountedRef.current) setFireBusy(false);
      }
    },
    [fireZone, smokePpm, appendLog, handleApiError],
  );

  return (
    <div
      className="min-h-screen w-full flex flex-col vg-dot-grid overflow-x-hidden"
      style={{ backgroundColor: 'var(--vg-canvas)', color: 'var(--vg-text)' }}
      data-testid="simulator-page"
    >
      {/* Top Control Bar & Multi-Screen Defense Helper */}
      <SimulatorTopBar
        panelId={panelId}
        wsState={wsState}
        isHardwareStale={isHardwareStale}
        onOpenKeysModal={() => openAuthModal(null)}
      />

      {/* Main Content */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-3 sm:px-5 pt-4 pb-20 flex flex-col gap-4">
        {/* Page Heading */}
        <div className="flex flex-col gap-0.5">
          <h1 className="text-lg sm:text-xl font-extrabold tracking-tight">
            {t.simulator.pageTitle}
          </h1>
          <p className="text-xs sm:text-sm" style={{ color: 'var(--vg-text-muted)' }}>
            {t.simulator.pageSubtitle}
          </p>
        </div>

        {/* Live Mini-Status Ribbon */}
        <MiniStatusRibbon
          snapshot={snapshot}
          effectiveSystemStatus={effectiveSystemStatus}
          doorOpenElapsedSeconds={doorOpenElapsedSeconds}
        />

        {/* Primary 2-Column Simulator Grid */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          {/* Left Column (7 cols): Virtual RPi Telemetry Engine + Time-Lapse Accelerator */}
          <div className="xl:col-span-7 flex flex-col gap-4 min-w-0">
            <TelemetryEngineCard
              sliders={sliders}
              onChangeSliders={(next) => {
                setActivePreset(null);
                setSliders(next);
              }}
              overrides={overrides}
              onChangeOverride={(code, patch) => {
                setActivePreset(null);
                setOverrides((prev) => ({
                  ...prev,
                  [code]: {
                    ...(prev[code] ?? { isEnergized: true, tempOffsetC: 0, currentOffsetA: 0 }),
                    ...patch,
                  },
                }));
              }}
              onResetOffsets={() => {
                setActivePreset(null);
                setOverrides(
                  createDefaultOverrides(
                    components.length > 0 ? components.map((c) => c.code) : undefined,
                  ),
                );
              }}
              components={components}
              telemetryLoopRunning={telemetryLoopRunning}
              onToggleTelemetryLoop={() => {
                setDisconnectStartedAtMs(null);
                setTelemetryLoopRunning((v) => !v);
              }}
              heartbeatLoopRunning={heartbeatLoopRunning}
              onToggleHeartbeatLoop={() => {
                setDisconnectStartedAtMs(null);
                setHeartbeatLoopRunning((v) => !v);
              }}
              microJitter={microJitter}
              onToggleMicroJitter={() => setMicroJitter((v) => !v)}
              onSendSingleFrame={() => void sendTelemetryFrame()}
              onSendSingleHeartbeat={() => void sendHeartbeatPing()}
              isSimulatingDisconnect={disconnectStartedAtMs !== null}
              disconnectSecondsRemaining={disconnectSecondsRemaining}
              heartbeatTimeoutSeconds={heartbeatTimeoutSeconds}
              onSimulateDisconnect={handleSimulateDisconnect}
              onResumeLink={handleResumeLink}
              activePreset={activePreset}
              onApplyPreset={handleApplyPreset}
              framesSentCount={framesSentCount}
              heartbeatsSentCount={heartbeatsSentCount}
              sendingFrame={sendingFrame}
              sendingHeartbeat={sendingHeartbeat}
            />

            <TimeLapseCard
              currentMultiplier={currentMultiplier}
              updating={updatingSettings}
              onSelectMultiplier={(val) =>
                void updateRuntimeSettings({ time_lapse_multiplier: val }, `Set Aging ${val}×`)
              }
            />
          </div>

          {/* Right Column (5 cols): Biometric Access Simulator + Fire Sensor Simulator */}
          <div className="xl:col-span-5 flex flex-col gap-4 min-w-0">
            <FireSensorSimCard
              fireAlarm={snapshot?.fire_alarm ?? null}
              zone={fireZone}
              onChangeZone={setFireZone}
              smokePpm={smokePpm}
              onChangeSmokePpm={setSmokePpm}
              busy={fireBusy}
              onTriggerFireHigh={() => void handleFireSignal(true)}
              onClearFireSafe={() => void handleFireSignal(false)}
            />

            <AccessControlSimCard
              engineers={engineers}
              loadingEngineers={loadingEngineers}
              onReloadEngineers={() => void loadEngineers()}
              selectedBiometricId={selectedBiometricId}
              onSelectBiometricId={setSelectedBiometricId}
              authMethod={authMethod}
              onSelectAuthMethod={setAuthMethod}
              unknownBiometricId={unknownBiometricId}
              onChangeUnknownBiometricId={setUnknownBiometricId}
              doorAjarThresholdSeconds={doorAjarThresholdSeconds}
              busy={accessBusy || updatingSettings}
              onAuthorizedOpen={() => void handleAuthorizedOpen()}
              onCloseDoor={() => void handleCloseDoor()}
              onUnauthorizedAttempt={() => void handleUnauthorizedAttempt()}
              onSetDoorAjarThreshold={(sec) =>
                void updateRuntimeSettings(
                  { door_ajar_threshold_seconds: sec },
                  `Door-Ajar Threshold (${sec}s)`,
                )
              }
            />
          </div>
        </div>

        {/* Live Event Injection Log */}
        <InjectionLogCard
          entries={logEntries}
          onClear={() => setLogEntries([])}
        />
      </main>

      {/* Simulator Auth & Optional Hardware Key Modal */}
      <SimulatorKeysModal
        open={keysModalOpen}
        notice={keysModalNotice}
        onClose={() => {
          setKeysModalOpen(false);
          setKeysModalNotice(null);
          pendingAuthRetryRef.current = null;
        }}
        onAuthReady={() => {
          if (engineers.length === 0) {
            void loadEngineers();
          }
          const cb = pendingAuthRetryRef.current;
          pendingAuthRetryRef.current = null;
          if (cb) cb();
        }}
      />

      {/* Cleanly Docked Mode Switcher Pill (auto-hidden on ?strict=1) */}
      <ModeSwitcherPill />
    </div>
  );
}
