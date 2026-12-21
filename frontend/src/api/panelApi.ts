import { getStoredAuthToken, getStoredHardwareKey } from '../context/AuthContext';
import { resolveApiUrl } from '../utils/serverUrl';
import {
  AccessLogItemSchema,
  BiometricRosterItemSchema,
  ChangePasswordResponseSchema,
  EngineerSchema,
  FireEventItemSchema,
  LoginResponseSchema,
  MaintenanceCompleteResponseSchema,
  MaintenanceLogItemSchema,
  NotificationItemSchema,
  PushConfigSchema,
  parseListDefensively,
  type AccessLogItem,
  type BiometricRosterItem,
  type ChangePasswordResponse,
  type Engineer,
  type FireEventItem,
  type LoginResponse,
  type MaintenanceCompleteResponse,
  type MaintenanceLogItem,
  type NotificationItem,
  type PushConfig,
  type UserRole,
} from '../schemas/mobile';
import {
  ComponentSchema,
  FireAlarmStateSchema,
  MaintenanceScheduleSchema,
  type FireAlarmState,
  type MaintenanceSchedule,
  type PanelComponent,
} from '../schemas/panel';

export class ApiError extends Error {
  readonly status: number;
  readonly detail: string;
  readonly code: string;

  constructor(status: number, detail: string, code = 'api_error') {
    super(detail);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
    this.code = code;
  }

  get isAuthError(): boolean {
    return this.status === 401 || this.status === 403;
  }
}

let unauthorizedHandler: (() => void) | null = null;

export function registerUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

function formatValidationDetail(detail: unknown): string {
  if (typeof detail === 'string' && detail.trim()) {
    return detail.trim();
  }
  if (Array.isArray(detail)) {
    const messages = detail
      .map((item) => {
        if (!item || typeof item !== 'object') return null;
        const rec = item as { loc?: unknown[]; msg?: unknown };
        const msg = typeof rec.msg === 'string' ? rec.msg : '';
        const locParts = Array.isArray(rec.loc)
          ? rec.loc
              .filter((p) => p !== 'body' && p !== 'query' && p !== 'path')
              .map((p) => String(p))
          : [];
        const field = locParts.length > 0 ? `${locParts.join('.')}: ` : '';
        return msg ? `${field}${msg}` : null;
      })
      .filter((s): s is string => Boolean(s));
    if (messages.length > 0) {
      return messages.join(' • ');
    }
  }
  return '';
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  formData?: FormData;
  signal?: AbortSignal;
  includeAuth?: boolean;
  includeHardwareKey?: boolean;
  skipUnauthorizedRedirect?: boolean;
}

