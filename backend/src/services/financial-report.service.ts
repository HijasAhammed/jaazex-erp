import { Prisma } from '@prisma/client';
import { assertReportCompanyId } from '../utils/report-tenant';
import { reportSnapshot } from '../utils/report-snapshot';
import { assertReportRows, MAX_EXPORT_ROWS, MAX_REPORT_SOURCE_ROWS, nextReportDay } from '../utils/report-bounds';
import { trialBalanceQuerySchema, profitAndLossQuerySchema, balanceSheetQuerySchema } from '../validators/financial-report.validator';
import { AppError } from '../utils/app-error';
import { CsvExporter } from '../utils/csv-exporter';

// Source rows are bounded; 40 digits preserve sums beyond individual DECIMAL(15,2) values.
const D = Prisma.Decimal.clone({ precision: 40 });
type Money = string;
export interface TrialBalanceItem { accountId: string; code: string; name: string; type: string; parentId: string | null; debit: Money; credit: Money }
export interface TrialBalanceReport { asOfDate: string; currency: string; rows: TrialBalanceItem[]; totalDebit: Money; totalCredit: Money; isBalanced: boolean; discrepancy: Money }
export interface StatementItem { accountId: string; code: string; name: string; type: string; amount: Money }
interface Section { items: StatementItem[]; total: Money }
export interface ProfitAndLossReport {
  startDate: string; endDate: string; currency: string; operatingRevenue: Section; costOfGoodsSold: Section;
  grossProfit: Money; operatingExpenses: Section; netOperatingIncome: Money; otherIncome: Section; otherExpenses: Section; netIncome: Money;
}
export interface BalanceSheetReport {
  asOfDate: string; currency: string; assets: Section; liabilities: Section;
  equity: Section & { currentPeriodEarnings: Money }; totalAssets: Money; totalLiabilitiesAndEquity: Money; isBalanced: boolean; discrepancy: Money;
}
type AccountRow = { id: string; code: string; name: string; type: string; parentId: string | null };
function section(items: StatementItem[]): Section {
  return { items, total: items.reduce((sum, item) => sum.plus(item.amount), new D(0)).toFixed(2) };
}
export class FinancialReportService {
  private static async ledger(tx: Prisma.TransactionClient, companyId: string, end: string, start?: string, profitOnly = false) {
    const company = await tx.company.findUnique({ where: { id: companyId }, select: { currency: true } });
    if (!company || !['INR', 'AED'].includes(company.currency)) throw AppError.notFound('Report company unavailable', 'COMPANY_NOT_FOUND');
    const accountFilter = { companyId, isGroup: false, ...(profitOnly ? { type: { in: ['INCOME', 'EXPENSE'] } } : {}) };
    const accounts = await tx.account.findMany({ where: accountFilter, select: { id: true, code: true, name: true, type: true, parentId: true }, orderBy: { code: 'asc' }, take: MAX_EXPORT_ROWS + 1 });
    assertReportRows(accounts, MAX_EXPORT_ROWS);
    const lines = await tx.journalLine.findMany({
      where: { account: accountFilter, journalEntry: { companyId, status: 'POSTED', currency: company.currency,
        entryDate: { ...(start ? { gte: new Date(`${start}T00:00:00.000Z`) } : {}), lt: nextReportDay(end) } } },
      select: { accountId: true, debit: true, credit: true }, orderBy: { id: 'asc' }, take: MAX_REPORT_SOURCE_ROWS + 1,
    });
    assertReportRows(lines, MAX_REPORT_SOURCE_ROWS);
    const totals = new Map(accounts.map(account => [account.id, { debit: new D(0), credit: new D(0) }]));
    for (const line of lines) {
      const total = totals.get(line.accountId);
      if (!total) throw AppError.conflict('Ledger account scope is inconsistent', 'REPORT_INCOMPLETE');
      const debit = new D(line.debit.toString()), credit = new D(line.credit.toString());
      if (!debit.isFinite() || !credit.isFinite() || debit.lt(0) || credit.lt(0) || debit.decimalPlaces() > 2 || credit.decimalPlaces() > 2) {
        throw AppError.conflict('Ledger amount precision is invalid', 'INVALID_LEDGER_AMOUNT');
      }
      total.debit = total.debit.plus(debit); total.credit = total.credit.plus(credit);
    }
    return { accounts, totals, currency: company.currency };
  }

