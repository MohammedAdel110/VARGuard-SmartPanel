import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessEventDataSchema,
  ComponentSchema,
  FireAlarmStateSchema,
  HardwareStatusSchema,
  MaintenanceScheduleSchema,
  NotificationEventDataSchema,
  SystemSnapshotSchema,
  TelemetryHistorySchema,
  TelemetryUpdateEventDataSchema,
  WsEnvelopeSchema,
  type AccessEventData,
  type NotificationEvent,
  type SystemSnapshot,
  type SystemStatus,
  type TelemetryPoint,
} from '../schemas/panel';
import {
  AUTH_TOKEN_CHANGED_EVENT,
  getStoredAuthToken,
} from '../context/AuthContext';
import { computeSystemStatus } from '../utils/format';
import {
  buildLiveWsUrl,
  resolveApiUrl,
  SERVER_URL_CHANGED_EVENT,
} from '../utils/serverUrl';

export type WsConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

export interface UnauthorizedAlertState {
  biometricId: string;
  message: string;
  timestamp: string;
}

export interface LivePanelState {
  snapshot: SystemSnapshot | null;
  telemetryHistory: TelemetryPoint[];
  wsState: WsConnectionState;
  isHydrating: boolean;
  hydrationError: string | null;
  nowMs: number;
  isHardwareStale: boolean;
  heartbeatAgeSeconds: number | null;
  doorOpenElapsedSeconds: number | null;
  effectiveSystemStatus: SystemStatus;
  latestUnauthorizedAlert: UnauthorizedAlertState | null;
  latestNotification: NotificationEvent | null;
  wakeEventSeq: number;
  refreshNow: () => Promise<void>;
}

const MAX_HISTORY_POINTS = 60;
const PING_INTERVAL_MS = 15_000;
const PONG_TIMEOUT_MS = 5_000;
const BASE_RECONNECT_MS = 1_000;
const MAX_RECONNECT_MS = 15_000;
const UNAUTHORIZED_ALERT_TTL_MS = 30_000;

function buildWsUrl(): string {
  return buildLiveWsUrl('/ws/live', getStoredAuthToken());
}

