import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  transaction: vi.fn(), query: vi.fn(), find: vi.fn(), many: vi.fn(), count: vi.fn(),
  create: vi.fn(), update: vi.fn(), role: vi.fn(), roles: vi.fn(), audit: vi.fn(), hash: vi.fn(), strength: vi.fn(),
}));
vi.mock('../../src/config/env', () => { throw new Error('Environment access forbidden in unit tests'); });
vi.mock('../../src/config/database', () => ({ prisma: { $transaction: m.transaction, role: { findMany: m.roles } } }));
vi.mock('../../src/services/password.service', () => ({ PasswordService: { hash: m.hash, validateStrength: m.strength } }));
import { TenantUserService } from '../../src/services/tenant-user.service';
import { createTenantUserSchema, updateTenantUserSchema } from '../../src/validators/tenant-user.validator';

const tenant = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const actorId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const targetId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const roleId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const perms = ['users.read', 'users.create', 'users.update', 'users.delete'];
const role = (name = 'EMPLOYEE', permissions = ['users.read']) => ({ id: roleId, name,
  rolePermissions: permissions.map(name => ({ permission: { name } })) });
const row = (id: string, name = 'EMPLOYEE') => ({ id, companyId: tenant, fullName: 'Synthetic User',
  email: 'unit@example.test', passwordHash: 'NEVER_RETURN_THIS', status: 'ACTIVE', roleId,
  role: role(name, name === 'COMPANY_ADMIN' ? perms : ['users.read']), company: { id: tenant, status: 'ACTIVE' },
  permissionGrants: [], createdAt: new Date('2026-10-01'), lastLoginAt: null });
let target: any;
let fresh: any;
const actor = () => ({ id: actorId, companyId: tenant, fullName: 'Admin', email: 'admin@example.test', role: 'COMPANY_ADMIN', permissions: [...perms] });
const input = () => ({ fullName: 'Created User', email: 'created@example.test', password: 'Synthetic-Password-42!', roleId });

beforeEach(() => {
  vi.resetAllMocks(); target = row(targetId); fresh = row(actorId, 'COMPANY_ADMIN');
  m.transaction.mockImplementation(async callback => callback({
    $queryRaw: m.query, user: { findFirst: m.find, findMany: m.many, count: m.count, create: m.create, update: m.update },
    role: { findUnique: m.role }, auditLog: { create: m.audit },
  }));
  m.find.mockImplementation(async ({ where }) => where.id === actorId ? fresh : target?.companyId === where.companyId ? target : null);
  m.role.mockResolvedValue(role()); m.roles.mockResolvedValue([role()]); m.count.mockResolvedValue(2);
  m.create.mockImplementation(async ({ data }) => ({ ...row(targetId), ...data }));
  m.update.mockImplementation(async ({ data }) => ({ ...target, ...data, role: data.roleId ? role() : target.role }));
  m.many.mockResolvedValue([target]); m.hash.mockResolvedValue('HASHED_INITIAL_PASSWORD'); m.strength.mockReturnValue({ valid: true });
});