  static async getTrialBalance(companyId: string, asOfDate?: string): Promise<TrialBalanceReport> {
    assertReportCompanyId(companyId);
    const dates = trialBalanceQuerySchema.parse({ asOfDate });
    return reportSnapshot(async tx => {
      const { accounts, totals, currency } = await this.ledger(tx, companyId, dates.asOfDate);
      const rows: TrialBalanceItem[] = [];
      let totalDebit = new D(0), totalCredit = new D(0);
      for (const account of accounts) {
        const total = totals.get(account.id)!;
        if (total.debit.isZero() && total.credit.isZero()) continue;
        const net = total.debit.minus(total.credit);
        const debit = net.gte(0) ? net : new D(0), credit = net.lt(0) ? net.abs() : new D(0);
        rows.push({ accountId: account.id, code: account.code, name: account.name, type: account.type, parentId: account.parentId, debit: debit.toFixed(2), credit: credit.toFixed(2) });
        totalDebit = totalDebit.plus(debit); totalCredit = totalCredit.plus(credit);
      }
      const discrepancy = totalDebit.minus(totalCredit).abs();
      return { asOfDate: dates.asOfDate, currency, rows, totalDebit: totalDebit.toFixed(2), totalCredit: totalCredit.toFixed(2), isBalanced: discrepancy.isZero(), discrepancy: discrepancy.toFixed(2) };
    });
  }

  static async getProfitAndLoss(companyId: string, startDate?: string, endDate?: string): Promise<ProfitAndLossReport> {
    assertReportCompanyId(companyId);
    const dates = profitAndLossQuerySchema.parse({ startDate, endDate });
    return reportSnapshot(async tx => {
      const { accounts, totals, currency } = await this.ledger(tx, companyId, dates.endDate, dates.startDate, true);
      const revenue: StatementItem[] = [], costs: StatementItem[] = [], expenses: StatementItem[] = [];
      for (const account of accounts) {
        const total = totals.get(account.id)!;
        const amount = account.type === 'INCOME' ? total.credit.minus(total.debit) : total.debit.minus(total.credit);
        if (amount.isZero()) continue;
        const item = this.item(account, amount);
        if (account.type === 'INCOME') revenue.push(item);
        // Preserve the existing classification convention; do not invent accounting policy.
        else if (account.name.toLowerCase().includes('cost of goods') || account.name.toLowerCase().includes('cogs') || account.code.startsWith('50')) costs.push(item);
        else expenses.push(item);
      }
      const operatingRevenue = section(revenue), costOfGoodsSold = section(costs), operatingExpenses = section(expenses);
      const gross = new D(operatingRevenue.total).minus(costOfGoodsSold.total), net = gross.minus(operatingExpenses.total);
      return { startDate: dates.startDate, endDate: dates.endDate, currency, operatingRevenue, costOfGoodsSold, operatingExpenses,
        grossProfit: gross.toFixed(2), netOperatingIncome: net.toFixed(2), netIncome: net.toFixed(2), otherIncome: section([]), otherExpenses: section([]) };
    });
  }

  private static item(account: AccountRow, amount: Prisma.Decimal): StatementItem {
    return { accountId: account.id, code: account.code, name: account.name, type: account.type, amount: amount.toFixed(2) };
  }
  static async getBalanceSheet(companyId: string, asOfDate?: string): Promise<BalanceSheetReport> {
    assertReportCompanyId(companyId);
    const dates = balanceSheetQuerySchema.parse({ asOfDate });
    return reportSnapshot(async tx => {
      const { accounts, totals, currency } = await this.ledger(tx, companyId, dates.asOfDate);
      const assetItems: StatementItem[] = [], liabilityItems: StatementItem[] = [], equityItems: StatementItem[] = [];
      let earnings = new D(0);
      for (const account of accounts) {
        const total = totals.get(account.id)!;
        const debitNet = total.debit.minus(total.credit), creditNet = debitNet.negated();
        if (account.type === 'INCOME' || account.type === 'EXPENSE') earnings = earnings.plus(creditNet);
        else {
          const amount = account.type === 'ASSET' ? debitNet : creditNet;
          if (!amount.isZero()) (account.type === 'ASSET' ? assetItems : account.type === 'LIABILITY' ? liabilityItems : equityItems).push(this.item(account, amount));
        }
      }
      const assets = section(assetItems), liabilities = section(liabilityItems), baseEquity = section(equityItems);
      const equity = { ...baseEquity, currentPeriodEarnings: earnings.toFixed(2), total: new D(baseEquity.total).plus(earnings).toFixed(2) };
      const other = new D(liabilities.total).plus(equity.total), discrepancy = new D(assets.total).minus(other).abs();
      return { asOfDate: dates.asOfDate, currency, assets, liabilities, equity, totalAssets: assets.total,
        totalLiabilitiesAndEquity: other.toFixed(2), isBalanced: discrepancy.isZero(), discrepancy: discrepancy.toFixed(2) };
    });
  }

