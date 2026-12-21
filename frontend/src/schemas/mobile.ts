import { z } from 'zod';
import { MaintenanceScheduleSchema } from './panel';

export const UserRoleSchema = z.enum(['SUPER_ADMIN', 'ADMIN', 'ENGINEER']);
export type UserRole = z.infer<typeof UserRoleSchema>;

export const EngineerSchema = z
  .object({
    id: z.number(),
    biometric_id: z.string(),
    full_name: z.string(),
    role: UserRoleSchema.catch('ENGINEER'),
    team: z.string().optional().default('Team A'),
    department: z.string(),
    email: z.string().nullable().optional().default(null),
    phone: z.string().nullable().optional().default(null),
    photo_url: z.string().nullable().optional().default(null),
    is_admin: z.boolean().optional().default(false),
    is_active: z.boolean(),
    created_at: z.string(),
    updated_at: z.string(),
  })
  .passthrough();

export const LoginResponseSchema = z.object({
  access_token: z.string(),
  token_type: z.literal('bearer'),
  user: EngineerSchema,
});

export const ChangePasswordResponseSchema = z
  .object({
    status: z.string(),
    message: z.string(),
    access_token: z.string().min(1),
    token_type: z.literal('bearer').optional().default('bearer'),
  })
  .passthrough();

export const BiometricRosterItemSchema = z.object({
  id: z.number(),
  biometric_id: z.string(),
  full_name: z.string(),
  is_active: z.boolean(),
});

export const AccessLogItemSchema = z
  .object({
    id: z.number(),
    timestamp: z.string().nullable(),
    event_type: z.string(),
    biometric_id: z.string().nullable().optional().default(null),
    auth_method: z.string().nullable().optional().default(null),
    engineer_id: z.number().nullable().optional().default(null),
    engineer_name: z.string().nullable().optional().default(null),
    engineer_role: z.string().nullable().optional().default(null),
    engineer_photo_url: z.string().nullable().optional().default(null),
    open_duration_seconds: z.number().nullable().optional().default(null),
    message: z.string(),
  })
  .passthrough();

export const NotificationItemSchema = z
  .object({
    id: z.number(),
    created_at: z.string().nullable(),
    category: z.string(),
    severity: z.string(),
    title: z.string(),
    message: z.string(),
    metadata: z.record(z.unknown()).optional().default({}),
    is_read: z.boolean().optional().default(false),
  })
  .passthrough();

export const MaintenanceLogItemSchema = z
  .object({
    id: z.number(),
    performed_at: z.string().nullable(),
    maintenance_type: z.string(),
    engineer_id: z.number().nullable().optional().default(null),
    engineer_name: z.string(),
    signature: z.string(),
    component_id: z.number().nullable().optional().default(null),
    component_code: z.string().nullable().optional().default(null),
    notes: z.string(),
    checklist: z.array(z.string()).optional().default([]),
  })
  .passthrough();

export const MaintenanceCompleteResponseSchema = z.object({
  log: MaintenanceLogItemSchema,
  schedule: MaintenanceScheduleSchema,
});

export const FireEventItemSchema = z
  .object({
    id: z.number(),
    timestamp: z.string().nullable(),
    action: z.string(),
    zone: z.string().nullable().optional().default(null),
    smoke_level_ppm: z.number().nullable().optional().default(null),
    engineer_id: z.number().nullable().optional().default(null),
    engineer_name: z.string().nullable().optional().default(null),
    notes: z.string().nullable().optional().default(null),
  })
  .passthrough();

export const PushConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
    vapid_public_key: z.string().nullable().optional().default(null),
  })
  .passthrough();

export type Engineer = z.infer<typeof EngineerSchema>;
export type LoginResponse = z.infer<typeof LoginResponseSchema>;
export type ChangePasswordResponse = z.infer<typeof ChangePasswordResponseSchema>;
export type BiometricRosterItem = z.infer<typeof BiometricRosterItemSchema>;
export type AccessLogItem = z.infer<typeof AccessLogItemSchema>;
export type NotificationItem = z.infer<typeof NotificationItemSchema>;
export type MaintenanceLogItem = z.infer<typeof MaintenanceLogItemSchema>;
export type MaintenanceCompleteResponse = z.infer<typeof MaintenanceCompleteResponseSchema>;
export type FireEventItem = z.infer<typeof FireEventItemSchema>;
export type PushConfig = z.infer<typeof PushConfigSchema>;

/**
 * Parse an array of REST items defensively so a single malformed record
 * never crashes an entire mobile tab.
 */
export function parseListDefensively<S extends z.ZodTypeAny>(
  schema: S,
  raw: unknown,
  label: string,
): z.output<S>[] {
  if (!Array.isArray(raw)) {
    console.warn(`[VARGuard] Expected array for ${label}`);
    return [];
  }
  const items: z.output<S>[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const parsed = schema.safeParse(raw[i]);
    if (parsed.success) {
      items.push(parsed.data);
    } else {
      console.warn(`[VARGuard] Skipped malformed ${label}[${i}]:`, parsed.error.flatten());
    }
  }
  return items;
}
