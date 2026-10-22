import { beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
const m = vi.hoisted(() => ({ user: vi.fn(), verify: vi.fn(), enabled: vi.fn(), operational: vi.fn(), financial: vi.fn(), csv: vi.fn() }));
vi.mock('../../src/config/env', () => { throw new Error('Environment access forbidden'); });
vi.mock('../../src/config/database', () => ({ prisma: { user: { findUnique: m.user } } }));
vi.mock('../../src/services/token.service', () => ({ TokenService: { verifyAccessToken: m.verify } }));
vi.mock('../../src/services/entitlement.service', () => ({ EntitlementService: { isModuleEnabled: m.enabled } }));
vi.mock('../../src/services/accounting.service', () => ({ AccountingService: {} }));
vi.mock('../../src/services/report.service', () => ({ ReportService: {
  getSalesReport: m.operational, getPurchasingReport: m.operational, getInventoryReport: m.operational, getTaxSummaryReport: m.operational,
} }));
vi.mock('../../src/services/financial-report.service', () => ({ FinancialReportService: {
  getTrialBalance: m.financial, getProfitAndLoss: m.financial, getBalanceSheet: m.financial,
  exportTrialBalanceCsv: m.csv, exportProfitAndLossCsv: m.csv, exportBalanceSheetCsv: m.csv,
} }));
import accounting from '../../src/routes/v1/accounting.routes';
import reports from '../../src/routes/v1/report.routes';
import { errorHandler } from '../../src/middleware/error.middleware';
import { requireReportTenant } from '../../src/middleware/report.middleware';
const company = '11111111-1111-4111-8111-111111111111';
let permissions: string[], role: string, tenant: string;
const cases = [
  ['/accounting/reports/trial-balance?asOfDate=2026-10-21', ['accounting.read']],
  ['/accounting/reports/profit-loss?startDate=2026-10-01&endDate=2026-10-31', ['accounting.read']],
  ['/accounting/reports/balance-sheet?asOfDate=2026-10-21', ['accounting.read']],
  ['/reports/sales', ['invoices.read', 'payments.read']],
  ['/reports/purchasing?type=purchase_orders', ['purchase_orders.read']],
  ['/reports/purchasing?type=goods_receipts', ['purchase_orders.read']],
  ['/reports/purchasing?type=supplier_bills', ['supplier_invoices.read']],
  ['/reports/purchasing?type=supplier_payments', ['supplier_payments.read', 'supplier_invoices.read']],
  ['/reports/inventory?type=balances', ['inventory.read']],
  ['/reports/inventory?type=movements', ['inventory.read', 'stock_movements.read']],
  ['/reports/tax-summary', ['invoices.read', 'tax.read']],
] as const;
const app = express(); app.use(express.json()); app.use('/reports', reports); app.use('/accounting', accounting); app.use(errorHandler);
beforeEach(() => {
  vi.clearAllMocks(); permissions = []; role = 'EMPLOYEE'; tenant = company;
  m.verify.mockImplementation(() => ({ userId: 'actor', companyId: tenant }));
  m.user.mockImplementation(async () => ({ id: 'actor', companyId: tenant, status: 'ACTIVE', company: { id: tenant, status: 'ACTIVE' },
    role: { name: role, rolePermissions: permissions.map(name => ({ permission: { name } })) }, permissionGrants: [] }));
  m.enabled.mockResolvedValue(true);
  m.operational.mockImplementation(async (_id, filter) => ({ data: [], type: filter.type, currency: 'INR', summary: {}, meta: {} }));
  m.financial.mockResolvedValue({ asOfDate: '2026-10-21', endDate: '2026-10-31', rows: [] });
  m.csv.mockReturnValue('synthetic,csv');
});
const withQuery = (url: string, query: string) => url + (url.includes('?') ? '&' : '?') + query;
describe.each(['json', 'csv'])('Actual report routes / middleware: %s', format => {
  it.each(cases)('allows exact read permissions for %s', async (url, required) => {
    permissions = ['reports.read', ...required];
    const response = await request(app).get(withQuery(url, 'format=' + format)).set('Authorization', 'Bearer synthetic');
    expect(response.status).toBe(200);
    const call = (url.startsWith('/accounting') ? m.financial : m.operational).mock.calls[0];
    expect(call[0]).toBe(company);
    if (format === 'csv') expect(response.headers['content-type']).toContain('text/csv');
  });
  it.each(cases)('requires reports.read for %s', async (url, required) => {
    permissions = [...required];
    expect((await request(app).get(withQuery(url, 'format=' + format)).set('Authorization', 'Bearer synthetic')).status).toBe(403);
    expect(m.operational).not.toHaveBeenCalled(); expect(m.financial).not.toHaveBeenCalled();
  });
  it.each(cases)('requires underlying read permissions for %s', async (url, required) => {
    permissions = ['reports.read', ...required.slice(0, -1)];
    expect((await request(app).get(withQuery(url, 'format=' + format)).set('Authorization', 'Bearer synthetic')).status).toBe(403);
  });
  it.each(cases)('requires authentication for %s', async url => {
    expect((await request(app).get(withQuery(url, 'format=' + format))).status).toBe(401);
  });
  it.each(cases)('rejects cross-tenant selectors for %s', async (url, required) => {
    permissions = ['reports.read', ...required];
    expect((await request(app).get(withQuery(url, 'format=' + format + '&companyId=foreign')).set('Authorization', 'Bearer synthetic')).status).toBe(403);
    expect(m.operational).not.toHaveBeenCalled(); expect(m.financial).not.toHaveBeenCalled();
  });
});
it('does not automatically grant reports to company administrators or posting/updating users', async () => {
  role = 'COMPANY_ADMIN'; permissions = ['accounting.read', 'accounting.post', 'accounting.update'];
  const before = permissions.slice();
  expect((await request(app).get('/accounting/reports/trial-balance?asOfDate=2026-10-21').set('Authorization', 'Bearer synthetic')).status).toBe(403);
  expect(permissions).toEqual(before);
});
it('preserves the established SUPER_ADMIN bypass with an authenticated tenant', async () => {
  role = 'SUPER_ADMIN';
  expect((await request(app).get('/accounting/reports/trial-balance?asOfDate=2026-10-21').set('Authorization', 'Bearer synthetic')).status).toBe(200);
});
it('blocks missing tenant identity before report queries', async () => {
  tenant = ''; permissions = ['accounting.read', 'reports.read'];
  expect((await request(app).get('/accounting/reports/trial-balance?asOfDate=2026-10-21').set('Authorization', 'Bearer synthetic')).status).toBe(403);
  expect(m.financial).not.toHaveBeenCalled();
});
it('requires reports entitlement for financial statements', async () => {
  permissions = ['reports.read', 'accounting.read']; m.enabled.mockResolvedValue(false);
  expect((await request(app).get('/accounting/reports/balance-sheet?asOfDate=2026-10-21').set('Authorization', 'Bearer synthetic')).status).toBe(403);
});
it('does not let a matching query selector conceal a conflicting header selector', async () => {
  permissions = ['reports.read', 'invoices.read', 'payments.read'];
  expect((await request(app).get('/reports/sales?companyId=' + company).set('Authorization', 'Bearer synthetic').set('x-company-id', 'foreign')).status).toBe(403);
});
it('preserves identical operational date/status filters for CSV and JSON', async () => {
  permissions = ['reports.read', 'invoices.read', 'payments.read'];
  for (const format of ['json', 'csv']) {
    await request(app).get('/reports/sales?from=2026-10-01&to=2026-10-31&status=PAID&format=' + format).set('Authorization', 'Bearer synthetic');
  }
  const [first, second] = m.operational.mock.calls;
  expect(first[0]).toBe(company); expect(second[0]).toBe(company);
  expect({ ...first[1], format: undefined }).toEqual({ ...second[1], format: undefined });
});
it('rejects missing report context even if invoked without authentication middleware', async () => {
  const local = express(); local.get('/', requireReportTenant, (_req, res) => res.sendStatus(200)); local.use(errorHandler);
  expect((await request(local).get('/')).status).toBe(403);
});
