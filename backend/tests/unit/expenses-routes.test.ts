import { beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
const m = vi.hoisted(() => ({ find: vi.fn(), verify: vi.fn(), enabled: vi.fn(), list: vi.fn(), detail: vi.fn(), create: vi.fn(), update: vi.fn(), categories: vi.fn(), createCategory: vi.fn() }));
vi.mock('../../src/config/env', () => { throw new Error('Environment access forbidden'); });
vi.mock('../../src/config/database', () => ({ prisma: { user: { findUnique: m.find } } }));
vi.mock('../../src/services/token.service', () => ({ TokenService: { verifyAccessToken: m.verify } }));
vi.mock('../../src/services/entitlement.service', () => ({ EntitlementService: { isModuleEnabled: m.enabled } }));
vi.mock('../../src/services/expense.service', () => ({ ExpenseService: m }));
import router from '../../src/routes/v1/expense.routes';
import { errorHandler } from '../../src/middleware/error.middleware';
const companyId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', userId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const body = { requestId: id, categoryId: id, amount: '40.25', expenseDate: '2026-10-21', description: 'Synthetic expense' };
let permissions: string[];
const app = express(); app.use(express.json()); app.use('/expenses', router); app.use(errorHandler);
beforeEach(() => {
  vi.clearAllMocks(); permissions = ['expenses.read', 'expenses.create', 'expenses.update'];
  m.verify.mockReturnValue({ userId, companyId });
  m.find.mockImplementation(async () => ({ id: userId, companyId, status: 'ACTIVE', email: 'unit@example.test', fullName: 'Synthetic User',
    company: { id: companyId, status: 'ACTIVE' }, role: { name: 'COMPANY_ADMIN', rolePermissions: permissions.map(name => ({ permission: { name } })) }, permissionGrants: [] }));
  m.enabled.mockResolvedValue(true); m.list.mockResolvedValue({ data: [], meta: { total: 0 } }); m.categories.mockResolvedValue([]);
  m.create.mockResolvedValue({ expense: { id }, replayed: false }); m.detail.mockResolvedValue({ expense: { id }, history: [] }); m.update.mockResolvedValue({ id });
});
describe('Expense routes with real middleware and mocked dependencies', () => {
  it('requires authentication and expenses module entitlement', async () => {
    expect((await request(app).get('/expenses')).status).toBe(401);
    m.enabled.mockResolvedValue(false);
    expect((await request(app).get('/expenses').set('Authorization', 'Bearer synthetic')).status).toBe(403);
    expect(m.list).not.toHaveBeenCalled();
  });
  it('requires separate read/create/update permissions even for company administrators', async () => {
    permissions = ['reports.read'];
    expect((await request(app).get('/expenses').set('Authorization', 'Bearer synthetic')).status).toBe(403);
    expect((await request(app).get('/expenses/categories').set('Authorization', 'Bearer synthetic')).status).toBe(403);
    expect((await request(app).post('/expenses').set('Authorization', 'Bearer synthetic').send(body)).status).toBe(403);
    expect((await request(app).patch('/expenses/' + id).set('Authorization', 'Bearer synthetic').send({})).status).toBe(403);
  });
  it('uses the authenticated company for list/detail/create and rejects company/currency injection', async () => {
    expect((await request(app).get('/expenses').set('Authorization', 'Bearer synthetic')).status).toBe(200);
    expect(m.list).toHaveBeenCalledWith(companyId, { page: 1, limit: 20 });
    expect((await request(app).get('/expenses/' + id).set('Authorization', 'Bearer synthetic')).status).toBe(200);
    expect(m.detail).toHaveBeenCalledWith(companyId, id);
    expect((await request(app).post('/expenses').set('Authorization', 'Bearer synthetic').send(body)).status).toBe(201);
    expect(m.create).toHaveBeenCalledWith(companyId, userId, body);
    expect((await request(app).post('/expenses').set('Authorization', 'Bearer synthetic').send({ ...body, companyId: 'foreign' })).status).toBe(403);
    expect((await request(app).post('/expenses').set('Authorization', 'Bearer synthetic').send({ ...body, currency: 'AED' })).status).toBe(400);
  });
  it('returns HTTP 200 for confirmed replay and validates edit versions', async () => {
    m.create.mockResolvedValueOnce({ expense: { id }, replayed: true });
    expect((await request(app).post('/expenses').set('Authorization', 'Bearer synthetic').send(body)).status).toBe(200);
    const { requestId: omitted, ...editable } = body; void omitted;
    expect((await request(app).patch('/expenses/' + id).set('Authorization', 'Bearer synthetic').send(editable)).status).toBe(400);
    expect((await request(app).patch('/expenses/' + id).set('Authorization', 'Bearer synthetic').send({ ...editable, version: 1 })).status).toBe(200);
    expect(m.update).toHaveBeenCalledWith(companyId, userId, id, { ...editable, version: 1 });
  });
});
