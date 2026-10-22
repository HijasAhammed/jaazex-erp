import { beforeEach, expect, it, vi } from 'vitest';
import { Prisma } from '@prisma/client';
import express from 'express';
import request from 'supertest';
const m = vi.hoisted(() => ({ db: { $transaction: vi.fn(), $executeRaw: vi.fn().mockResolvedValue(0),
  user: { findUnique: vi.fn() }, company: { findUnique: vi.fn() },
  salesInvoice: { findMany: vi.fn(), count: vi.fn(), aggregate: vi.fn() }, account: { findMany: vi.fn() }, journalLine: { findMany: vi.fn() },
  inventoryStock: { findMany: vi.fn(), count: vi.fn() }, purchaseOrder: { findMany: vi.fn(), count: vi.fn(), aggregate: vi.fn() },
  goodsReceipt: { findMany: vi.fn(), count: vi.fn() }, supplierInvoice: { findMany: vi.fn(), count: vi.fn(), aggregate: vi.fn() },
  supplierPayment: { findMany: vi.fn(), count: vi.fn(), aggregate: vi.fn() }, stockMovement: { findMany: vi.fn(), count: vi.fn() },
} }));
vi.mock('../../src/config/env', () => { throw new Error('No environment access'); });
vi.mock('../../src/config/database', () => ({ prisma: m.db }));
vi.mock('../../src/services/token.service', () => ({ TokenService: { verifyAccessToken: () => ({ userId: 'actor', companyId: 'tenant-a' }) } }));
vi.mock('../../src/services/entitlement.service', () => ({ EntitlementService: { isModuleEnabled: async () => true } }));
vi.mock('../../src/services/accounting.service', () => ({ AccountingService: {} }));
import reports from '../../src/routes/v1/report.routes';
import accounting from '../../src/routes/v1/accounting.routes';
import { errorHandler } from '../../src/middleware/error.middleware';
import { ReportService } from '../../src/services/report.service';
import { FinancialReportService } from '../../src/services/financial-report.service';
import { CsvExporter } from '../../src/utils/csv-exporter';
import { MAX_EXPORT_ROWS, MAX_REPORT_SOURCE_ROWS, MAX_CSV_BYTES, nextReportDay } from '../../src/utils/report-bounds';
import { salesReportQuerySchema, inventoryReportQuerySchema } from '../../src/validators/report.validator';
const app = express(); app.use('/reports', reports); app.use('/accounting', accounting); app.use(errorHandler);
const get = (url: string) => request(app).get(url).set('Authorization', 'Bearer synthetic');
const decimal = (value: string) => new Prisma.Decimal(value);
let invoices: any[], accounts: any[], lines: any[];
const makeInvoice = (i: number, companyId = 'tenant-a') => ({ id: 'inv-' + i, companyId, invoiceNumber: 'INV-' + i,
  invoiceDate: new Date('2026-10-21T12:00:00Z'), dueDate: new Date('2026-10-31'), status: 'PAID', customer: { name: 'Synthetic', customerCode: 'SYN' },
  subtotal: decimal('0.10'), totalTax: decimal('0.02'), totalAmount: decimal('0.12'), paidAmount: decimal('0.12'), balanceAmount: decimal('0'), _count: { payments: 0 },
});
const matches = (row: any, where: any) => row.companyId === where.companyId && (!where.status || typeof where.status !== 'string' || row.status === where.status)
  && (!where.invoiceDate?.gte || row.invoiceDate >= where.invoiceDate.gte) && (!where.invoiceDate?.lt || row.invoiceDate < where.invoiceDate.lt);
beforeEach(() => {
  vi.clearAllMocks(); invoices = Array.from({ length: 125 }, (_, i) => makeInvoice(i));
  accounts = [{ id: 'cash', code: '1000', name: 'Cash', type: 'ASSET', parentId: null }, { id: 'income', code: '4000', name: 'Revenue', type: 'INCOME', parentId: null }];
  lines = [{ accountId: 'cash', debit: decimal('0.30'), credit: decimal('0') }, { accountId: 'income', debit: decimal('0'), credit: decimal('0.30') }];
  m.db.$transaction.mockImplementation(callback => callback(m.db));
  m.db.company.findUnique.mockResolvedValue({ currency: 'INR', country: 'INDIA' });
  m.db.user.findUnique.mockResolvedValue({ id: 'actor', companyId: 'tenant-a', status: 'ACTIVE', company: { id: 'tenant-a', status: 'ACTIVE' },
    role: { name: 'EMPLOYEE', rolePermissions: ['reports.read', 'invoices.read', 'payments.read', 'accounting.read', 'purchase_orders.read', 'supplier_invoices.read', 'supplier_payments.read', 'inventory.read', 'stock_movements.read', 'tax.read'].map(name => ({ permission: { name } })) }, permissionGrants: [] });
  m.db.salesInvoice.findMany.mockImplementation(async ({ where, skip = 0, take }) => invoices.filter(row => matches(row, where)).slice(skip, skip + take));
  m.db.salesInvoice.count.mockImplementation(async ({ where }) => invoices.filter(row => matches(row, where)).length);
  m.db.salesInvoice.aggregate.mockImplementation(async ({ where }) => ({ _sum: Object.fromEntries(['subtotal', 'totalTax', 'totalAmount', 'paidAmount', 'balanceAmount'].map(key => [key, invoices.filter(row => matches(row, where)).reduce((sum, row) => sum.plus(row[key]), decimal('0'))])) }));
  m.db.account.findMany.mockImplementation(async ({ where }) => accounts.filter(account => !where.type || where.type.in.includes(account.type)));
  m.db.journalLine.findMany.mockImplementation(async ({ where }) => lines.filter(line => !where.account.type || where.account.type.in.includes(accounts.find(account => account.id === line.accountId)?.type)));
});

