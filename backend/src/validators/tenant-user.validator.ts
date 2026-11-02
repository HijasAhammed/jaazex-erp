import { z } from 'zod';
import { registrationFields } from './auth.validator';

// The company registration schema adds cross-field GST checks; user creation reuses its base fields.
// Use base registration fields; GST-specific onboarding rules are intentionally excluded.

export const tenantUserId = z.string().uuid();
export const listTenantUsersSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
}).strict();
export const createTenantUserSchema = z.object({
  fullName: registrationFields.fullName,
  email: registrationFields.email.max(254),
  password: registrationFields.password.max(128),
  roleId: tenantUserId,
}).strict();
export const updateTenantUserSchema = z.object({
  fullName: registrationFields.fullName.optional(),
  roleId: tenantUserId.optional(),
  status: z.enum(['ACTIVE', 'INACTIVE', 'SUSPENDED']).optional(),
}).strict().refine(data => Object.keys(data).length > 0, 'No changes supplied');
export type CreateTenantUserInput = z.infer<typeof createTenantUserSchema>;
export type UpdateTenantUserInput = z.infer<typeof updateTenantUserSchema>;
