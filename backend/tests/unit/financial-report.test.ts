import { describe, it, expect, vi, beforeEach } from 'vitest';
import { FinancialReportService } from '../../src/services/financial-report.service';
import { prisma } from '../../src/config/database';

vi.mock('../../src/config/database', () => ({
  prisma: {
    $transaction: vi.fn(callback => callback(prisma)),
    $executeRaw: vi.fn().mockResolvedValue(0),
    company: {
      findUnique: vi.fn(),
    },
    account: {
      findMany: vi.fn(),
    },
    journalLine: {
      findMany: vi.fn(),
    },
  },
}));

describe('FinancialReportService (Task 7 Offline Unit Tests)', () => {
  const companyId = '11111111-1111-1111-1111-111111111111';

  beforeEach(() => {
    vi.clearAllMocks();
    (prisma.company.findUnique as any).mockResolvedValue({
      id: companyId,
      currency: 'INR',
    });
  });

  describe('Trial Balance', () => {
    it('generates a balanced trial balance with debit-normal and credit-normal balances', async () => {
      // Mock accounts (leaf accounts only)
      (prisma.account.findMany as any).mockResolvedValue([
        { id: 'acc-cash', code: '1000', name: 'Cash', type: 'ASSET', parentId: null },
        { id: 'acc-ar', code: '1200', name: 'Accounts Receivable', type: 'ASSET', parentId: null },
        { id: 'acc-ap', code: '2000', name: 'Accounts Payable', type: 'LIABILITY', parentId: null },
        { id: 'acc-rev', code: '4000', name: 'Sales Revenue', type: 'INCOME', parentId: null },
      ]);

      // Mock posted journal lines
      // Cash: Debit 5000
      // AR: Debit 1000
      // AP: Credit 2000
      // Rev: Credit 4000
      // Total Debits = 6000, Total Credits = 6000
      (prisma.journalLine.findMany as any).mockResolvedValue([
        { accountId: 'acc-cash', debit: 5000, credit: 0 },
        { accountId: 'acc-ar', debit: 1000, credit: 0 },
        { accountId: 'acc-ap', debit: 0, credit: 2000 },
        { accountId: 'acc-rev', debit: 0, credit: 4000 },
      ]);

      const report = await FinancialReportService.getTrialBalance(companyId, '2026-10-21');

      expect(report.currency).toBe('INR');
      expect(report.totalDebit).toBe('6000.00');
      expect(report.totalCredit).toBe('6000.00');
      expect(report.isBalanced).toBe(true);
      expect(report.discrepancy).toBe('0.00');
      expect(report.rows).toHaveLength(4);

      // Verify safe CSV export
      const csv = FinancialReportService.exportTrialBalanceCsv(report);
      expect(csv).toContain('Account Code,Account Name,Type,Debit (INR),Credit (INR)');
      expect(csv).toContain('TOTAL,BALANCED,,6000.00,6000.00');
    });

    it('accurately reports unbalanced state without inventing plug numbers', async () => {
      (prisma.account.findMany as any).mockResolvedValue([
        { id: 'acc-cash', code: '1000', name: 'Cash', type: 'ASSET', parentId: null },
        { id: 'acc-rev', code: '4000', name: 'Sales Revenue', type: 'INCOME', parentId: null },
      ]);

      // Intentionally unbalanced synthetic lines
      (prisma.journalLine.findMany as any).mockResolvedValue([
        { accountId: 'acc-cash', debit: 5000, credit: 0 },
        { accountId: 'acc-rev', debit: 0, credit: 4800 },
      ]);

      const report = await FinancialReportService.getTrialBalance(companyId, '2026-10-21');

      expect(report.totalDebit).toBe('5000.00');
      expect(report.totalCredit).toBe('4800.00');
      expect(report.isBalanced).toBe(false);
      expect(report.discrepancy).toBe('200.00');

      const csv = FinancialReportService.exportTrialBalanceCsv(report);
      expect(csv).toContain('OUT OF BALANCE (Diff: 200.00)');
    });
  });

  describe('Profit & Loss Statement', () => {
    it('computes Revenue, COGS, Gross Profit, Operating Expenses and Net Income correctly', async () => {
      (prisma.account.findMany as any).mockResolvedValue([
        { id: 'acc-rev', code: '4000', name: 'Sales Revenue', type: 'INCOME' },
        { id: 'acc-cogs', code: '5000', name: 'Cost of Goods Sold', type: 'EXPENSE' },
        { id: 'acc-rent', code: '6000', name: 'Office Rent', type: 'EXPENSE' },
      ]);

      (prisma.journalLine.findMany as any).mockResolvedValue([
        { accountId: 'acc-rev', debit: 0, credit: 10000 },
        { accountId: 'acc-cogs', debit: 4000, credit: 0 },
        { accountId: 'acc-rent', debit: 1500, credit: 0 },
      ]);

      const report = await FinancialReportService.getProfitAndLoss(
        companyId,
        '2026-10-01',
        '2026-10-31'
      );

      expect(report.operatingRevenue.total).toBe('10000.00');
      expect(report.costOfGoodsSold.total).toBe('4000.00');
      expect(report.grossProfit).toBe('6000.00');
      expect(report.operatingExpenses.total).toBe('1500.00');
      expect(report.netIncome).toBe('4500.00');

      const csv = FinancialReportService.exportProfitAndLossCsv(report);
      expect(csv).toContain('GROSS PROFIT,,,6000.00');
      expect(csv).toContain('NET INCOME / (LOSS),,,4500.00');
    });
  });

  describe('Balance Sheet', () => {
    it('balances Assets = Liabilities + Equity (including current period earnings rollup)', async () => {
      (prisma.account.findMany as any).mockResolvedValue([
        { id: 'acc-bank', code: '1010', name: 'Bank Account', type: 'ASSET' },
        { id: 'acc-ap', code: '2010', name: 'Accounts Payable', type: 'LIABILITY' },
        { id: 'acc-cap', code: '3010', name: 'Share Capital', type: 'EQUITY' },
        { id: 'acc-rev', code: '4010', name: 'Product Revenue', type: 'INCOME' },
        { id: 'acc-exp', code: '6010', name: 'Utilities', type: 'EXPENSE' },
      ]);

      // Activity:
      // Bank debit: 10000 (Capital 5000 + Revenue 5000)
      // Capital credit: 5000
      // Revenue credit: 5000
      // Expense debit: 1000
      // Bank credit: 1000 (for expense)
      // Net Bank: 9000
      // Net Capital: 5000
      // Net Income (Earnings): 5000 - 1000 = 4000
      // Liabilities: 0
      // Total Assets = 9000
      // Total Equity + Earnings = 5000 + 4000 = 9000
      (prisma.journalLine.findMany as any).mockResolvedValue([
        { accountId: 'acc-bank', debit: 10000, credit: 1000, account: { type: 'ASSET' } },
        { accountId: 'acc-cap', debit: 0, credit: 5000, account: { type: 'EQUITY' } },
        { accountId: 'acc-rev', debit: 0, credit: 5000, account: { type: 'INCOME' } },
        { accountId: 'acc-exp', debit: 1000, credit: 0, account: { type: 'EXPENSE' } },
      ]);

      const report = await FinancialReportService.getBalanceSheet(companyId, '2026-10-31');

      expect(report.totalAssets).toBe('9000.00');
      expect(report.liabilities.total).toBe('0.00');
      expect(report.equity.currentPeriodEarnings).toBe('4000.00');
      expect(report.equity.total).toBe('9000.00');
      expect(report.totalLiabilitiesAndEquity).toBe('9000.00');
      expect(report.isBalanced).toBe(true);
      expect(report.discrepancy).toBe('0.00');

      const csv = FinancialReportService.exportBalanceSheetCsv(report);
      expect(csv).toContain('TOTAL ASSETS,,,9000.00');
      expect(csv).toContain('Current Period Earnings / (Loss),,,4000.00');
      expect(csv).toContain('TOTAL LIABILITIES & EQUITY,BALANCED,,9000.00');
    });
  });
});