it('exports all 125 authorized rows despite page/limit, matching full JSON totals', async () => {
  invoices.push(makeInvoice(999, 'tenant-b'));
  const json = await get('/reports/sales?page=3&limit=10&status=PAID');
  expect(json.status).toBe(200); expect(json.body.data.data).toHaveLength(10); expect(json.body.data.summary.totalGross).toBe('15.00');
  const csv = await get('/reports/sales?format=csv&page=3&limit=10&status=PAID');
  expect(csv.status).toBe(200); expect(csv.text.split('\r\n')).toHaveLength(126); expect(csv.text).not.toContain('INV-999');
  const args = m.db.salesInvoice.findMany.mock.calls.at(-1)![0];
  expect(args.skip).toBe(0); expect(args.take).toBe(MAX_EXPORT_ROWS + 1); expect(args.where.companyId).toBe('tenant-a');
  expect(m.db.$transaction).toHaveBeenLastCalledWith(expect.any(Function), { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  expect(m.db.$executeRaw).toHaveBeenCalled();
});
it('rejects oversized exports instead of returning the first 10,000 rows', async () => {
  m.db.salesInvoice.count.mockResolvedValue(MAX_EXPORT_ROWS + 1);
  const result = await get('/reports/sales?format=csv');
  expect(result.status).toBe(413); expect(result.body.error.code).toBe('REPORT_TOO_LARGE'); expect(result.headers['content-type']).not.toContain('text/csv');
});
it('accepts an export exactly at the row limit', async () => {
  invoices = Array.from({ length: MAX_EXPORT_ROWS }, (_, i) => makeInvoice(i));
  const report = await ReportService.getSalesReport('tenant-a', { format: 'csv', page: 8, limit: 1 });
  expect(report.data).toHaveLength(MAX_EXPORT_ROWS);
});
it('rejects a truncated/mismatched result rather than certifying complete output', async () => {
  m.db.salesInvoice.count.mockResolvedValue(126);
  expect((await get('/reports/sales?format=csv')).status).toBe(409);
});
it('retains explicit CSV byte and row caps', () => {
  expect(() => CsvExporter.buildCsv(['h'], Array.from({ length: MAX_EXPORT_ROWS + 1 }, () => ['x']))).toThrow('row limit');
  expect(() => CsvExporter.buildCsv(['h'], [['x'.repeat(MAX_CSV_BYTES + 1)]] )).toThrow('8 MiB');
});
it.each(['2026-02-29', '2026-04-31', '0000-01-01', '2026-13-01', '2026-00-01', '2026-01-00', '2026-1-01', '2026-10-21T00:00:00Z'])('rejects invalid date %s for JSON and CSV before querying', async date => {
  for (const format of ['json', 'csv']) {
    expect((await get('/reports/sales?format=' + format + '&from=' + encodeURIComponent(date))).status).toBe(400);
    expect((await get('/accounting/reports/trial-balance?format=' + format + '&asOfDate=' + encodeURIComponent(date))).status).toBe(400);
  }
  expect(m.db.$transaction).not.toHaveBeenCalled();
});
it('accepts real leap days and uses an exclusive next-day UTC boundary', async () => {
  const result = await get('/reports/sales?from=2028-02-29&to=2028-02-29'); expect(result.status).toBe(200);
  const where = m.db.salesInvoice.findMany.mock.calls[0][0].where;
  expect(where.invoiceDate.gte.toISOString()).toBe('2028-02-29T00:00:00.000Z');
  expect(where.invoiceDate.lt.toISOString()).toBe('2028-03-01T00:00:00.000Z');
});
it('includes the entire end date and excludes next-day midnight identically in JSON and CSV', async () => {
  invoices = [makeInvoice(1), makeInvoice(2), makeInvoice(3)];
  invoices[0].invoiceDate = new Date('2026-10-21T00:00:00Z'); invoices[1].invoiceDate = new Date('2026-10-21T23:59:59.999Z'); invoices[2].invoiceDate = new Date('2026-10-22T00:00:00Z');
  const url = '/reports/sales?from=2026-10-21&to=2026-10-21&status=PAID';
  const json = await get(url), csv = await get(url + '&format=csv');
  expect(json.body.data.data).toHaveLength(2); expect(json.body.data.summary.totalGross).toBe('0.24'); expect(csv.text.split('\r\n')).toHaveLength(3); expect(csv.text).not.toContain('INV-3');
});
it('uses UTC independently of local daylight-saving transitions', () => {
  expect(nextReportDay('2026-03-08').toISOString()).toBe('2026-03-09T00:00:00.000Z');
  expect(nextReportDay('2026-12-31').toISOString()).toBe('2027-01-01T00:00:00.000Z');
});
it.each(['/accounting/reports/trial-balance', '/accounting/reports/balance-sheet', '/accounting/reports/profit-loss?startDate=2026-10-01'])('rejects missing required financial dates at %s', async url => {
  expect((await get(url)).status).toBe(400); expect(m.db.$transaction).not.toHaveBeenCalled();
});
it('rejects reversed ranges and malformed query arrays consistently', async () => {
  for (const format of ['json', 'csv']) {
    expect((await get('/reports/sales?from=2026-10-22&to=2026-10-21&format=' + format)).status).toBe(400);
    expect((await get('/accounting/reports/profit-loss?startDate=2026-11-01&endDate=2026-10-01&format=' + format)).status).toBe(400);
    expect((await get('/reports/sales?from[]=2026-10-21&format=' + format)).status).toBe(400);
  }
});
it('does not claim historical stock balances or silently accept unsupported filters', async () => {
  await expect(ReportService.getInventoryReport('tenant-a', { page: 1, limit: 20, type: 'balances', from: '2026-10-21' })).rejects.toMatchObject({ code: 'UNSUPPORTED_REPORT_FILTER' });
  await expect(ReportService.getPurchasingReport('tenant-a', { page: 1, limit: 20, type: 'supplier_payments', status: 'PAID' })).rejects.toMatchObject({ code: 'UNSUPPORTED_REPORT_FILTER' });
  expect(inventoryReportQuerySchema.parse({ lowStockOnly: 'false' }).lowStockOnly).toBe(false);
});
it.each(['getTrialBalance', 'getBalanceSheet'] as const)('keeps %s exact beyond the safe monetary Number range', async method => {
  const value = '9999999999999.99';
  lines = [0, 1].flatMap(() => [{ accountId: 'cash', debit: decimal(value), credit: decimal('0') }, { accountId: 'income', debit: decimal('0'), credit: decimal(value) }]);
  const report = await FinancialReportService[method]('tenant-a', '2026-10-21');
  if ('rows' in report) { expect(report.totalDebit).toBe('19999999999999.98'); expect(report.discrepancy).toBe('0.00'); }
  else { expect(report.totalAssets).toBe('19999999999999.98'); expect(report.equity.currentPeriodEarnings).toBe('19999999999999.98'); }
  expect(report.isBalanced).toBe(true);
});
it('preserves negative P&L signs and exact posted, tenant, currency and period filters', async () => {
  accounts = [{ id: 'expense', code: '6000', name: 'Rent', type: 'EXPENSE', parentId: null }];
  lines = [{ accountId: 'expense', debit: decimal('0.10'), credit: decimal('0') }, { accountId: 'expense', debit: decimal('0.20'), credit: decimal('0') }];
  const report = await FinancialReportService.getProfitAndLoss('tenant-a', '2026-10-01', '2026-10-31');
  expect(report.netIncome).toBe('-0.30');
  expect(m.db.journalLine.findMany.mock.calls[0][0].where.journalEntry).toMatchObject({ companyId: 'tenant-a', status: 'POSTED', currency: 'INR', entryDate: { gte: new Date('2026-10-01'), lt: new Date('2026-11-01') } });
});
it('retains imbalance diagnostics without manufactured balancing entries', async () => {
  lines[1].credit = decimal('0.29');
  const trial = await FinancialReportService.getTrialBalance('tenant-a', '2026-10-21');
  const balance = await FinancialReportService.getBalanceSheet('tenant-a', '2026-10-21');
  expect(trial.isBalanced).toBe(false); expect(trial.discrepancy).toBe('0.01'); expect(balance.isBalanced).toBe(false); expect(balance.discrepancy).toBe('0.01');
});
it('rejects excessive financial source rows and malformed stored precision', async () => {
  m.db.journalLine.findMany.mockResolvedValueOnce(Array.from({ length: MAX_REPORT_SOURCE_ROWS + 1 }, () => lines[0]));
  await expect(FinancialReportService.getTrialBalance('tenant-a', '2026-10-21')).rejects.toMatchObject({ code: 'REPORT_TOO_LARGE' });
  lines[0].debit = decimal('0.001');
  await expect(FinancialReportService.getTrialBalance('tenant-a', '2026-10-21')).rejects.toMatchObject({ code: 'INVALID_LEDGER_AMOUNT' });
});
it('retains CSV quoting and blocks formulas hidden behind whitespace', () => {
  for (const value of ['=1+1', '  =1+1', '\t=1+1', '\r=1+1', '\n@cmd']) expect(CsvExporter.sanitizeCell(value)).toContain("'");
  expect(CsvExporter.sanitizeCell('name,"quoted"\nnext')).toBe('"name,""quoted""\nnext"');
});
it('does not bypass authorization for a complete export', async () => {
  expect((await request(app).get('/reports/sales?format=csv')).status).toBe(401);
  expect((await get('/reports/sales?format=csv&companyId=tenant-b')).status).toBe(403);
  expect(m.db.$transaction).not.toHaveBeenCalled();
});
it('validates service inputs rather than trusting controller-only validation', () => {
  expect(salesReportQuerySchema.safeParse({ from: '2026-02-29' }).success).toBe(false);
});

const exportCases = [
  ['/reports/purchasing?type=purchase_orders', m.db.purchaseOrder],
  ['/reports/purchasing?type=goods_receipts', m.db.goodsReceipt],
  ['/reports/purchasing?type=supplier_bills', m.db.supplierInvoice],
  ['/reports/purchasing?type=supplier_payments', m.db.supplierPayment],
  ['/reports/inventory?type=balances', m.db.inventoryStock],
  ['/reports/inventory?type=movements', m.db.stockMovement],
  ['/reports/tax-summary?', m.db.salesInvoice],
] as const;
function operationalRow(i: number): any {
  return { ...makeInvoice(i), poNumber: 'PO-' + i, orderDate: new Date('2026-10-21'), grnNumber: 'GRN-' + i,
    receiptDate: new Date('2026-10-21'), supplier: { name: 'Synthetic supplier', supplierCode: 'SYN' }, warehouse: { name: 'Warehouse', warehouseCode: 'WH' },
    _count: { lines: 1, goodsReceipts: 1, payments: 0 }, purchaseOrder: { poNumber: 'PO-' + i, supplier: { name: 'Synthetic supplier' } },
    internalRefNumber: 'BILL-' + i, supplierInvoiceNumber: 'SINV-' + i, paymentDate: new Date('2026-10-21'), paymentNumber: 'PAY-' + i,
    amount: decimal('0.12'), paymentMethod: 'CASH', supplierInvoice: { internalRefNumber: 'BILL-' + i }, referenceNumber: '',
    product: { name: 'Product', sku: 'SKU-' + i, category: { name: 'Category' }, unit: { code: 'EA' }, reorderLevel: 1 },
    location: null, quantity: decimal('1.2345'), averageCost: decimal('2.0001'), balanceAfter: decimal('1.2345'),
    createdAt: new Date('2026-10-21'), movementType: 'RECEIPT', performedBy: { fullName: 'Synthetic actor' },
    taxableAmount: decimal('0.10'), cgstTotal: decimal('0.01'), sgstTotal: decimal('0.01'), igstTotal: decimal('0'), vatTotal: decimal('0'),
  };
}
it.each(exportCases)('exports the complete authorized subtype at %s', async (url, model) => {
  model.findMany.mockResolvedValue(Array.from({ length: 125 }, (_, i) => operationalRow(i)));
  if ('count' in model) model.count.mockResolvedValue(125);
  if ('aggregate' in model) model.aggregate.mockResolvedValue({ _sum: {} });
  const response = await get(url + '&format=csv&page=4&limit=1');
  expect(response.status).toBe(200); expect(response.text.split('\r\n')).toHaveLength(126);
  expect(model.findMany.mock.calls[0][0]).toMatchObject({ where: { companyId: 'tenant-a' }, take: MAX_EXPORT_ROWS + 1 });
  if (url.includes('inventory')) expect(response.text).toContain('1.2345');
});
it.each(exportCases)('refuses truncation for oversized subtype %s', async (url, model) => {
  model.findMany.mockResolvedValue(Array.from({ length: MAX_EXPORT_ROWS + 1 }, (_, i) => operationalRow(i)));
  if ('count' in model) model.count.mockResolvedValue(MAX_EXPORT_ROWS + 1);
  if ('aggregate' in model) model.aggregate.mockResolvedValue({ _sum: {} });
  expect((await get(url + '&format=csv')).status).toBe(413);
});
