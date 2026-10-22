import { beforeEach, expect, it, vi } from 'vitest';
const m = vi.hoisted(() => {
  const model = () => ({ findMany: vi.fn(async (_args: unknown) => []), count: vi.fn(async (_args: unknown) => 0), aggregate: vi.fn(async (_args: unknown) => ({ _sum: {} })) });
  return { db: { $transaction: vi.fn(), $executeRaw: vi.fn().mockResolvedValue(0), company: { findUnique: vi.fn().mockResolvedValue({ currency: 'INR', country: 'INDIA' }) },
    salesInvoice: model(), purchaseOrder: model(), goodsReceipt: model(), supplierInvoice: model(), supplierPayment: model(),
    inventoryStock: model(), stockMovement: model(), account: model(), journalLine: model() } };
});
vi.mock('../../src/config/env', () => { throw new Error('No environment access'); });
vi.mock('../../src/config/database', () => ({ prisma: m.db }));
import { ReportService as operational } from '../../src/services/report.service';
import { FinancialReportService as financial } from '../../src/services/financial-report.service';
beforeEach(() => { vi.clearAllMocks(); m.db.$transaction.mockImplementation(callback => callback(m.db)); });
const companyId = 'tenant-a';
const base = { page: 1, limit: 20, from: '2026-10-01', to: '2026-10-31' };
const cases = [
  ['sales', () => operational.getSalesReport(companyId, base), m.db.salesInvoice],
  ['purchase orders', () => operational.getPurchasingReport(companyId, { ...base, type: 'purchase_orders' }), m.db.purchaseOrder],
  ['goods receipts', () => operational.getPurchasingReport(companyId, { ...base, type: 'goods_receipts' }), m.db.goodsReceipt],
  ['supplier bills', () => operational.getPurchasingReport(companyId, { ...base, type: 'supplier_bills' }), m.db.supplierInvoice],
  ['supplier payments', () => operational.getPurchasingReport(companyId, { ...base, type: 'supplier_payments' }), m.db.supplierPayment],
  ['stock', () => operational.getInventoryReport(companyId, { page: 1, limit: 20, type: 'balances', categoryId: '11111111-1111-4111-8111-111111111111' }), m.db.inventoryStock],
  ['movements', () => operational.getInventoryReport(companyId, { ...base, type: 'movements' }), m.db.stockMovement],
  ['tax', () => operational.getTaxSummaryReport(companyId, base), m.db.salesInvoice],
] as const;
it.each(cases)('scopes %s rows/counts/aggregates to the authenticated tenant', async (_name, run, model) => {
  await run();
  for (const method of [model.findMany, model.count, model.aggregate]) {
    for (const [args] of method.mock.calls as any[]) expect(args.where.companyId).toBe(companyId);
  }
  expect(model.findMany).toHaveBeenCalled();
  if (model === m.db.purchaseOrder) {
    expect(model.findMany.mock.calls[0][0]).toMatchObject({ include: { _count: { select: { goodsReceipts: { where: { companyId } } } } } });
  }
});
it('scopes joined sales payments and customer, not just the invoice', async () => {
  await operational.getSalesReport(companyId, base);
  const args: any = m.db.salesInvoice.findMany.mock.calls[0][0];
  expect(args.where.customer).toEqual({ companyId });
  expect(args.include._count.select.payments.where).toEqual({ companyId });
});
it('preserves product tenant filters when applying inventory category filtering', async () => {
  await operational.getInventoryReport(companyId, { page: 1, limit: 20, type: 'balances', categoryId: '11111111-1111-4111-8111-111111111111' });
  const args: any = m.db.inventoryStock.findMany.mock.calls[0][0];
  expect(args.where.product).toEqual({ companyId, categoryId: '11111111-1111-4111-8111-111111111111', category: { companyId }, unit: { companyId } });
  expect(args.where.warehouse).toEqual({ companyId });
});
it('scopes supplier payment joins to the same tenant', async () => {
  await operational.getPurchasingReport(companyId, { ...base, type: 'supplier_payments' });
  const args: any = m.db.supplierPayment.findMany.mock.calls[0][0];
  expect(args.where.supplier).toEqual({ companyId }); expect(args.where.supplierInvoice).toEqual({ companyId });
});
it.each(['getTrialBalance', 'getProfitAndLoss', 'getBalanceSheet'] as const)('scopes %s journal and account sides of each join', async method => {
  await financial[method](companyId, '2026-10-01', '2026-10-31');
  const args: any = m.db.journalLine.findMany.mock.calls[0][0];
  expect(args.where.journalEntry).toMatchObject({ companyId, status: 'POSTED' });
  expect(args.where.account).toMatchObject({ companyId });
  expect(m.db.account.findMany.mock.calls[0][0]).toMatchObject({ where: { companyId } });
});
it.each(['getTrialBalance', 'getProfitAndLoss', 'getBalanceSheet'] as const)('fails closed before querying %s without companyId', async method => {
  await expect(financial[method]('')).rejects.toMatchObject({ code: 'REPORT_TENANT_REQUIRED' });
  expect(m.db.journalLine.findMany).not.toHaveBeenCalled();
});
it.each(['getSalesReport', 'getPurchasingReport', 'getInventoryReport', 'getTaxSummaryReport'] as const)('fails closed before querying %s without companyId', async method => {
  await expect((operational[method] as any)(undefined, base)).rejects.toMatchObject({ code: 'REPORT_TENANT_REQUIRED' });
  expect(m.db.company.findUnique).not.toHaveBeenCalled(); expect(m.db.salesInvoice.findMany).not.toHaveBeenCalled();
});