async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const {
    method = 'GET',
    body,
    formData,
    signal,
    includeAuth = true,
    includeHardwareKey = false,
    skipUnauthorizedRedirect = false,
  } = options;

  const headers = new Headers();
  headers.set('Accept', 'application/json');

  if (body !== undefined && !formData) {
    headers.set('Content-Type', 'application/json');
  }

  if (includeAuth) {
    const token = getStoredAuthToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  if (includeHardwareKey) {
    const hwKey = getStoredHardwareKey();
    if (hwKey) {
      headers.set('X-Hardware-Key', hwKey);
    }
  }

  const targetUrl = resolveApiUrl(path);
  let response: Response;
  try {
    response = await fetch(targetUrl, {
      method,
      headers,
      body: formData ?? (body !== undefined ? JSON.stringify(body) : undefined),
      cache: 'no-store',
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError(0, 'Request cancelled', 'aborted');
    }
    throw new ApiError(0, 'Network error — unable to reach panel backend.', 'network_error');
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const contentType = response.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');

  let parsedBody: unknown = null;
  if (isJson) {
    try {
      parsedBody = await response.json();
    } catch {
      parsedBody = null;
    }
  } else {
    try {
      parsedBody = await response.text();
    } catch {
      parsedBody = null;
    }
  }

  if (!response.ok) {
    let detail = '';
    let code = `http_${response.status}`;

    if (parsedBody && typeof parsedBody === 'object') {
      const rec = parsedBody as { detail?: unknown; message?: unknown; error?: unknown };
      if (typeof rec.error === 'string' && rec.error) {
        code = rec.error;
      }
      detail = formatValidationDetail(rec.detail);
      if (!detail && typeof rec.message === 'string' && rec.message.trim()) {
        detail = rec.message.trim();
      }
    } else if (typeof parsedBody === 'string' && parsedBody.trim()) {
      detail = parsedBody.trim().slice(0, 220);
    }

    if (!detail) {
      if (response.status === 401) {
        detail = 'Authentication required. Please sign in.';
      } else if (response.status === 403) {
        detail = 'You do not have permission to perform this action.';
      } else if (response.status === 404) {
        detail = 'Requested resource was not found.';
      } else if (response.status === 409) {
        detail = 'Action conflicts with current panel state.';
      } else if (response.status === 413) {
        detail = 'Uploaded file exceeds maximum allowed size (2 MB).';
      } else if (response.status === 422) {
        detail = 'Submitted values failed validation.';
      } else if (response.status === 429) {
        detail = 'Too many attempts. Please wait a moment and try again.';
      } else {
        detail = `Server returned HTTP ${response.status}.`;
      }
    }

    const isDeactivatedAccount =
      response.status === 403 && /inactive|deactivated/i.test(detail);
    if (
      (response.status === 401 || isDeactivatedAccount) &&
      !skipUnauthorizedRedirect &&
      includeAuth &&
      unauthorizedHandler
    ) {
      unauthorizedHandler();
    }

    throw new ApiError(response.status, detail, code);
  }

  return parsedBody as T;
}

// ---------------------------------------------------------------------------
// Request Payload Types (matched 1:1 to backend/app/schemas.py)
// ---------------------------------------------------------------------------

export interface DatasheetUpdatePayload {
  name?: string;
  manufacturer?: string;
  model_number?: string;
  stage_number?: number;
  rated_voltage_v?: number;
  rated_current_a?: number;
  rated_capacitance_uf?: number;
  rated_kvar?: number;
  rated_inductance_mh?: number;
  detuning_factor_pct?: number;
  expected_life_hours?: number;
  rated_temp_c?: number;
  max_overvoltage_ratio?: number;
  max_overcurrent_ratio?: number;
  voltage_stress_exponent?: number;
  current_stress_exponent?: number;
  thermal_doubling_c?: number;
  harmonic_thd_limit_pct?: number;
}

export interface ComponentReplacePayload {
  engineer_id?: number;
  signature: string;
  notes: string;
}

export interface EngineerCreatePayload {
  biometric_id: string;
  full_name: string;
  role: UserRole;
  team: string;
  department: string;
  email?: string | null;
  phone?: string | null;
  password: string;
  is_active: boolean;
}

export interface EngineerUpdatePayload {
  biometric_id?: string;
  full_name?: string;
  role?: UserRole;
  team?: string;
  department?: string;
  email?: string | null;
  phone?: string | null;
  password?: string;
  is_active?: boolean;
}

export interface ProfileSelfUpdatePayload {
  phone: string | null;
}

export interface ChangePasswordPayload {
  current_password: string;
  new_password: string;
}

export interface MaintenanceScheduleUpdatePayload {
  interval_days?: number;
  interval_operating_hours?: number;
}

export interface MaintenanceCompletePayload {
  engineer_id?: number;
  signature: string;
  maintenance_type: 'ROUTINE' | 'CORRECTIVE';
  notes: string;
  checklist: string[];
}

export interface FireAcknowledgePayload {
  engineer_id?: number;
  notes?: string | null;
}

export interface FireResetPayload {
  engineer_id?: number;
  notes: string;
  confirm_safe: true;
}

export interface PushSubscribePayload {
  endpoint: string;
  p256dh: string;
  auth: string;
  device_label?: string;
}

export interface HeartbeatRequestPayload {
  panel_id: string;
  source: string;
  firmware_version?: string;
  uptime_seconds?: number;
  cpu_temp_c?: number;
  timestamp?: string;
}

export interface HeartbeatResponse {
  status: string;
  hardware_online: boolean;
  server_time: string;
  heartbeat_timeout_seconds: number;
}

export interface ComponentTelemetryRequestItem {
  component_code: string;
  voltage_v: number;
  current_a: number;
  temperature_c: number;
  thd_voltage_pct: number;
  is_energized: boolean;
}

export interface TelemetryRequestPayload {
  panel_id: string;
  source: string;
  timestamp?: string;
  sample_interval_seconds: number;
  panel_voltage_v: number;
  panel_current_a: number;
  frequency_hz?: number;
  power_factor?: number;
  ambient_temp_c?: number;
  thd_voltage_pct?: number;
  components: ComponentTelemetryRequestItem[];
}

export interface TelemetryIngestResponse {
  status: string;
  recorded_at: string;
  time_lapse_multiplier: number;
  unmatched_components: string[];
  components: Array<{
    component_id: number;
    component_code: string;
    soh_percent: number;
    stress_status: string;
    acceleration_factor: number;
  }>;
}

export type SimulatorAuthMethod = 'FINGERPRINT' | 'FACE' | 'PIN' | 'RFID' | 'MANUAL_SIM';

export interface AccessEventRequestPayload {
  panel_id: string;
  event_type: 'DOOR_OPEN' | 'DOOR_CLOSED' | 'UNAUTHORIZED_ATTEMPT';
  biometric_id?: string | null;
  auth_method?: SimulatorAuthMethod | null;
  timestamp?: string;
}

export interface AccessEventIngestResponse {
  status: string;
  debounced: boolean;
  door_state: string;
  event_type: string;
  engineer_name: string | null;
  open_duration_seconds: number | null;
  message: string;
}

export interface FireAlarmRequestPayload {
  panel_id: string;
  sensor_triggered: boolean;
  zone: string;
  smoke_level_ppm?: number;
  source: string;
  timestamp?: string;
}

export interface FireAlarmIngestResponse {
  status: string;
  fire_state: string;
  state: string;
  sensor_triggered: boolean;
  is_emergency: boolean;
  can_acknowledge: boolean;
  can_reset: boolean;
  zone: string | null;
  smoke_level_ppm: number | null;
}

export interface SimulatorSettingsPayload {
  time_lapse_multiplier: number;
  door_ajar_threshold_seconds: number;
  heartbeat_timeout_seconds: number;
  kiosk_idle_timeout_seconds: number;
}

export interface SimulatorSettingsUpdatePayload {
  time_lapse_multiplier?: number;
  door_ajar_threshold_seconds?: number;
  heartbeat_timeout_seconds?: number;
  kiosk_idle_timeout_seconds?: number;
}

// ---------------------------------------------------------------------------
// Typed REST Endpoints
// ---------------------------------------------------------------------------

export const panelApi = {
  // Authentication & Self-Service Profile
  async login(identifier: string, password: string): Promise<LoginResponse> {
    const raw = await apiRequest<unknown>('/api/v1/auth/login', {
      method: 'POST',
      body: { identifier, password },
      includeAuth: false,
      skipUnauthorizedRedirect: true,
    });
    return LoginResponseSchema.parse(raw);
  },

  async getMe(): Promise<Engineer> {
    const raw = await apiRequest<unknown>('/api/v1/auth/me', {
      includeAuth: true,
      skipUnauthorizedRedirect: true,
    });
    return EngineerSchema.parse(raw);
  },

  async updateMyProfile(payload: ProfileSelfUpdatePayload): Promise<Engineer> {
    const raw = await apiRequest<unknown>('/api/v1/profile/me', {
      method: 'PATCH',
      body: payload,
    });
    return EngineerSchema.parse(raw);
  },

  async uploadMyPhoto(file: File): Promise<Engineer> {
    const fd = new FormData();
    fd.append('file', file);
    const raw = await apiRequest<unknown>('/api/v1/profile/me/photo', {
      method: 'POST',
      formData: fd,
    });
    return EngineerSchema.parse(raw);
  },

  async changePassword(payload: ChangePasswordPayload): Promise<ChangePasswordResponse> {
    const raw = await apiRequest<unknown>('/api/v1/auth/change-password', {
      method: 'POST',
      body: payload,
    });
    return ChangePasswordResponseSchema.parse(raw);
  },

  // Notifications & Web Push
  async listNotifications(params?: {
    category?: string;
    unreadOnly?: boolean;
    limit?: number;
  }): Promise<NotificationItem[]> {
    const qs = new URLSearchParams();
    if (params?.category) qs.set('category', params.category);
    if (params?.unreadOnly) qs.set('unread_only', 'true');
    qs.set('limit', String(params?.limit ?? 80));
    const raw = await apiRequest<unknown>(`/api/v1/notifications?${qs.toString()}`);
    return parseListDefensively(NotificationItemSchema, raw, 'notifications');
  },

  async markNotificationRead(id: number): Promise<void> {
    await apiRequest(`/api/v1/notifications/${id}/read`, { method: 'POST' });
  },

  async markAllNotificationsRead(): Promise<void> {
    await apiRequest('/api/v1/notifications/read-all', { method: 'POST' });
  },

  async getPushConfig(): Promise<PushConfig> {
    try {
      const raw = await apiRequest<unknown>('/api/v1/notifications/push-config');
      const parsed = PushConfigSchema.safeParse(raw);
      return parsed.success ? parsed.data : { enabled: false, vapid_public_key: null };
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        return { enabled: false, vapid_public_key: null };
      }
      throw err;
    }
  },

  async subscribeWebPush(payload: PushSubscribePayload): Promise<void> {
    await apiRequest('/api/v1/notifications/subscribe', {
      method: 'POST',
      body: payload,
    });
  },

  async unsubscribeWebPush(endpoint: string): Promise<void> {
    try {
      await apiRequest('/api/v1/notifications/unsubscribe', {
        method: 'POST',
        body: { endpoint },
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        return;
      }
      throw err;
    }
  },

  // Access Control Logs
  async listAccessLogs(limit = 60): Promise<AccessLogItem[]> {
    const raw = await apiRequest<unknown>(`/api/v1/access/logs?limit=${limit}`);
    return parseListDefensively(AccessLogItemSchema, raw, 'access_logs');
  },

  // Components & Datasheets
  async listComponents(): Promise<PanelComponent[]> {
    const raw = await apiRequest<unknown>('/api/v1/components');
    return parseListDefensively(ComponentSchema, raw, 'components');
  },

  async updateComponentDatasheet(
    componentId: number,
    payload: DatasheetUpdatePayload,
  ): Promise<PanelComponent> {
    const raw = await apiRequest<unknown>(`/api/v1/components/${componentId}/datasheet`, {
      method: 'PATCH',
      body: payload,
    });
    return ComponentSchema.parse(raw);
  },

  async replaceComponent(
    componentId: number,
    payload: ComponentReplacePayload,
  ): Promise<PanelComponent> {
    const raw = await apiRequest<unknown>(`/api/v1/components/${componentId}/replace`, {
      method: 'POST',
      body: payload,
    });
    return ComponentSchema.parse(raw);
  },

  // Engineers & Team
  async listEngineers(): Promise<Engineer[]> {
    const raw = await apiRequest<unknown>('/api/v1/engineers');
    return parseListDefensively(EngineerSchema, raw, 'engineers');
  },

  async createEngineer(payload: EngineerCreatePayload): Promise<Engineer> {
    const raw = await apiRequest<unknown>('/api/v1/engineers', {
      method: 'POST',
      body: payload,
    });
    return EngineerSchema.parse(raw);
  },

  async updateEngineer(engineerId: number, payload: EngineerUpdatePayload): Promise<Engineer> {
    const raw = await apiRequest<unknown>(`/api/v1/engineers/${engineerId}`, {
      method: 'PATCH',
      body: payload,
    });
    return EngineerSchema.parse(raw);
  },

  async uploadEngineerPhoto(engineerId: number, file: File): Promise<Engineer> {
    const fd = new FormData();
    fd.append('file', file);
    const raw = await apiRequest<unknown>(`/api/v1/engineers/${engineerId}/photo`, {
      method: 'POST',
      formData: fd,
    });
    return EngineerSchema.parse(raw);
  },

  async deleteEngineer(engineerId: number): Promise<void> {
    await apiRequest(`/api/v1/engineers/${engineerId}`, { method: 'DELETE' });
  },

  // Maintenance
  async getMaintenanceSchedule(): Promise<MaintenanceSchedule> {
    const raw = await apiRequest<unknown>('/api/v1/maintenance/schedule');
    return MaintenanceScheduleSchema.parse(raw);
  },

  async updateMaintenanceSchedule(
    payload: MaintenanceScheduleUpdatePayload,
  ): Promise<MaintenanceSchedule> {
    const raw = await apiRequest<unknown>('/api/v1/maintenance/schedule', {
      method: 'PATCH',
      body: payload,
    });
    return MaintenanceScheduleSchema.parse(raw);
  },

  async listMaintenanceLogs(limit = 50): Promise<MaintenanceLogItem[]> {
    const raw = await apiRequest<unknown>(`/api/v1/maintenance/logs?limit=${limit}`);
    return parseListDefensively(MaintenanceLogItemSchema, raw, 'maintenance_logs');
  },

  async completeMaintenance(
    payload: MaintenanceCompletePayload,
  ): Promise<MaintenanceCompleteResponse> {
    const raw = await apiRequest<unknown>('/api/v1/maintenance/complete', {
      method: 'POST',
      body: payload,
    });
    return MaintenanceCompleteResponseSchema.parse(raw);
  },

  // Fire Alarm Safety
  async getFireState(): Promise<FireAlarmState> {
    const raw = await apiRequest<unknown>('/api/v1/fire/state');
    return FireAlarmStateSchema.parse(raw);
  },

  async listFireEvents(limit = 30): Promise<FireEventItem[]> {
    const raw = await apiRequest<unknown>(`/api/v1/fire/events?limit=${limit}`);
    return parseListDefensively(FireEventItemSchema, raw, 'fire_events');
  },

  async acknowledgeFireAlarm(payload: FireAcknowledgePayload): Promise<FireAlarmState> {
    const raw = await apiRequest<unknown>('/api/v1/fire/acknowledge', {
      method: 'POST',
      body: payload,
    });
    return FireAlarmStateSchema.parse(raw);
  },

  async resetFireAlarm(payload: FireResetPayload): Promise<FireAlarmState> {
    const raw = await apiRequest<unknown>('/api/v1/fire/reset', {
      method: 'POST',
      body: payload,
    });
    return FireAlarmStateSchema.parse(raw);
  },

  // Hardware Ingestion & Simulator Controls
  async listSimulatorBiometricRoster(): Promise<BiometricRosterItem[]> {
    const raw = await apiRequest<unknown>('/api/v1/simulator/biometric-roster', {
      includeAuth: true,
      skipUnauthorizedRedirect: true,
    });
    return parseListDefensively(BiometricRosterItemSchema, raw, 'biometric_roster');
  },

  async sendHeartbeat(payload: HeartbeatRequestPayload): Promise<HeartbeatResponse> {
    return apiRequest<HeartbeatResponse>('/api/v1/hardware/heartbeat', {
      method: 'POST',
      body: payload,
      includeAuth: false,
      includeHardwareKey: true,
      skipUnauthorizedRedirect: true,
    });
  },

  async sendTelemetry(payload: TelemetryRequestPayload): Promise<TelemetryIngestResponse> {
    return apiRequest<TelemetryIngestResponse>('/api/v1/hardware/telemetry', {
      method: 'POST',
      body: payload,
      includeAuth: false,
      includeHardwareKey: true,
      skipUnauthorizedRedirect: true,
    });
  },

  async sendAccessEvent(payload: AccessEventRequestPayload): Promise<AccessEventIngestResponse> {
    return apiRequest<AccessEventIngestResponse>('/api/v1/hardware/access', {
      method: 'POST',
      body: payload,
      includeAuth: false,
      includeHardwareKey: true,
      skipUnauthorizedRedirect: true,
    });
  },

  async sendFireAlarm(payload: FireAlarmRequestPayload): Promise<FireAlarmIngestResponse> {
    return apiRequest<FireAlarmIngestResponse>('/api/v1/hardware/fire-alarm', {
      method: 'POST',
      body: payload,
      includeAuth: false,
      includeHardwareKey: true,
      skipUnauthorizedRedirect: true,
    });
  },

  async getSimulatorSettings(): Promise<SimulatorSettingsPayload> {
    return apiRequest<SimulatorSettingsPayload>('/api/v1/simulator/settings', {
      includeAuth: false,
      skipUnauthorizedRedirect: true,
    });
  },

  async updateSimulatorSettings(
    payload: SimulatorSettingsUpdatePayload,
  ): Promise<SimulatorSettingsPayload> {
    return apiRequest<SimulatorSettingsPayload>('/api/v1/simulator/settings', {
      method: 'PATCH',
      body: payload,
      includeAuth: true,
      skipUnauthorizedRedirect: true,
    });
  },
};
