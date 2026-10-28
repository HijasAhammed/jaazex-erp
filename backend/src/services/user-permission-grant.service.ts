import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../config/database';
import { Roles } from '../constants/roles';
import { INITIAL_PERMISSIONS } from '../constants/permissions';
import { AppError } from '../utils/app-error';
import { transactionLock } from './stock-write.service';

// Expanding this privileged allowlist requires a separate reviewed change.
export const grantableUserPermissions = [
  'supplier_invoices.read', 'supplier_invoices.create', 'supplier_invoices.finalize',
  'supplier_payments.read', 'supplier_payments.create',
  // Explicitly reviewed tenant-scoped financial permissions; never auto-granted by signup or a deploy.
  'expenses.read', 'expenses.create', 'expenses.update',
] as const;
const id = z.string().uuid().transform(value => value.toLowerCase());
const inputSchema = z.object({
  companyId: id, userId: id,
  permissions: z.array(z.enum(grantableUserPermissions)).min(1).max(grantableUserPermissions.length)
    .refine(values => new Set(values).size === values.length, 'Duplicate permission requested'),
  reason: z.string().trim().min(10).max(500),
}).strict();
const authoritySchema = z.object({ authorized: z.literal(true), actorUserId: id }).strict();

export class UserPermissionGrantService {
  // Internal only: never bind authority to a request body or expose this as a tenant route.
  static async provision(input: z.input<typeof inputSchema>, authority: { authorized: boolean; actorUserId: string }) {
    if (authority?.authorized !== true) throw AppError.forbidden('Explicit operator authorization is required', 'USER_GRANT_NOT_AUTHORIZED');
    const operator = authoritySchema.parse(authority); const data = inputSchema.parse(input);
    return prisma.$transaction(async tx => {
      await transactionLock(tx, `jaazex:user-permission-grants:${data.companyId}:${data.userId}`);
      const ids = [...new Set([operator.actorUserId, data.userId])].sort();
      await tx.$queryRaw`SELECT "id" FROM "users" WHERE "id" IN (${Prisma.join(ids)}) ORDER BY "id" FOR SHARE`;
      const actor = await tx.user.findUnique({ where: { id: operator.actorUserId }, include: { role: true, company: true } });
      if (!actor || actor.status !== 'ACTIVE' || actor.company.status !== 'ACTIVE' || actor.role.name !== Roles.SUPER_ADMIN) {
        throw AppError.forbidden('An active platform administrator must authorize user grants', 'USER_GRANT_ACTOR_FORBIDDEN');
      }
      const user = await tx.user.findUnique({ where: { id: data.userId }, include: { role: true, company: true } });
      if (!user || user.companyId !== data.companyId || user.company.id !== data.companyId) {
        throw AppError.notFound('Target user is not in the specified company', 'USER_GRANT_TARGET_NOT_FOUND');
      }
      if (user.status !== 'ACTIVE' || user.company.status !== 'ACTIVE' || user.role.name === Roles.SUPER_ADMIN) {
        throw AppError.forbidden('Grants require an active customer tenant user', 'USER_GRANT_TARGET_FORBIDDEN');
      }
      const created: string[] = []; const existing: string[] = []; const grantIds: string[] = [];
      for (const name of [...data.permissions].sort()) {
        const definition = INITIAL_PERMISSIONS.find(row => row.name === name);
        if (!definition) throw AppError.internal('Permission definition unavailable', 'USER_GRANT_DEFINITION_UNAVAILABLE');
        const permission = await tx.permission.upsert({ where: { name }, update: {}, create: definition });
        if (permission.module !== definition.module) throw AppError.conflict('Permission module definition is inconsistent', 'USER_GRANT_DEFINITION_CONFLICT');
        const found = await tx.userPermissionGrant.findUnique({ where: { companyId_userId_permissionId: {
          companyId: data.companyId, userId: data.userId, permissionId: permission.id } } });
        if (found) { existing.push(name); grantIds.push(found.id); continue; }
        const grant = await tx.userPermissionGrant.create({ data: { companyId: data.companyId, userId: data.userId,
          permissionId: permission.id, grantedByUserId: actor.id, reason: data.reason } });
        created.push(name); grantIds.push(grant.id);
      }
      if (created.length) {
        // Mandatory audit: do not use the best-effort AuditService logger here.
        await tx.auditLog.create({ data: { companyId: data.companyId, userId: actor.id, event: 'TENANT_USER_PERMISSIONS_GRANTED',
          details: { targetUserId: user.id, permissionNames: created, grantIds, reason: data.reason, method: 'explicit-internal-platform-administrator' } } });
      }
      return { companyId: data.companyId, userId: user.id, created, existing, grantIds };
    }, { maxWait: 10000, timeout: 20000 });
  }
}