export function useLivePanel(): LivePanelState {
  const [snapshot, setSnapshot] = useState<SystemSnapshot | null>(null);
  const [telemetryHistory, setTelemetryHistory] = useState<TelemetryPoint[]>([]);
  const [wsState, setWsState] = useState<WsConnectionState>('connecting');
  const [isHydrating, setIsHydrating] = useState<boolean>(true);
  const [hydrationError, setHydrationError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [latestUnauthorizedAlert, setLatestUnauthorizedAlert] = useState<UnauthorizedAlertState | null>(null);
  const [latestNotification, setLatestNotification] = useState<NotificationEvent | null>(null);
  const [wakeEventSeq, setWakeEventSeq] = useState<number>(0);
  const [serverUrlEpoch, setServerUrlEpoch] = useState<number>(0);

  // Reconnect WebSocket & rehydrate immediately when Server URL or Auth token changes
  useEffect(() => {
    const onReconnectTrigger = () => {
      setServerUrlEpoch((e) => e + 1);
    };
    window.addEventListener(SERVER_URL_CHANGED_EVENT, onReconnectTrigger);
    window.addEventListener(AUTH_TOKEN_CHANGED_EVENT, onReconnectTrigger);
    return () => {
      window.removeEventListener(SERVER_URL_CHANGED_EVENT, onReconnectTrigger);
      window.removeEventListener(AUTH_TOKEN_CHANGED_EVENT, onReconnectTrigger);
    };
  }, []);

  // Clock offset (serverMs - clientMs) so watchdog handles minor client/server clock skew safely
  const serverClockOffsetMsRef = useRef<number>(0);
  const mountedRef = useRef<boolean>(false);
  const wsRef = useRef<WebSocket | null>(null);
  const connGenRef = useRef<number>(0);
  const reconnectAttemptRef = useRef<number>(0);
  const reconnectTimerRef = useRef<number | null>(null);
  const pingTimerRef = useRef<number | null>(null);
  const pongTimerRef = useRef<number | null>(null);

  const clearSocketTimers = useCallback(() => {
    if (pingTimerRef.current !== null) {
      window.clearInterval(pingTimerRef.current);
      pingTimerRef.current = null;
    }
    if (pongTimerRef.current !== null) {
      window.clearTimeout(pongTimerRef.current);
      pongTimerRef.current = null;
    }
  }, []);

  const syncServerClock = useCallback((serverIso: string | null | undefined) => {
    if (!serverIso) return;
    const serverMs = Date.parse(serverIso);
    if (!Number.isNaN(serverMs)) {
      serverClockOffsetMsRef.current = serverMs - Date.now();
    }
  }, []);

  const hydrateFromRest = useCallback(async () => {
    try {
      const token = getStoredAuthToken();
      const authHeaders: HeadersInit = token
        ? { Accept: 'application/json', Authorization: `Bearer ${token}` }
        : { Accept: 'application/json' };
      const [snapRes, histRes] = await Promise.all([
        fetch(resolveApiUrl('/api/v1/system/snapshot'), {
          headers: authHeaders,
          cache: 'no-store',
        }),
        fetch(resolveApiUrl(`/api/v1/telemetry/history?limit=${MAX_HISTORY_POINTS}`), {
          headers: authHeaders,
          cache: 'no-store',
        }),
      ]);

      if (!mountedRef.current) return;

      if (!snapRes.ok) {
        throw new Error(`Snapshot HTTP ${snapRes.status}`);
      }
      const rawSnap: unknown = await snapRes.json();
      const parsedSnap = SystemSnapshotSchema.safeParse(rawSnap);
      if (parsedSnap.success) {
        syncServerClock(parsedSnap.data.server_time);
        setSnapshot(parsedSnap.data);
        setHydrationError(null);
      } else {
        console.warn('[VARGuard] Invalid REST snapshot schema:', parsedSnap.error.flatten());
      }

      if (histRes.ok) {
        const rawHist: unknown = await histRes.json();
        const parsedHist = TelemetryHistorySchema.safeParse(rawHist);
        if (parsedHist.success) {
          setTelemetryHistory(parsedHist.data.slice(-MAX_HISTORY_POINTS));
        } else {
          console.warn('[VARGuard] Invalid telemetry history schema:', parsedHist.error.flatten());
        }
      }
    } catch (err) {
      if (!mountedRef.current) return;
      const msg = err instanceof Error ? err.message : 'Unable to reach panel backend';
      setHydrationError(msg);
      console.warn('[VARGuard] REST hydration failed:', msg);
    } finally {
      if (mountedRef.current) {
        setIsHydrating(false);
      }
    }
  }, [syncServerClock]);

  const handleWsMessage = useCallback(
    (rawData: string) => {
      let jsonParsed: unknown;
      try {
        jsonParsed = JSON.parse(rawData);
      } catch {
        console.warn('[VARGuard] Ignored non-JSON WebSocket frame');
        return;
      }

      const envResult = WsEnvelopeSchema.safeParse(jsonParsed);
      if (!envResult.success) {
        console.warn('[VARGuard] Ignored malformed WS envelope:', envResult.error.flatten());
        return;
      }

      const { event, timestamp, data } = envResult.data;
      syncServerClock(timestamp);

      switch (event) {
        case 'pong': {
          if (pongTimerRef.current !== null) {
            window.clearTimeout(pongTimerRef.current);
            pongTimerRef.current = null;
          }
          return;
        }

        case 'snapshot': {
          const res = SystemSnapshotSchema.safeParse(data);
          if (!res.success) {
            console.warn('[VARGuard] Malformed snapshot WS payload:', res.error.flatten());
            return;
          }
          syncServerClock(res.data.server_time);
          setSnapshot(res.data);
          setHydrationError(null);
          setIsHydrating(false);
          return;
        }

        case 'telemetry_update': {
          const res = TelemetryUpdateEventDataSchema.safeParse(data);
          if (!res.success) {
            console.warn('[VARGuard] Malformed telemetry_update payload:', res.error.flatten());
            return;
          }
          const payload = res.data;
          const nextPoint: TelemetryPoint = {
            recorded_at: payload.recorded_at,
            panel_id: payload.panel_id,
            source: payload.source,
            panel_voltage_v: payload.panel_voltage_v,
            panel_current_a: payload.panel_current_a,
            frequency_hz: payload.frequency_hz ?? null,
            power_factor: payload.power_factor ?? null,
            ambient_temp_c: payload.ambient_temp_c ?? null,
            thd_voltage_pct: payload.thd_voltage_pct ?? null,
          };

          setTelemetryHistory((prev) => [...prev, nextPoint].slice(-MAX_HISTORY_POINTS));

          setSnapshot((prev) => {
            if (!prev) return prev;
            const deltaByCode = new Map(payload.components.map((c) => [c.component_code, c]));
            const nextComponents = prev.components.map((comp) => {
              const d = deltaByCode.get(comp.code);
              if (!d) return comp;
              return {
                ...comp,
                soh_percent: d.soh_percent,
                remaining_useful_life_hours: d.remaining_useful_life_hours,
                remaining_useful_life_days: d.remaining_useful_life_days,
                stress_status: d.stress_status,
                last_voltage_v: d.voltage_v,
                last_current_a: d.current_a,
                last_temperature_c: d.temperature_c,
                last_thd_pct: d.thd_voltage_pct,
                last_acceleration_factor: d.acceleration_factor,
                is_energized: d.is_energized,
                updated_at: payload.recorded_at,
              };
            });

            const nextHw = {
              ...prev.hardware,
              hardware_online: true,
              status_banner: 'ONLINE',
              last_heartbeat_at: payload.recorded_at,
              data_age_seconds: 0,
              time_lapse_multiplier: payload.time_lapse_multiplier ?? prev.hardware.time_lapse_multiplier,
            };

            return {
              ...prev,
              server_time: payload.recorded_at,
              hardware: nextHw,
              components: nextComponents,
              latest_telemetry: nextPoint,
              system_status: computeSystemStatus({
                fireAlarm: prev.fire_alarm,
                hardwareOnline: true,
                access: prev.access,
                components: nextComponents,
                maintenance: prev.maintenance,
              }),
            };
          });
          return;
        }

        case 'access_event': {
          const res = AccessEventDataSchema.safeParse(data);
          if (!res.success) {
            console.warn('[VARGuard] Malformed access_event payload:', res.error.flatten());
            return;
          }
          const ev: AccessEventData = res.data;
          setWakeEventSeq((s) => s + 1);

          if (ev.event_type === 'UNAUTHORIZED_ATTEMPT') {
            setLatestUnauthorizedAlert({
              biometricId: ev.biometric_id || '',
              message: ev.message,
              timestamp,
            });
          } else if (ev.event_type === 'AUTHORIZED_OPEN' || ev.event_type === 'PANEL_CLOSED') {
            setLatestUnauthorizedAlert(null);
          }

          setSnapshot((prev) => {
            if (!prev) return prev;
            const isUnauthorized = ev.event_type === 'UNAUTHORIZED_ATTEMPT';
            const nextLog = {
              id: ev.log_id ?? Date.now(),
              timestamp,
              event_type: ev.event_type,
              engineer_name: isUnauthorized
                ? null
                : (ev.access_state.opened_by_name ?? prev.access.opened_by_name ?? null),
              engineer_role: isUnauthorized
                ? null
                : (ev.access_state.opened_by_role ?? prev.access.opened_by_role ?? null),
              engineer_photo_url: isUnauthorized
                ? null
                : (ev.access_state.opened_by_photo_url ?? prev.access.opened_by_photo_url ?? null),
              open_duration_seconds: ev.open_duration_seconds ?? null,
              message: ev.message,
            };
            return {
              ...prev,
              access: ev.access_state,
              recent_access_logs: [nextLog, ...prev.recent_access_logs].slice(0, 5),
              system_status: computeSystemStatus({
                fireAlarm: prev.fire_alarm,
                hardwareOnline: prev.hardware.hardware_online,
                access: ev.access_state,
                components: prev.components,
                maintenance: prev.maintenance,
              }),
            };
          });
          return;
        }

        case 'fire_alarm_update': {
          const res = FireAlarmStateSchema.safeParse(data);
          if (!res.success) {
            console.warn('[VARGuard] Malformed fire_alarm_update payload:', res.error.flatten());
            return;
          }
          const fireState = res.data;
          setWakeEventSeq((s) => s + 1);
          setSnapshot((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              fire_alarm: fireState,
              system_status: computeSystemStatus({
                fireAlarm: fireState,
                hardwareOnline: prev.hardware.hardware_online,
                access: prev.access,
                components: prev.components,
                maintenance: prev.maintenance,
              }),
            };
          });
          return;
        }

        case 'hardware_status':
        case 'config_update': {
          const res = HardwareStatusSchema.safeParse(data);
          if (!res.success) {
            console.warn(`[VARGuard] Malformed ${event} payload:`, res.error.flatten());
            return;
          }
          const hw = res.data;
          setSnapshot((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              hardware: hw,
              config: {
                ...prev.config,
                doorAjarThresholdSeconds: hw.door_ajar_threshold_seconds,
                hardwareHeartbeatTimeoutSeconds: hw.heartbeat_timeout_seconds,
                kioskIdleTimeoutSeconds: hw.kiosk_idle_timeout_seconds,
                timeLapseMultiplier: hw.time_lapse_multiplier,
              },
              system_status: computeSystemStatus({
                fireAlarm: prev.fire_alarm,
                hardwareOnline: hw.hardware_online,
                access: prev.access,
                components: prev.components,
                maintenance: prev.maintenance,
              }),
            };
          });
          return;
        }

        case 'maintenance_update': {
          const res = MaintenanceScheduleSchema.safeParse(data);
          if (!res.success) {
            console.warn('[VARGuard] Malformed maintenance_update payload:', res.error.flatten());
            return;
          }
          const maint = res.data;
          setSnapshot((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              maintenance: maint,
              system_status: computeSystemStatus({
                fireAlarm: prev.fire_alarm,
                hardwareOnline: prev.hardware.hardware_online,
                access: prev.access,
                components: prev.components,
                maintenance: maint,
              }),
            };
          });
          return;
        }

        case 'component_update': {
          const res = ComponentSchema.safeParse(data);
          if (!res.success) {
            console.warn('[VARGuard] Malformed component_update payload:', res.error.flatten());
            return;
          }
          const updated = res.data;
          setSnapshot((prev) => {
            if (!prev) return prev;
            const exists = prev.components.some((c) => c.id === updated.id);
            const nextComponents = exists
              ? prev.components.map((c) => (c.id === updated.id ? updated : c))
              : [...prev.components, updated].sort(
                  (a, b) => a.stage_number - b.stage_number || a.id - b.id,
                );
            return {
              ...prev,
              components: nextComponents,
              system_status: computeSystemStatus({
                fireAlarm: prev.fire_alarm,
                hardwareOnline: prev.hardware.hardware_online,
                access: prev.access,
                components: nextComponents,
                maintenance: prev.maintenance,
              }),
            };
          });
          return;
        }

        case 'notification': {
          const res = NotificationEventDataSchema.safeParse(data);
          if (!res.success) {
            console.warn('[VARGuard] Malformed notification payload:', res.error.flatten());
            return;
          }
          const notif = res.data;
          setLatestNotification(notif);
          if (notif.severity === 'CRITICAL') {
            setWakeEventSeq((s) => s + 1);
          }
          setSnapshot((prev) =>
            prev
              ? { ...prev, unread_notifications: prev.unread_notifications + (notif.is_read ? 0 : 1) }
              : prev,
          );
          return;
        }

        default:
          return;
      }
    },
    [syncServerClock],
  );

  // StrictMode-safe WebSocket lifecycle + initial REST hydration
  useEffect(() => {
    mountedRef.current = true;
    const myGen = ++connGenRef.current;

    void hydrateFromRest();

    const connect = (isReconnect: boolean) => {
      if (!mountedRef.current || connGenRef.current !== myGen) return;

      if (wsRef.current) {
        try {
          wsRef.current.onopen = null;
          wsRef.current.onmessage = null;
          wsRef.current.onclose = null;
          wsRef.current.onerror = null;
          wsRef.current.close();
        } catch {
          // ignore
        }
        wsRef.current = null;
      }
      clearSocketTimers();
      setWsState(isReconnect ? 'reconnecting' : 'connecting');

      let socket: WebSocket;
      try {
        socket = new WebSocket(buildWsUrl());
      } catch {
        scheduleReconnect();
        return;
      }
      wsRef.current = socket;

      socket.onopen = () => {
        if (!mountedRef.current || connGenRef.current !== myGen) {
          socket.close();
          return;
        }
        const wasReconnect = reconnectAttemptRef.current > 0;
        reconnectAttemptRef.current = 0;
        setWsState('connected');

        if (wasReconnect) {
          void hydrateFromRest();
        }

        // 15s ping / 5s pong keepalive
        clearSocketTimers();
        pingTimerRef.current = window.setInterval(() => {
          if (socket.readyState !== WebSocket.OPEN) return;
          try {
            socket.send('ping');
            if (pongTimerRef.current !== null) {
              window.clearTimeout(pongTimerRef.current);
            }
            pongTimerRef.current = window.setTimeout(() => {
              if (socket.readyState === WebSocket.OPEN) {
                console.warn('[VARGuard] WebSocket pong timeout (5s) — recycling connection');
                socket.close();
              }
            }, PONG_TIMEOUT_MS);
          } catch {
            socket.close();
          }
        }, PING_INTERVAL_MS);
      };

      socket.onmessage = (event: MessageEvent) => {
        if (!mountedRef.current || connGenRef.current !== myGen) return;
        if (typeof event.data === 'string') {
          handleWsMessage(event.data);
        }
      };

      socket.onerror = () => {
        // onclose always follows and manages reconnect cleanly
      };

      socket.onclose = () => {
        clearSocketTimers();
        if (!mountedRef.current || connGenRef.current !== myGen) return;
        setWsState('reconnecting');
        scheduleReconnect();
      };
    };

    const scheduleReconnect = () => {
      if (!mountedRef.current || connGenRef.current !== myGen) return;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      const attempt = reconnectAttemptRef.current++;
      const expDelay = Math.min(MAX_RECONNECT_MS, BASE_RECONNECT_MS * Math.pow(2, attempt));
      const jitter = expDelay * (Math.random() * 0.5 - 0.25); // ±25%
      const delayMs = Math.max(500, Math.round(expDelay + jitter));

      reconnectTimerRef.current = window.setTimeout(() => {
        reconnectTimerRef.current = null;
        connect(true);
      }, delayMs);
    };

    connect(false);

    return () => {
      mountedRef.current = false;
      connGenRef.current += 1;
      clearSocketTimers();
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (wsRef.current) {
        try {
          wsRef.current.onopen = null;
          wsRef.current.onmessage = null;
          wsRef.current.onclose = null;
          wsRef.current.onerror = null;
          wsRef.current.close();
        } catch {
          // ignore
        }
        wsRef.current = null;
      }
    };
  }, [clearSocketTimers, handleWsMessage, hydrateFromRest, serverUrlEpoch]);

  // Independent 1-second dual watchdog & clock tick
  useEffect(() => {
    const id = window.setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      setLatestUnauthorizedAlert((prev) => {
        if (!prev) return null;
        const ts = Date.parse(prev.timestamp);
        if (!Number.isNaN(ts) && now - ts > UNAUTHORIZED_ALERT_TTL_MS) {
          return null;
        }
        return prev;
      });
    }, 1000);

    return () => window.clearInterval(id);
  }, []);

  // Derive independent dual-watchdog staleness & live counters
  const derived = useMemo(() => {
    const approxServerNowMs = nowMs + serverClockOffsetMsRef.current;

    let heartbeatAgeSeconds: number | null = null;
    if (snapshot?.hardware.last_heartbeat_at) {
      const hbMs = Date.parse(snapshot.hardware.last_heartbeat_at);
      if (!Number.isNaN(hbMs)) {
        heartbeatAgeSeconds = Math.max(0, Math.floor((approxServerNowMs - hbMs) / 1000));
      }
    }

    const timeoutSec =
      snapshot?.hardware.heartbeat_timeout_seconds ??
      snapshot?.config.hardwareHeartbeatTimeoutSeconds ??
      10;

    const wsDisconnected = wsState !== 'connected';
    const backendSaysOffline = snapshot ? !snapshot.hardware.hardware_online : false;
    const heartbeatExpired =
      heartbeatAgeSeconds !== null ? heartbeatAgeSeconds > timeoutSec : Boolean(snapshot);

    const isHardwareStale = wsDisconnected || backendSaysOffline || heartbeatExpired;

    let doorOpenElapsedSeconds: number | null = null;
    if (
      snapshot &&
      (snapshot.access.door_state === 'OPEN' || snapshot.access.door_state === 'DOOR_AJAR') &&
      snapshot.access.opened_at
    ) {
      const openedMs = Date.parse(snapshot.access.opened_at);
      if (!Number.isNaN(openedMs)) {
        doorOpenElapsedSeconds = Math.max(0, Math.floor((approxServerNowMs - openedMs) / 1000));
      }
    }

    const effectiveSystemStatus: SystemStatus = snapshot
      ? computeSystemStatus({
          fireAlarm: snapshot.fire_alarm,
          hardwareOnline: !isHardwareStale,
          access: snapshot.access,
          components: snapshot.components,
          maintenance: snapshot.maintenance,
        })
      : 'HARDWARE_OFFLINE';

    return {
      heartbeatAgeSeconds,
      isHardwareStale,
      doorOpenElapsedSeconds,
      effectiveSystemStatus,
    };
  }, [nowMs, snapshot, wsState]);

  return {
    snapshot,
    telemetryHistory,
    wsState,
    isHydrating,
    hydrationError,
    nowMs,
    isHardwareStale: derived.isHardwareStale,
    heartbeatAgeSeconds: derived.heartbeatAgeSeconds,
    doorOpenElapsedSeconds: derived.doorOpenElapsedSeconds,
    effectiveSystemStatus: derived.effectiveSystemStatus,
    latestUnauthorizedAlert,
    latestNotification,
    wakeEventSeq,
    refreshNow: hydrateFromRest,
  };
}
