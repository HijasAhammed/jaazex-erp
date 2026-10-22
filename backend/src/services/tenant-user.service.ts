import { Prisma } from '@prisma/client';
import { prisma } from '../config/database';
import { AuthUser } from '../types';
import { Roles } from '../constants/roles';
import { Permissions } from '../constants/permissions';
import { AppError } from '../utils/app-error';
import { PasswordService } from './password.service';
import { effectivePermissionInclude, resolveEffectivePermissions } from './effective-permissions.service';
import { CreateTenantUserInput, UpdateTenantUserInput, listTenantUsersSchema } from '../validators/tenant-user.validator';
import { z } from 'zod';

const tenantRoles = [Roles.COMPANY_ADMIN, Roles.MANAGER, Roles.EMPLOYEE];
const roleInclude = { rolePermissions: { include: { permission: true } } } as const;
type RoleRow = Prisma.RoleGetPayload<{ include: typeof roleInclude }>;
type UserRow = Prisma.UserGetPayload<{ include: typeof effectivePermissionInclude }>;

function dto(row: UserRow, companyId: string) {
  return {
    id: row.id, companyId: row.companyId, fullName: row.fullName, email: row.email,
    status: row.status, role: { id: row.role.id, name: row.role.name },
    permissions: resolveEffectivePermissions(row, companyId),
    createdAt: row.createdAt, lastLoginAt: row.lastLoginAt,
  };
}
function canAssign(actor: AuthUser, role: RoleRow) {
  return tenantRoles.includes(role.name as typeof tenantRoles[number]) &&
    (actor.role === Roles.SUPER_ADMIN || role.rolePermissions.every(p => actor.permissions.includes(p.permission.name)));
}
function requireAdmin(actor: AuthUser, permission: string) {
  if (actor.role !== Roles.SUPER_ADMIN &&
      (actor.role !== Roles.COMPANY_ADMIN || !actor.permissions.includes(permission))) {
    throw AppError.forbidden('Company administrator permission required', 'INSUFFICIENT_PERMISSION');
  }
}

