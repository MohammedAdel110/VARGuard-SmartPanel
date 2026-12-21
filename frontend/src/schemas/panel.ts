import { z } from 'zod';

export const PanelConfigSchema = z
  .object({
    brandName: z.string().default('VARGuard Smart Panel'),
    brandSubtitle: z.string().default('Smart Capacitor Bank Monitoring & Protection System'),
    panelId: z.string().default('PANEL-01'),
    panelLocation: z.string().default('Main LV Switchroom — Bay B2'),
    facilityName: z.string().default('Industrial Power Distribution Lab'),
    timezone: z.string().default('Africa/Cairo'),
    nominalSystemVoltageV: z.number().default(400),
    nominalFrequencyHz: z.number().default(50),
    kioskIdleTimeoutSeconds: z.number().positive().default(45),
    hardwareHeartbeatTimeoutSeconds: z.number().positive().default(10),
    accessDebounceWindowSeconds: z.number().default(3),
    doorAjarThresholdSeconds: z.number().positive().default(300),
    healthAlertThresholds: z.array(z.number()).default([70, 50, 30]),
    maintenanceDefaultIntervalDays: z.number().default(90),
    maintenanceDefaultIntervalHours: z.number().default(2160),
    timeLapseMultiplier: z.number().default(1),
    supportedLocales: z.array(z.string()).default(['en', 'ar']),
  })
  .passthrough();

export const HardwareStatusSchema = z
  .object({
    panel_id: z.string(),
    source: z.string().nullable(),
    firmware_version: z.string().nullable().optional(),
    hardware_online: z.boolean(),
    status_banner: z.string(),
    last_heartbeat_at: z.string().nullable(),
    data_age_seconds: z.number().nullable(),
    uptime_seconds: z.number().nullable().optional(),
    cpu_temp_c: z.number().nullable().optional(),
    time_lapse_multiplier: z.number(),
    door_ajar_threshold_seconds: z.number(),
    heartbeat_timeout_seconds: z.number(),
    kiosk_idle_timeout_seconds: z.number(),
  })
  .passthrough();

export const DoorStateSchema = z.enum(['CLOSED', 'OPEN', 'DOOR_AJAR']);

export const AccessStateSchema = z
  .object({
    door_state: DoorStateSchema,
    door_open: z.boolean().optional(),
    opened_at: z.string().nullable(),
    open_elapsed_seconds: z.number().nullable(),
    opened_by_engineer_id: z.number().nullable(),
    opened_by_name: z.string().nullable(),
    opened_by_role: z.string().nullable(),
    opened_by_photo_url: z.string().nullable(),
    ajar_alert_sent: z.boolean(),
    last_event_type: z.string().nullable(),
    last_event_at: z.string().nullable(),
  })
  .passthrough();

export const FireStateEnumSchema = z.enum(['NORMAL', 'ACTIVE', 'ACKNOWLEDGED']);

export const FireAlarmStateSchema = z
  .object({
    state: FireStateEnumSchema,
    sensor_triggered: z.boolean(),
    is_emergency: z.boolean(),
    requires_siren: z.boolean(),
    can_acknowledge: z.boolean(),
    can_reset: z.boolean(),
    zone: z.string().nullable(),
    smoke_level_ppm: z.number().nullable(),
    source: z.string().nullable(),
    triggered_at: z.string().nullable(),
    acknowledged_at: z.string().nullable(),
    acknowledged_by_engineer_id: z.number().nullable(),
    acknowledged_by_name: z.string().nullable(),
    last_reset_at: z.string().nullable(),
    last_reset_by_name: z.string().nullable(),
  })
  .passthrough();

export const MaintenanceStatusSchema = z.enum(['OK', 'DUE_SOON', 'OVERDUE']);

export const MaintenanceScheduleSchema = z
  .object({
    interval_days: z.number(),
    interval_operating_hours: z.number(),
    last_maintenance_at: z.string(),
    next_due_at: z.string(),
    days_remaining: z.number(),
    operating_hours_since_maintenance: z.number(),
    operating_hours_remaining: z.number(),
    status: MaintenanceStatusSchema,
    reminder_sent_for_cycle: z.boolean(),
  })
  .passthrough();

export const ComponentSchema = z
  .object({
    id: z.number(),
    code: z.string(),
    name: z.string(),
    component_type: z.string(),
    manufacturer: z.string(),
    model_number: z.string(),
    stage_number: z.number(),
    rated_voltage_v: z.number(),
    rated_current_a: z.number(),
    rated_capacitance_uf: z.number().nullable(),
    rated_kvar: z.number().nullable(),
    rated_inductance_mh: z.number().nullable(),
    detuning_factor_pct: z.number().nullable(),
    expected_life_hours: z.number(),
    rated_temp_c: z.number(),
    max_overvoltage_ratio: z.number(),
    max_overcurrent_ratio: z.number(),
    voltage_stress_exponent: z.number(),
    current_stress_exponent: z.number(),
    thermal_doubling_c: z.number(),
    harmonic_thd_limit_pct: z.number(),
    soh_percent: z.number(),
    consumed_life_hours: z.number(),
    remaining_useful_life_hours: z.number(),
    remaining_useful_life_days: z.number(),
    stress_status: z.string(),
    last_voltage_v: z.number(),
    last_current_a: z.number(),
    last_temperature_c: z.number(),
    last_thd_pct: z.number(),
    last_acceleration_factor: z.number(),
    is_energized: z.boolean(),
    installed_at: z.string().nullable(),
    last_replaced_at: z.string().nullable(),
    updated_at: z.string().nullable(),
  })
  .passthrough();

