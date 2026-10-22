import { beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
const m = vi.hoisted(() => ({ find: vi.fn(), verify: vi.fn(), enabled: vi.fn(), list: vi.fn(), roles: vi.fn(), create: vi.fn(), update: vi.fn() }));
vi.mock('../../src/config/env', () => { throw new Error('Environment access forbidden'); });
vi.mock('../../src/config/database', () => ({ prisma: { user: { findUnique: m.find } } }));
vi.mock('../../src/services/token.service', () => ({ TokenService: { verifyAccessToken: m.verify } }));
vi.mock('../../src/services/entitlement.service', () => ({ EntitlementService: { isModuleEnabled: m.enabled } }));
vi.mock('../../src/services/tenant-user.service', () => ({ TenantUserService: { list: m.list, roles: m.roles, create: m.create, update: m.update } }));
import router from '../../src/routes/v1/tenant-user.routes';
import { errorHandler } from '../../src/middleware/error.middleware';
const companyId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const userId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const roleId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
let permissions: string[], role: string;
const app = express(); app.use(express.json()); app.use('/users', router); app.use(errorHandler);
beforeEach(() => {
  vi.clearAllMocks(); permissions = ['users.read', 'users.create', 'users.update']; role = 'COMPANY_ADMIN';
  m.verify.mockReturnValue({ userId, companyId });
  m.find.mockImplementation(async () => ({ id: userId, companyId, status: 'ACTIVE', email: 'unit@example.test', fullName: 'Admin',
    company: { id: companyId, status: 'ACTIVE' }, role: { name: role, rolePermissions: permissions.map(name => ({ permission: { name } })) }, permissionGrants: [] }));
  m.enabled.mockResolvedValue(true); m.list.mockResolvedValue({ users: [], meta: { total: 0 } });
  m.roles.mockResolvedValue([]); m.create.mockResolvedValue({ id: userId, companyId }); m.update.mockResolvedValue({ id: userId, companyId });
});
describe('Tenant user routes with real authorization middleware and mocked dependencies', () => {
  it('requires authentication for list and writes', async () => {
    expect((await request(app).get('/users')).status).toBe(401);
    expect((await request(app).post('/users').send({})).status).toBe(401);
    expect(m.list).not.toHaveBeenCalled(); expect(m.create).not.toHaveBeenCalled();
  });
  it('requires users.read for both users and role choices', async () => {
    permissions = [];
    expect((await request(app).get('/users').set('Authorization', 'Bearer synthetic')).status).toBe(403);
    expect((await request(app).get('/users/roles').set('Authorization', 'Bearer synthetic')).status).toBe(403);
  });
  it('enforces the users module entitlement', async () => {
    m.enabled.mockResolvedValue(false);
    expect((await request(app).get('/users').set('Authorization', 'Bearer synthetic')).status).toBe(403);
    expect(m.list).not.toHaveBeenCalled();
  });
  it('passes server-authenticated company identity and validated paging to list', async () => {
    const res = await request(app).get('/users?page=2&limit=10').set('Authorization', 'Bearer synthetic');
    expect(res.status).toBe(200);
    expect(m.list).toHaveBeenCalledWith(companyId, { page: 2, limit: 10 });
    const denied = await request(app).get('/users?companyId=foreign').set('Authorization', 'Bearer synthetic');
    expect(denied.status).toBe(403); expect(denied.body.error.code).toBe('TENANT_ISOLATION_VIOLATION');
  });
  it('rejects a manager attempting writes even with users.create', async () => {
    role = 'MANAGER';
    expect((await request(app).post('/users').set('Authorization', 'Bearer synthetic').send({})).status).toBe(403);
    expect(m.create).not.toHaveBeenCalled();
  });
  it('requires users.create and users.update for their respective operations', async () => {
    permissions = ['users.read'];
    expect((await request(app).post('/users').set('Authorization', 'Bearer synthetic').send({})).status).toBe(403);
    expect((await request(app).patch('/users/' + userId).set('Authorization', 'Bearer synthetic').send({ status: 'ACTIVE' })).status).toBe(403);
  });
  it('creates through the existing password credential flow and refuses tenant injection', async () => {
    const body = { fullName: 'Synthetic User', email: 'new@example.test', password: 'Synthetic-42!Password', roleId };
    const res = await request(app).post('/users').set('Authorization', 'Bearer synthetic').send(body);
    expect(res.status).toBe(201);
    expect(m.create.mock.calls[0][0].companyId).toBe(companyId);
    expect(m.create.mock.calls[0][1]).toEqual(body);
    const denied = await request(app).post('/users').set('Authorization', 'Bearer synthetic').send({ ...body, companyId: 'foreign' });
    expect(denied.status).toBe(403); expect(denied.body.error.code).toBe('TENANT_ISOLATION_VIOLATION');
    expect((await request(app).post('/users').set('Authorization', 'Bearer synthetic').send({ ...body, companyId })).status).toBe(400);
  });
});