  static exportTrialBalanceCsv(report: TrialBalanceReport): string {
    const headers = ['Account Code', 'Account Name', 'Type', `Debit (${report.currency})`, `Credit (${report.currency})`];
    const rows = report.rows.map((r) => [
      r.code,
      r.name,
      r.type,
      r.debit,
      r.credit,
    ]);

    // Totals line
    rows.push([
      'TOTAL',
      report.isBalanced ? 'BALANCED' : `OUT OF BALANCE (Diff: ${report.discrepancy})`,
      '',
      report.totalDebit,
      report.totalCredit,
    ]);

    return CsvExporter.buildCsv(headers, rows);
  }

  static exportProfitAndLossCsv(report: ProfitAndLossReport): string {
    const headers = ['Section', 'Account Code', 'Account Name', `Amount (${report.currency})`];
    const rows: (string | number | null | undefined)[][] = [];

    // Operating Revenue
    for (const item of report.operatingRevenue.items) {
      rows.push(['Operating Revenue', item.code, item.name, item.amount]);
    }
    rows.push(['Operating Revenue Total', '', '', report.operatingRevenue.total]);

    // Cost of Goods Sold
    for (const item of report.costOfGoodsSold.items) {
      rows.push(['Cost of Goods Sold', item.code, item.name, item.amount]);
    }
    rows.push(['Cost of Goods Sold Total', '', '', report.costOfGoodsSold.total]);

    // Gross Profit
    rows.push(['GROSS PROFIT', '', '', report.grossProfit]);

    // Operating Expenses
    for (const item of report.operatingExpenses.items) {
      rows.push(['Operating Expenses', item.code, item.name, item.amount]);
    }
    rows.push(['Operating Expenses Total', '', '', report.operatingExpenses.total]);

    // Net Income
    rows.push(['NET INCOME / (LOSS)', '', '', report.netIncome]);

    return CsvExporter.buildCsv(headers, rows);
  }

  static exportBalanceSheetCsv(report: BalanceSheetReport): string {
    const headers = ['Category', 'Account Code', 'Account Name', `Amount (${report.currency})`];
    const rows: (string | number | null | undefined)[][] = [];

    // Assets
    for (const item of report.assets.items) {
      rows.push(['Assets', item.code, item.name, item.amount]);
    }
    rows.push(['TOTAL ASSETS', '', '', report.assets.total]);

    // Liabilities
    for (const item of report.liabilities.items) {
      rows.push(['Liabilities', item.code, item.name, item.amount]);
    }
    rows.push(['TOTAL LIABILITIES', '', '', report.liabilities.total]);

    // Equity
    for (const item of report.equity.items) {
      rows.push(['Equity', item.code, item.name, item.amount]);
    }
    rows.push(['Current Period Earnings / (Loss)', '', '', report.equity.currentPeriodEarnings]);
    rows.push(['TOTAL EQUITY', '', '', report.equity.total]);

    // Diagnostic
    rows.push([
      'TOTAL LIABILITIES & EQUITY',
      report.isBalanced ? 'BALANCED' : `OUT OF BALANCE (Diff: ${report.discrepancy})`,
      '',
      report.totalLiabilitiesAndEquity,
    ]);

    return CsvExporter.buildCsv(headers, rows);
  }
}