export const TelemetryPointSchema = z
  .object({
    id: z.number().optional(),
    recorded_at: z.string().nullable(),
    panel_id: z.string().optional(),
    source: z.string().optional(),
    panel_voltage_v: z.number(),
    panel_current_a: z.number(),
    frequency_hz: z.number().nullable().optional(),
    power_factor: z.number().nullable().optional(),
    ambient_temp_c: z.number().nullable().optional(),
    thd_voltage_pct: z.number().nullable().optional(),
  })
  .passthrough();

export const TelemetryHistorySchema = z.array(TelemetryPointSchema);

export const RecentAccessLogSchema = z
  .object({
    id: z.number(),
    timestamp: z.string().nullable(),
    event_type: z.string(),
    engineer_name: z.string().nullable(),
    engineer_role: z.string().nullable(),
    engineer_photo_url: z.string().nullable(),
    open_duration_seconds: z.number().nullable(),
    message: z.string(),
  })
  .passthrough();

export const SystemStatusSchema = z.enum([
  'NOMINAL',
  'MAINTENANCE_ATTENTION',
  'CRITICAL_HEALTH',
  'SECURITY_WARNING',
  'HARDWARE_OFFLINE',
  'FIRE_EMERGENCY',
]);

export const SystemSnapshotSchema = z
  .object({
    server_time: z.string(),
    system_status: SystemStatusSchema,
    config: PanelConfigSchema,
    hardware: HardwareStatusSchema,
    access: AccessStateSchema,
    fire_alarm: FireAlarmStateSchema,
    maintenance: MaintenanceScheduleSchema,
    components: z.array(ComponentSchema),
    latest_telemetry: TelemetryPointSchema.nullable(),
    unread_notifications: z.number(),
    recent_access_logs: z.array(RecentAccessLogSchema),
  })
  .passthrough();

// WebSocket specific event payloads
export const TelemetryComponentDeltaSchema = z
  .object({
    component_id: z.number(),
    component_code: z.string(),
    name: z.string().optional(),
    component_type: z.string().optional(),
    voltage_v: z.number(),
    current_a: z.number(),
    temperature_c: z.number(),
    thd_voltage_pct: z.number(),
    is_energized: z.boolean(),
    soh_percent: z.number(),
    remaining_useful_life_hours: z.number(),
    remaining_useful_life_days: z.number(),
    stress_status: z.string(),
    acceleration_factor: z.number(),
  })
  .passthrough();

export const TelemetryUpdateEventDataSchema = z
  .object({
    recorded_at: z.string(),
    panel_id: z.string(),
    source: z.string(),
    panel_voltage_v: z.number(),
    panel_current_a: z.number(),
    frequency_hz: z.number().nullable().optional(),
    power_factor: z.number().nullable().optional(),
    ambient_temp_c: z.number().nullable().optional(),
    thd_voltage_pct: z.number().nullable().optional(),
    time_lapse_multiplier: z.number().optional(),
    components: z.array(TelemetryComponentDeltaSchema).default([]),
  })
  .passthrough();

export const AccessEventDataSchema = z
  .object({
    event_type: z.string(),
    message: z.string(),
    biometric_id: z.string().optional(),
    open_duration_seconds: z.number().nullable().optional(),
    access_state: AccessStateSchema,
    log_id: z.number().optional(),
  })
  .passthrough();

export const NotificationEventDataSchema = z
  .object({
    id: z.number(),
    created_at: z.string(),
    category: z.string(),
    severity: z.string(),
    title: z.string(),
    message: z.string(),
    metadata: z.record(z.unknown()).default({}),
    is_read: z.boolean().default(false),
  })
  .passthrough();

export const WsEnvelopeSchema = z.object({
  event: z.string(),
  timestamp: z.string(),
  data: z.unknown(),
});

export type PanelConfig = z.infer<typeof PanelConfigSchema>;
export type HardwareStatus = z.infer<typeof HardwareStatusSchema>;
export type AccessState = z.infer<typeof AccessStateSchema>;
export type FireAlarmState = z.infer<typeof FireAlarmStateSchema>;
export type MaintenanceSchedule = z.infer<typeof MaintenanceScheduleSchema>;
export type PanelComponent = z.infer<typeof ComponentSchema>;
export type TelemetryPoint = z.infer<typeof TelemetryPointSchema>;
export type RecentAccessLog = z.infer<typeof RecentAccessLogSchema>;
export type SystemStatus = z.infer<typeof SystemStatusSchema>;
export type SystemSnapshot = z.infer<typeof SystemSnapshotSchema>;
export type NotificationEvent = z.infer<typeof NotificationEventDataSchema>;
export type AccessEventData = z.infer<typeof AccessEventDataSchema>;
