import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';

const m = vi.hoisted(() => ({
  verify: vi.fn(),
  find: vi.fn(),
  enabled: vi.fn(),
  createQuotation: vi.fn(),
  listQuotations: vi.fn(),
  getQuotationById: vi.fn(),
  updateQuotation: vi.fn(),
  convertToSalesOrder: vi.fn(),
}));

vi.mock('../../src/config/env', () => ({
  env: {
    NODE_ENV: 'test',
    JWT_ACCESS_SECRET: 'test-access-secret-minimum-32-chars-long',
    CORS_ORIGIN: '*',
  },
}));

vi.mock('../../src/config/database', () => ({
  prisma: {
    user: { findUnique: m.find },
  },
}));

vi.mock('../../src/services/token.service', () => ({
  TokenService: { verifyAccessToken: m.verify },
}));

vi.mock('../../src/services/entitlement.service', () => ({
  EntitlementService: { isModuleEnabled: m.enabled },
}));

vi.mock('../../src/services/quotation.service', () => ({
  QuotationService: {
    createQuotation: m.createQuotation,
    listQuotations: m.listQuotations,
    getQuotationById: m.getQuotationById,
    updateQuotation: m.updateQuotation,
    convertToSalesOrder: m.convertToSalesOrder,
  },
}));

import quotationRoutes from '../../src/routes/v1/quotation.routes';
import { errorHandler } from '../../src/middleware/error.middleware';

const companyId = '11111111-1111-4111-8111-111111111111';
const userId = '22222222-2222-4222-8222-222222222222';
const customerId = '33333333-3333-4333-8333-333333333333';
const productId = '44444444-4444-4444-8444-444444444444';
const quotationId = '55555555-5555-4555-8555-555555555555';

const app = express();
app.use(express.json());
app.use('/quotations', quotationRoutes);
app.use(errorHandler);

describe('Quotation Routes & Conversion Unit Tests', () => {
  let permissions: string[];

  beforeEach(() => {
    vi.clearAllMocks();
    permissions = ['sales.read', 'sales.create', 'sales.update'];

    m.verify.mockReturnValue({ userId, companyId });
    m.find.mockImplementation(async () => ({
      id: userId,
      companyId,
      status: 'ACTIVE',
      email: 'salesrep@jaazex.test',
      fullName: 'Sales Executive',
      company: { id: companyId, status: 'ACTIVE' },
      role: {
        name: 'COMPANY_ADMIN',
        rolePermissions: permissions.map((name) => ({ permission: { name } })),
      },
      permissionGrants: [],
    }));
    m.enabled.mockResolvedValue(true);
  });

  it('rejects unauthenticated requests', async () => {
    const res = await request(app).get('/quotations');
    expect(res.status).toBe(401);
  });

  it('enforces sales module entitlement and sales.read permission', async () => {
    m.enabled.mockResolvedValue(false);
    const resMod = await request(app)
      .get('/quotations')
      .set('Authorization', 'Bearer token');
    expect(resMod.status).toBe(403);

    m.enabled.mockResolvedValue(true);
    permissions = ['invoices.read']; // missing sales.read
    const resPerm = await request(app)
      .get('/quotations')
      .set('Authorization', 'Bearer token');
    expect(resPerm.status).toBe(403);
  });

  it('creates quotation with valid tenant scoping and decimal amounts', async () => {
    m.createQuotation.mockResolvedValue({
      id: quotationId,
      quotationNumber: 'JZX-QTN-000001',
      totalAmount: '1180.00',
      status: 'DRAFT',
    });

    const body = {
      customerId,
      lines: [
        { productId, description: 'High End ERP System', quantity: 1, unitPrice: 1000, discountAmount: 0 },
      ],
    };

    const res = await request(app)
      .post('/quotations')
      .set('Authorization', 'Bearer token')
      .send(body);

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(m.createQuotation).toHaveBeenCalledWith(
      companyId,
      userId,
      expect.objectContaining({ customerId })
    );
  });

  it('lists quotations with tenant isolation', async () => {
    m.listQuotations.mockResolvedValue({
      data: [{ id: quotationId, quotationNumber: 'JZX-QTN-000001' }],
      meta: { page: 1, limit: 20, totalCount: 1, totalPages: 1 },
    });

    const res = await request(app)
      .get('/quotations?page=1&limit=10')
      .set('Authorization', 'Bearer token');

    expect(res.status).toBe(200);
    expect(m.listQuotations).toHaveBeenCalledWith(
      companyId,
      expect.objectContaining({ page: 1, limit: 10 })
    );
  });

  it('converts an eligible quotation to a sales order idempotently', async () => {
    m.convertToSalesOrder.mockResolvedValue({
      salesOrder: { id: 'so-1234', orderNumber: 'JZX-SO-000042', status: 'DRAFT' },
      replayed: false,
    });

    const res = await request(app)
      .post(`/quotations/${quotationId}/convert`)
      .set('Authorization', 'Bearer token')
      .send({});

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.orderNumber).toBe('JZX-SO-000042');
    expect(m.convertToSalesOrder).toHaveBeenCalledWith(
      companyId,
      userId,
      quotationId,
      expect.any(Object)
    );
  });

  it('returns HTTP 200 on conversion replay/idempotent retry', async () => {
    m.convertToSalesOrder.mockResolvedValue({
      salesOrder: { id: 'so-1234', orderNumber: 'JZX-SO-000042', status: 'DRAFT' },
      replayed: true,
    });

    const res = await request(app)
      .post(`/quotations/${quotationId}/convert`)
      .set('Authorization', 'Bearer token')
      .send({});

    expect(res.status).toBe(200);
    expect(res.body.message).toContain('already converted');
  });
});

