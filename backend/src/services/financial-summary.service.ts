import { AccountsPayableService } from './accounts-payable.service';
import { Prisma } from '@prisma/client';
import { prisma } from '../config/database';
import { AppError } from '../utils/app-error';
import { Decimal } from '@prisma/client/runtime/library';

export interface ReportingPeriod {
  year: number;
  startDate: string;
  endDate: string;
}

export interface InvoicedSalesSummary {
  netSales: string;
  tax: string;
  gross: string;
  invoiceCount: number;
}

export interface AccountsReceivableSummary {
  totalOutstanding: string;
  current: string;
  overdue: string;
  invoiceCount: number;
}

export interface MonthlySalesEntry {
  month: number;
  monthName: string;
  netSales: string;
  tax: string;
  gross: string;
  invoiceCount: number;
}

export interface InvoiceStatusDistribution {
  DRAFT: number;
  FINALIZED: number;
  PARTIALLY_PAID: number;
  PAID: number;
  CANCELLED: number;
  total: number;
}

export type AccountsPayableSummary = {available:false;amount:null} | {available:true;amount:string;overdue:string};

export interface FinancialSummaryResponse {
  currency: string;
  timezone: string;
  asOf: string;
  reportingPeriod: ReportingPeriod;
  invoicedSales: InvoicedSalesSummary;
  accountsReceivable: AccountsReceivableSummary;
  monthlySales: MonthlySalesEntry[];
  invoiceStatusDistribution: InvoiceStatusDistribution;
  overdueCount: number;
  accountsPayable: AccountsPayableSummary;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export class FinancialSummaryService {
  /**
   * Resolves the primary reporting timezone for a company based on its country
   */
  static resolveTimezone(country?: string | null): string {
    if (country === 'INDIA') return 'Asia/Kolkata';
    if (country === 'UAE') return 'Asia/Dubai';
    return 'UTC';
  }

  /**
   * Calculates standard UTC offset in minutes for a timezone (DST-safe)
   */
  private static getTimezoneOffsetMinutes(timeZone: string, date: Date): number {
    const utcDate = new Date(date.toLocaleString('en-US', { timeZone: 'UTC' }));
    const tzDate = new Date(date.toLocaleString('en-US', { timeZone }));
    return Math.round((tzDate.getTime() - utcDate.getTime()) / 60000);
  }

  /**
   * Converts local date components into an exact UTC Date
   */
  private static createUtcFromLocal(
    year: number,
    month: number,
    day: number,
    hour: number,
    minute: number,
    second: number,
    offsetMinutes: number
  ): Date {
    const utcMillis = Date.UTC(year, month - 1, day, hour, minute, second) - offsetMinutes * 60000;
    return new Date(utcMillis);
  }

  /**
   * Computes the financial summary for a tenant within a single consistent snapshot.
   */
  static async getFinancialSummary(companyId: string, asOf: Date = new Date(), includePayables = false): Promise<FinancialSummaryResponse> {
    return prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY');
      // 1. Fetch authenticated company
      const company = await tx.company.findUnique({
        where: { id: companyId },
      });

      if (!company) {
        throw AppError.notFound('Company not found', 'COMPANY_NOT_FOUND');
      }

      const timezone = this.resolveTimezone(company.country);
      const offsetMinutes = this.getTimezoneOffsetMinutes(timezone, asOf);

      // Determine local calendar year in the company's timezone
      const localYearStr = new Intl.DateTimeFormat('en-US', { timeZone: timezone, year: 'numeric' }).format(asOf);
      const reportingYear = parseInt(localYearStr, 10);

      // Explicit UTC boundaries for the local reporting year
      const yearStartUtc = this.createUtcFromLocal(reportingYear, 1, 1, 0, 0, 0, offsetMinutes);
      const yearEndUtc = this.createUtcFromLocal(reportingYear + 1, 1, 1, 0, 0, 0, offsetMinutes);

      // Explicit UTC boundaries for each of the 12 local calendar months
      const monthsInfo = Array.from({ length: 12 }, (_, i) => {
        const monthNum = i + 1;
        const startUtc = this.createUtcFromLocal(reportingYear, monthNum, 1, 0, 0, 0, offsetMinutes);
        const endUtc =
          monthNum === 12
            ? this.createUtcFromLocal(reportingYear + 1, 1, 1, 0, 0, 0, offsetMinutes)
            : this.createUtcFromLocal(reportingYear, monthNum + 1, 1, 0, 0, 0, offsetMinutes);
        return {
          month: monthNum,
          monthName: MONTH_NAMES[i],
          startUtc,
          endUtc,
        };
      });

      // 2. Fetch all company invoices and associated payments to verify integrity
      const allInvoices = await tx.salesInvoice.findMany({
        where: { companyId },
        include: {
          payments: true,
        },
      });

      // 3. Strict Financial Integrity Verification
      for (const inv of allInvoices) {
        // Currency consistency check
        if (inv.currency !== company.currency) {
          throw AppError.internal(
            'Financial integrity check failed: currency mismatch detected between invoice and company base currency',
            'FINANCIAL_INTEGRITY_ERROR'
          );
        }

        const totalAmount = new Decimal(inv.totalAmount);
        const paidAmount = new Decimal(inv.paidAmount);
        const balanceAmount = new Decimal(inv.balanceAmount);

        let committedPaymentsSum = new Decimal(0);
        for (const payment of inv.payments) {
          if (payment.currency !== company.currency) {
            throw AppError.internal(
              'Financial integrity check failed: currency mismatch detected between payment and company base currency',
              'FINANCIAL_INTEGRITY_ERROR'
            );
          }
          committedPaymentsSum = committedPaymentsSum.add(new Decimal(payment.amount));
        }

        // Issued invoices must maintain exact arithmetic consistency
        if (['FINALIZED', 'PARTIALLY_PAID', 'PAID'].includes(inv.status)) {
          if (!paidAmount.equals(committedPaymentsSum)) {
            throw AppError.internal(
              `Financial integrity check failed: stored paidAmount (${paidAmount}) does not match committed payments sum (${committedPaymentsSum}) on invoice ${inv.invoiceNumber}`,
              'FINANCIAL_INTEGRITY_ERROR'
            );
          }

          const calculatedBalance = totalAmount.sub(paidAmount);
          if (!balanceAmount.equals(calculatedBalance)) {
            throw AppError.internal(
              `Financial integrity check failed: stored balanceAmount (${balanceAmount}) does not match totalAmount minus paidAmount (${calculatedBalance}) on invoice ${inv.invoiceNumber}`,
              'FINANCIAL_INTEGRITY_ERROR'
            );
          }

          if (paidAmount.greaterThan(totalAmount)) {
            throw AppError.internal(
              `Financial integrity check failed: overpayment detected on invoice ${inv.invoiceNumber}`,
              'FINANCIAL_INTEGRITY_ERROR'
            );
          }

          if (balanceAmount.lessThan(0)) {
            throw AppError.internal(
              `Financial integrity check failed: negative balance detected on invoice ${inv.invoiceNumber}`,
              'FINANCIAL_INTEGRITY_ERROR'
            );
          }
        }
      }

      // 4. Invoiced Sales & Monthly Sales Calculation (Reporting Year only)
      let yearNetSales = new Decimal(0);
      let yearTax = new Decimal(0);
      let yearGross = new Decimal(0);
      let yearInvoiceCount = 0;

      const monthlySalesAccumulators = monthsInfo.map((m) => ({
        month: m.month,
        monthName: m.monthName,
        netSales: new Decimal(0),
        tax: new Decimal(0),
        gross: new Decimal(0),
        invoiceCount: 0,
      }));

      // Invoice status distribution for the reporting year
      const statusDistribution: Record<string, number> = {
        DRAFT: 0,
        FINALIZED: 0,
        PARTIALLY_PAID: 0,
        PAID: 0,
        CANCELLED: 0,
      };

      for (const inv of allInvoices) {
        const invoiceDate = new Date(inv.invoiceDate);

        if (invoiceDate >= yearStartUtc && invoiceDate < yearEndUtc) {
          if (statusDistribution[inv.status] !== undefined) {
            statusDistribution[inv.status]++;
          }

          if (['FINALIZED', 'PARTIALLY_PAID', 'PAID'].includes(inv.status)) {
            yearNetSales = yearNetSales.add(new Decimal(inv.taxableAmount));
            yearTax = yearTax.add(new Decimal(inv.totalTax));
            yearGross = yearGross.add(new Decimal(inv.totalAmount));
            yearInvoiceCount++;

            for (let i = 0; i < monthsInfo.length; i++) {
              const m = monthsInfo[i];
              if (invoiceDate >= m.startUtc && invoiceDate < m.endUtc) {
                monthlySalesAccumulators[i].netSales = monthlySalesAccumulators[i].netSales.add(
                  new Decimal(inv.taxableAmount)
                );
                monthlySalesAccumulators[i].tax = monthlySalesAccumulators[i].tax.add(new Decimal(inv.totalTax));
                monthlySalesAccumulators[i].gross = monthlySalesAccumulators[i].gross.add(
                  new Decimal(inv.totalAmount)
                );
                monthlySalesAccumulators[i].invoiceCount++;
                break;
              }
            }
          }
        }
      }

      // 5. Accounts Receivable Calculation (All issued invoices regardless of year)
      let totalOutstanding = new Decimal(0);
      let currentReceivable = new Decimal(0);
      let overdueReceivable = new Decimal(0);
      let receivableInvoiceCount = 0;
      let overdueCount = 0;

      for (const inv of allInvoices) {
        if (['FINALIZED', 'PARTIALLY_PAID', 'PAID'].includes(inv.status)) {
          const bal = new Decimal(inv.balanceAmount);
          if (bal.greaterThan(0)) {
            totalOutstanding = totalOutstanding.add(bal);
            receivableInvoiceCount++;

            const isOverdue = new Date(inv.dueDate) < asOf;
            if (isOverdue) {
              overdueReceivable = overdueReceivable.add(bal);
              overdueCount++;
            } else {
              currentReceivable = currentReceivable.add(bal);
            }
          }
        }
      }

      const totalStatusCount = Object.values(statusDistribution).reduce((sum, count) => sum + count, 0);

      const payable = includePayables ? await AccountsPayableService.summaryTx(tx,companyId,asOf) : null;
      return {
        currency: company.currency,
        timezone,
        asOf: asOf.toISOString(),
        reportingPeriod: {
          year: reportingYear,
          startDate: yearStartUtc.toISOString(),
          endDate: yearEndUtc.toISOString(),
        },
        invoicedSales: {
          netSales: yearNetSales.toFixed(2),
          tax: yearTax.toFixed(2),
          gross: yearGross.toFixed(2),
          invoiceCount: yearInvoiceCount,
        },
        accountsReceivable: {
          totalOutstanding: totalOutstanding.toFixed(2),
          current: currentReceivable.toFixed(2),
          overdue: overdueReceivable.toFixed(2),
          invoiceCount: receivableInvoiceCount,
        },
        monthlySales: monthlySalesAccumulators.map((m) => ({
          month: m.month,
          monthName: m.monthName,
          netSales: m.netSales.toFixed(2),
          tax: m.tax.toFixed(2),
          gross: m.gross.toFixed(2),
          invoiceCount: m.invoiceCount,
        })),
        invoiceStatusDistribution: {
          DRAFT: statusDistribution.DRAFT,
          FINALIZED: statusDistribution.FINALIZED,
          PARTIALLY_PAID: statusDistribution.PARTIALLY_PAID,
          PAID: statusDistribution.PAID,
          CANCELLED: statusDistribution.CANCELLED,
          total: totalStatusCount,
        },
        overdueCount,
        accountsPayable: payable ? {available:true,amount:payable.totalOutstanding,overdue:payable.overdueAmount} : {available:false,amount:null},
      };
    }, {isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead,timeout:30000});
  }
}