describe('Tenant user administration (mock database only)', () => {
  it('scopes listing to the authenticated company and excludes credential fields', async () => {
    const result = await TenantUserService.list(tenant, { page: 1, limit: 20 });
    expect(m.many.mock.calls[0][0].where).toEqual({ companyId: tenant });
    expect(result.users[0].permissions).toEqual(['users.read']);
    expect(JSON.stringify(result)).not.toContain('NEVER_RETURN_THIS');
    expect(result.users[0]).not.toHaveProperty('passwordHash');
  });
  it('hashes initial credentials, derives company server-side and audits without secrets', async () => {
    const result = await TenantUserService.create(actor(), input());
    expect(m.hash).toHaveBeenCalledWith(input().password);
    expect(m.create.mock.calls[0][0].data).toMatchObject({ companyId: tenant, passwordHash: 'HASHED_INITIAL_PASSWORD', status: 'ACTIVE' });
    expect(result).not.toHaveProperty('passwordHash');
    expect(JSON.stringify(m.audit.mock.calls)).not.toContain(input().password);
    expect(m.query.mock.invocationCallOrder[0]).toBeLessThan(m.find.mock.invocationCallOrder[0]);
  });
  it.each(['MANAGER', 'EMPLOYEE'])('rejects %s even with injected user-management permissions', async name => {
    await expect(TenantUserService.create({ ...actor(), role: name }, input())).rejects.toMatchObject({ code: 'INSUFFICIENT_PERMISSION' });
    expect(m.create).not.toHaveBeenCalled();
  });
  it('rechecks permissions after the company lock instead of trusting stale middleware data', async () => {
    fresh.role = role('EMPLOYEE');
    await expect(TenantUserService.update(actor(), targetId, { fullName: 'Changed' })).rejects.toMatchObject({ code: 'INSUFFICIENT_PERMISSION' });
    expect(m.update).not.toHaveBeenCalled();
  });
  it('rejects creation when the actor lacks users.create', async () => {
    await expect(TenantUserService.create({ ...actor(), permissions: ['users.read'] }, input())).rejects.toMatchObject({ statusCode: 403 });
  });
  it.each(['SUPER_ADMIN', 'CUSTOM_PLATFORM_ROLE'])('never assigns role %s', async name => {
    m.role.mockResolvedValue(role(name));
    await expect(TenantUserService.create(actor(), input())).rejects.toMatchObject({ code: 'ROLE_NOT_ASSIGNABLE' });
    expect(m.create).not.toHaveBeenCalled();
  });
  it('does not assign permissions absent from the administrator effective permissions', async () => {
    m.role.mockResolvedValue(role('MANAGER', ['supplier_payments.create']));
    await expect(TenantUserService.create(actor(), input())).rejects.toMatchObject({ code: 'ROLE_NOT_ASSIGNABLE' });
  });
  it('returns 404 for a foreign-company target before mutation', async () => {
    target.companyId = 'foreign';
    await expect(TenantUserService.update(actor(), targetId, { status: 'INACTIVE' })).rejects.toMatchObject({ code: 'USER_NOT_FOUND', statusCode: 404 });
    expect(m.update).not.toHaveBeenCalled();
  });
  it('requires users.delete in addition to users.update for deactivation', async () => {
    fresh.role = role('COMPANY_ADMIN', ['users.read', 'users.update']);
    await expect(TenantUserService.update(actor(), targetId, { status: 'SUSPENDED' })).rejects.toMatchObject({ code: 'INSUFFICIENT_PERMISSION' });
  });
  it('does not allow editing a platform account', async () => {
    target.role = role('SUPER_ADMIN');
    await expect(TenantUserService.update(actor(), targetId, { fullName: 'Changed' })).rejects.toMatchObject({ code: 'USER_NOT_MANAGEABLE' });
  });
  it.each([{ status: 'INACTIVE' as const }, { roleId }])('protects the last active company administrator: %j', async patch => {
    target = row(targetId, 'COMPANY_ADMIN'); m.count.mockResolvedValue(1);
    await expect(TenantUserService.update(actor(), targetId, patch)).rejects.toMatchObject({ code: 'LAST_ADMIN_REQUIRED' });
    expect(m.count.mock.calls[0][0].where).toEqual({ companyId: tenant, status: 'ACTIVE', role: { name: 'COMPANY_ADMIN' } });
    expect(m.update).not.toHaveBeenCalled();
  });
  it('allows role change with another active administrator and tenant-scopes the write', async () => {
    target = row(targetId, 'COMPANY_ADMIN');
    await TenantUserService.update(actor(), targetId, { roleId });
    expect(m.update.mock.calls[0][0].where).toEqual({ id_companyId: { id: targetId, companyId: tenant } });
    expect(m.audit).toHaveBeenCalledTimes(1);
  });
  it('blocks self role/status changes', async () => {
    await expect(TenantUserService.update(actor(), actorId, { status: 'INACTIVE' })).rejects.toMatchObject({ code: 'SELF_ACCESS_CHANGE_FORBIDDEN' });
  });
  it('does not let an administrator modify a user with additional permissions outside their scope', async () => {
    target.permissionGrants = [{ companyId: tenant, userId: targetId, permissionId: 'grant-id', permission: { id: 'grant-id', name: 'supplier_payments.create' } }];
    await expect(TenantUserService.update(actor(), targetId, { roleId })).rejects.toMatchObject({ code: 'USER_NOT_MANAGEABLE' });
    expect(m.update).not.toHaveBeenCalled();
  });
  it('returns only tenant role choices and marks unassignable permissions', async () => {
    m.roles.mockResolvedValue([role('MANAGER', ['supplier_payments.create'])]);
    const result = await TenantUserService.roles(actor());
    expect(m.roles.mock.calls[0][0].where.name.in).toEqual(['COMPANY_ADMIN', 'MANAGER', 'EMPLOYEE']);
    expect(result[0].assignable).toBe(false);
  });
  it('maps duplicate email to a generic conflict and propagates infrastructure failures', async () => {
    m.create.mockRejectedValueOnce({ code: 'P2002' });
    await expect(TenantUserService.create(actor(), input())).rejects.toMatchObject({ code: 'EMAIL_UNAVAILABLE', statusCode: 409 });
    m.audit.mockRejectedValueOnce(new Error('Synthetic audit failure'));
    await expect(TenantUserService.create(actor(), input())).rejects.toThrow('Synthetic audit failure');
  });
  it('rejects tenant injection, raw grants, password updates and unsupported statuses', () => {
    expect(createTenantUserSchema.safeParse({ ...input(), companyId: tenant }).success).toBe(false);
    expect(createTenantUserSchema.safeParse({ ...input(), permissions: ['users.create'] }).success).toBe(false);
    expect(updateTenantUserSchema.safeParse({ password: 'New-Password42!' }).success).toBe(false);
    expect(updateTenantUserSchema.safeParse({ status: 'INVITED' }).success).toBe(false);
    expect(updateTenantUserSchema.safeParse({}).success).toBe(false);
  });
});