export class TenantUserService {
  static async list(companyId: string, query: z.infer<typeof listTenantUsersSchema>) {
    const where: Prisma.UserWhereInput = { companyId, ...(query.search ? { OR: [
      { fullName: { contains: query.search, mode: 'insensitive' } },
      { email: { contains: query.search, mode: 'insensitive' } },
    ] } : {}) };
    return prisma.$transaction(async tx => {
      const rows = await tx.user.findMany({ where, include: effectivePermissionInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], skip: (query.page - 1) * query.limit, take: query.limit });
      const total = await tx.user.count({ where });
      return { users: rows.map(row => dto(row, companyId)),
        meta: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) } };
    }, { isolationLevel: 'RepeatableRead' });
  }

  static async roles(actor: AuthUser) {
    const rows = await prisma.role.findMany({ where: { name: { in: tenantRoles } }, include: roleInclude, orderBy: { name: 'asc' } });
    return rows.map(role => ({ id: role.id, name: role.name,
      permissions: role.rolePermissions.map(p => p.permission.name).sort(),
      assignable: [Roles.COMPANY_ADMIN, Roles.SUPER_ADMIN].includes(actor.role as 'COMPANY_ADMIN' | 'SUPER_ADMIN') && canAssign(actor, role) }));
  }

  // Serialize account administration per company, then re-read the actor. This
  // prevents two administrator removals from both passing a stale count check.
  private static async administer<T>(actor: AuthUser, permission: string,
    operation: (tx: Prisma.TransactionClient, fresh: AuthUser) => Promise<T>) {
    requireAdmin(actor, permission);
    return prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "companies" WHERE "id" = ${actor.companyId} FOR UPDATE`;
      const row = await tx.user.findFirst({ where: { id: actor.id, companyId: actor.companyId }, include: effectivePermissionInclude });
      if (!row || row.status !== 'ACTIVE' || row.company.status !== 'ACTIVE') {
        throw AppError.forbidden('Administrator account is inactive', 'ACCOUNT_INACTIVE');
      }
      const fresh = { ...actor, role: row.role.name, permissions: resolveEffectivePermissions(row, actor.companyId) };
      requireAdmin(fresh, permission);
      return operation(tx, fresh);
    }, { isolationLevel: 'ReadCommitted' });
  }

  static async create(actor: AuthUser, input: CreateTenantUserInput) {
    requireAdmin(actor, Permissions.USERS_CREATE);
    const strength = PasswordService.validateStrength(input.password);
    if (!strength.valid) throw AppError.badRequest(strength.message!, 'INVALID_PASSWORD');
    const passwordHash = await PasswordService.hash(input.password);
    try {
      return await this.administer(actor, Permissions.USERS_CREATE, async (tx, fresh) => {
        const role = await tx.role.findUnique({ where: { id: input.roleId }, include: roleInclude });
        if (!role || !canAssign(fresh, role)) throw AppError.forbidden('Role cannot be assigned', 'ROLE_NOT_ASSIGNABLE');
        const row = await tx.user.create({ data: { companyId: fresh.companyId, fullName: input.fullName,
          email: input.email, passwordHash, roleId: role.id, status: 'ACTIVE' }, include: effectivePermissionInclude });
        await tx.auditLog.create({ data: { companyId: fresh.companyId, userId: fresh.id,
          event: 'TENANT_USER_CREATED', details: { targetUserId: row.id, roleId: role.id } } });
        return dto(row, fresh.companyId);
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') throw AppError.conflict('Email is unavailable', 'EMAIL_UNAVAILABLE');
      throw error;
    }
  }

  static async update(actor: AuthUser, id: string, input: UpdateTenantUserInput) {
    return this.administer(actor, Permissions.USERS_UPDATE, async (tx, fresh) => {
      const target = await tx.user.findFirst({ where: { id, companyId: fresh.companyId }, include: effectivePermissionInclude });
      if (!target) throw AppError.notFound('Company user not found', 'USER_NOT_FOUND');
      if (target.role.name === Roles.SUPER_ADMIN) throw AppError.forbidden('Platform accounts cannot be edited here', 'USER_NOT_MANAGEABLE');
      if (input.status && input.status !== 'ACTIVE') requireAdmin(fresh, Permissions.USERS_DELETE);
      if (target.id === fresh.id && ((input.roleId && input.roleId !== target.roleId) || (input.status && input.status !== target.status))) {
        throw AppError.forbidden('You cannot change your own role or status', 'SELF_ACCESS_CHANGE_FORBIDDEN');
      }
      if (fresh.role !== Roles.SUPER_ADMIN && resolveEffectivePermissions(target, fresh.companyId).some(p => !fresh.permissions.includes(p))) {
        throw AppError.forbidden('User has privileges outside your administrative scope', 'USER_NOT_MANAGEABLE');
      }
      const role = input.roleId ? await tx.role.findUnique({ where: { id: input.roleId }, include: roleInclude }) : target.role;
      if (!role || (input.roleId && !canAssign(fresh, role))) throw AppError.forbidden('Role cannot be assigned', 'ROLE_NOT_ASSIGNABLE');
      const removesAdmin = target.role.name === Roles.COMPANY_ADMIN && target.status === 'ACTIVE' &&
        (role.name !== Roles.COMPANY_ADMIN || (input.status !== undefined && input.status !== 'ACTIVE'));
      if (removesAdmin && await tx.user.count({ where: { companyId: fresh.companyId, status: 'ACTIVE', role: { name: Roles.COMPANY_ADMIN } } }) <= 1) {
        throw AppError.conflict('The company must retain an active administrator', 'LAST_ADMIN_REQUIRED');
      }
      const row = await tx.user.update({ where: { id_companyId: { id, companyId: fresh.companyId } },
        data: { ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
          ...(input.roleId !== undefined ? { roleId: role.id } : {}), ...(input.status !== undefined ? { status: input.status } : {}) },
        include: effectivePermissionInclude });
      await tx.auditLog.create({ data: { companyId: fresh.companyId, userId: fresh.id,
        event: 'TENANT_USER_UPDATED', details: { targetUserId: id, roleId: row.roleId, status: row.status } } });
      return dto(row, fresh.companyId);
    });
  }
}
