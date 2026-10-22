import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { CsvExporter } from '../../src/utils/csv-exporter';

describe('CSV Exporter & Formula Injection Protection', () => {
  it('sanitizes cells starting with dangerous spreadsheet formula characters', () => {
    // Dangerous formula characters: '=', '+', '-', '@', '\t', '\r'
    expect(CsvExporter.sanitizeCell('=SUM(A1:A10)')).toBe("'=SUM(A1:A10)");
    expect(CsvExporter.sanitizeCell('+100')).toBe("'+100");
    expect(CsvExporter.sanitizeCell('-50')).toBe("'-50");
    expect(CsvExporter.sanitizeCell('@evil_cmd')).toBe("'@evil_cmd");
    expect(CsvExporter.sanitizeCell('\tpayload')).toBe("'\tpayload");
  });

  it('handles null, undefined and normal text properly', () => {
    expect(CsvExporter.sanitizeCell(null)).toBe('');
    expect(CsvExporter.sanitizeCell(undefined)).toBe('');
    expect(CsvExporter.sanitizeCell('Normal Text')).toBe('Normal Text');
    expect(CsvExporter.sanitizeCell(1234.56)).toBe('1234.56');
  });

  it('escapes double quotes and encloses cells with commas or newlines in quotes', () => {
    expect(CsvExporter.sanitizeCell('Hello, World')).toBe('"Hello, World"');
    expect(CsvExporter.sanitizeCell('Quote: "Hello"')).toBe('"Quote: ""Hello"""');
    expect(CsvExporter.sanitizeCell('Line 1\nLine 2')).toBe('"Line 1\nLine 2"');
  });

  it('builds RFC 4180 compliant CSV lines', () => {
    const headers = ['Invoice #', 'Customer', 'Amount'];
    const rows = [
      ['INV-001', 'Acme Corp', '1500.00'],
      ['INV-002', '=cmd|calc', '250.00'],
    ];

    const csv = CsvExporter.buildCsv(headers, rows);
    const lines = csv.split('\r\n');

    expect(lines[0]).toBe('Invoice #,Customer,Amount');
    expect(lines[1]).toBe('INV-001,Acme Corp,1500.00');
    expect(lines[2]).toBe("INV-002,'=cmd|calc,250.00");
  });
});

// Mock dependencies for unit testing Report Controller and Routes
const m = vi.hoisted(() => ({
  verify: vi.fn(),
  find: vi.fn(),
  enabled: vi.fn(),
  getSalesReport: vi.fn(),
  getPurchasingReport: vi.fn(),
  getInventoryReport: vi.fn(),
  getTaxSummaryReport: vi.fn(),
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

vi.mock('../../src/services/report.service', () => ({
  ReportService: {
    getSalesReport: m.getSalesReport,
    getPurchasingReport: m.getPurchasingReport,
    getInventoryReport: m.getInventoryReport,
    getTaxSummaryReport: m.getTaxSummaryReport,
  },
}));

import reportRoutes from '../../src/routes/v1/report.routes';
import { errorHandler } from '../../src/middleware/error.middleware';

const companyId = '11111111-1111-4111-8111-111111111111';
const userId = '22222222-2222-4222-8222-222222222222';

const app = express();
app.use(express.json());
app.use('/reports', reportRoutes);
app.use(errorHandler);

describe('Report Routes & Security Scoping Unit Tests', () => {
  let permissions: string[];

  beforeEach(() => {
    vi.clearAllMocks();
    permissions = ['reports.read', 'invoices.read', 'payments.read', 'tax.read', 'purchases.read', 'purchase_orders.read', 'inventory.read'];

    m.verify.mockReturnValue({ userId, companyId });
    m.find.mockImplementation(async () => ({
      id: userId,
      companyId,
      status: 'ACTIVE',
      email: 'accountant@jaazex.test',
      fullName: 'Accountant User',
      company: { id: companyId, status: 'ACTIVE' },
      role: {
        name: 'COMPANY_ADMIN',
        rolePermissions: permissions.map((name) => ({ permission: { name } })),
      },
      permissionGrants: [],
    }));
    m.enabled.mockResolvedValue(true);
    m.getSalesReport.mockResolvedValue({
      currency: 'INR',
      summary: { totalInvoices: 1, totalGross: '100.00' },
      data: [{ invoiceNumber: 'INV-001', totalAmount: '100.00' }],
      meta: { page: 1, limit: 20, totalCount: 1, totalPages: 1 },
    });
  });

  it('rejects unauthenticated requests', async () => {
    const res = await request(app).get('/reports/sales');
    expect(res.status).toBe(401);
  });

  it('enforces reports module entitlement and reports.read permission', async () => {
    m.enabled.mockImplementation(async (_cid: string, mod: string) => mod !== 'reports');
    const resMod = await request(app)
      .get('/reports/sales')
      .set('Authorization', 'Bearer token');
    expect(resMod.status).toBe(403);

    m.enabled.mockResolvedValue(true);
    permissions = ['invoices.read']; // missing reports.read
    const resPerm = await request(app)
      .get('/reports/sales')
      .set('Authorization', 'Bearer token');
    expect(resPerm.status).toBe(403);
  });

  it('retrieves sales report with valid tenant scoping', async () => {
    const res = await request(app)
      .get('/reports/sales?page=1&limit=10')
      .set('Authorization', 'Bearer token');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(m.getSalesReport).toHaveBeenCalledWith(
      companyId,
      expect.objectContaining({ page: 1, limit: 10 })
    );
  });

  it('validates date range logic (rejects from > to)', async () => {
    const res = await request(app)
      .get('/reports/sales?from=2026-10-25&to=2026-10-20')
      .set('Authorization', 'Bearer token');

    expect(res.status).toBe(400);
    expect(res.body.error?.code).toBe('VALIDATION_ERROR');
  });

  it('exports CSV formatted reports with formula injection protection', async () => {
    m.getSalesReport.mockResolvedValueOnce({
      currency: 'INR',
      summary: { totalInvoices: 1, totalGross: '100.00' },
      data: [
        {
          invoiceNumber: '=1+1',
          invoiceDate: '2026-10-21',
          dueDate: '2026-10-31',
          customerCode: 'CUST-01',
          customerName: 'Formula Customer',
          status: 'FINALIZED',
          subtotal: '100.00',
          totalTax: '0.00',
          totalAmount: '100.00',
          paidAmount: '0.00',
          balanceAmount: '100.00',
          paymentCount: 0,
        },
      ],
      meta: { page: 1, limit: 20, totalCount: 1, totalPages: 1 },
    });

    const res = await request(app)
      .get('/reports/sales?format=csv')
      .set('Authorization', 'Bearer token');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.text).toContain("'=1+1"); // Verify single-quote neutralized
  });
});

