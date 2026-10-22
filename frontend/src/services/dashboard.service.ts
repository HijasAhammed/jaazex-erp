import { apiClient } from './api';
import { InventoryMetrics } from '../types/inventory';
import { FinancialSummaryData } from '../types/financial-summary';

export interface DashboardInvoice {
  id: string;
  invoiceNumber: string;
  customerName: string;
  totalAmount: number;
  status: string;
  dueDate: string;
}

function nonNegativeNumber(value: unknown, integer = false): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || (integer && !Number.isSafeInteger(value))) {
    throw new Error('Dashboard response is incomplete.');
  }
  return value;
}

function decimalString(value: unknown): string {
  if (typeof value !== 'string' || !/^\d+\.\d{2}$/.test(value)) {
    throw new Error('Dashboard financial response contains invalid decimal string.');
  }
  return value;
}

function dateString(value: unknown): string {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) {
    throw new Error('Dashboard financial response contains an invalid date.');
  }
  return value;
}

export class DashboardService {
  static async activeCustomers(signal: AbortSignal): Promise<number> {
    const response = await apiClient.get('/customers', { params: { status: 'ACTIVE', page: 1, limit: 1 }, signal });
    return nonNegativeNumber(response.data?.meta?.total, true);
  }

  static async activeProducts(signal: AbortSignal): Promise<number> {
    const response = await apiClient.get('/products', { params: { status: 'ACTIVE', page: 1, limit: 1 }, signal });
    return nonNegativeNumber(response.data?.meta?.total, true);
  }

  static async inventory(signal: AbortSignal): Promise<InventoryMetrics> {
    const response = await apiClient.get('/inventory', { params: { page: 1, limit: 1 }, signal });
    const metrics = response.data?.metrics;
    return {
      totalItems: nonNegativeNumber(metrics?.totalItems, true),
      healthyCount: nonNegativeNumber(metrics?.healthyCount, true),
      lowStockCount: nonNegativeNumber(metrics?.lowStockCount, true),
      outOfStockCount: nonNegativeNumber(metrics?.outOfStockCount, true),
      warehouseCount: nonNegativeNumber(metrics?.warehouseCount, true),
      totalInventoryValue: nonNegativeNumber(metrics?.totalInventoryValue),
    };
  }

  static async recentInvoices(signal: AbortSignal): Promise<DashboardInvoice[]> {
    // The existing endpoint orders by createdAt descending before pagination.
    const response = await apiClient.get('/invoices', { params: { page: 1, limit: 5 }, signal });
    const invoices: unknown = response.data?.data;
    if (!Array.isArray(invoices)) throw new Error('Dashboard response is incomplete.');
    return invoices.slice(0, 5).map(invoice => {
      if (typeof invoice.id !== 'string' || typeof invoice.invoiceNumber !== 'string'
        || typeof invoice.customer?.name !== 'string' || typeof invoice.status !== 'string'
        || typeof invoice.dueDate !== 'string'
        || (typeof invoice.totalAmount !== 'number' && typeof invoice.totalAmount !== 'string')
        || (typeof invoice.totalAmount === 'string' && invoice.totalAmount.trim() === '')
        || (invoice.computedStatus !== undefined && typeof invoice.computedStatus !== 'string')) {
        throw new Error('Dashboard response is incomplete.');
      }
      return {
        id: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        customerName: invoice.customer.name,
        totalAmount: nonNegativeNumber(Number(invoice.totalAmount)),
        status: invoice.computedStatus || invoice.status,
        dueDate: invoice.dueDate,
      };
    });
  }

  static async financialSummary(signal: AbortSignal, expectedCurrency?: string): Promise<FinancialSummaryData> {
    const response = await apiClient.get('/dashboard/financial-summary', { signal });
    const data: unknown = response.data?.data;
    if (response.data?.success !== true || !data || typeof data !== 'object') throw new Error('Dashboard financial response is incomplete.');
    const d = data as Record<string, any>;

    if (!['INR', 'AED'].includes(d.currency) || (expectedCurrency && d.currency !== expectedCurrency)
      || typeof d.timezone !== 'string' || !d.timezone) {
      throw new Error('Dashboard financial response metadata is incomplete.');
    }

    if (!d.reportingPeriod || !Number.isSafeInteger(d.reportingPeriod.year)
      || d.reportingPeriod.year < 1 || d.reportingPeriod.year > 9999) {
      throw new Error('Dashboard financial response reporting period is incomplete.');
    }

    if (!d.invoicedSales || !d.accountsReceivable || !Array.isArray(d.monthlySales) || d.monthlySales.length !== 12) {
      throw new Error('Dashboard financial response sales data is incomplete.');
    }

    if (!d.accountsPayable || (d.accountsPayable.available !== true && d.accountsPayable.available !== false) || (d.accountsPayable.available === false && d.accountsPayable.amount !== null)
      || Date.parse(dateString(d.reportingPeriod.startDate)) >= Date.parse(dateString(d.reportingPeriod.endDate))) {
      throw new Error('Dashboard financial response is inconsistent.');
    }

    return {
      currency: d.currency,
      timezone: d.timezone,
      asOf: dateString(d.asOf),
      reportingPeriod: {
        year: d.reportingPeriod.year,
        startDate: dateString(d.reportingPeriod.startDate),
        endDate: dateString(d.reportingPeriod.endDate),
      },
      invoicedSales: {
        netSales: decimalString(d.invoicedSales.netSales),
        tax: decimalString(d.invoicedSales.tax),
        gross: decimalString(d.invoicedSales.gross),
        invoiceCount: nonNegativeNumber(d.invoicedSales.invoiceCount, true),
      },
      accountsReceivable: {
        totalOutstanding: decimalString(d.accountsReceivable.totalOutstanding),
        current: decimalString(d.accountsReceivable.current),
        overdue: decimalString(d.accountsReceivable.overdue),
        invoiceCount: nonNegativeNumber(d.accountsReceivable.invoiceCount, true),
      },
      monthlySales: d.monthlySales.map((m: any, index: number) => {
        if (!m || m.month !== index + 1 || typeof m.monthName !== 'string' || !m.monthName) {
          throw new Error('Dashboard financial response must contain twelve ordered months.');
        }
        return ({
        month: nonNegativeNumber(m.month, true),
        monthName: String(m.monthName),
        netSales: decimalString(m.netSales),
        tax: decimalString(m.tax),
        gross: decimalString(m.gross),
        invoiceCount: nonNegativeNumber(m.invoiceCount, true),
        });
      }),
      invoiceStatusDistribution: {
        DRAFT: nonNegativeNumber(d.invoiceStatusDistribution?.DRAFT, true),
        FINALIZED: nonNegativeNumber(d.invoiceStatusDistribution?.FINALIZED, true),
        PARTIALLY_PAID: nonNegativeNumber(d.invoiceStatusDistribution?.PARTIALLY_PAID, true),
        PAID: nonNegativeNumber(d.invoiceStatusDistribution?.PAID, true),
        CANCELLED: nonNegativeNumber(d.invoiceStatusDistribution?.CANCELLED, true),
        total: nonNegativeNumber(d.invoiceStatusDistribution?.total, true),
      },
      overdueCount: nonNegativeNumber(d.overdueCount, true),
      accountsPayable: d.accountsPayable.available ? {available:true,amount:decimalString(d.accountsPayable.amount),overdue:decimalString(d.accountsPayable.overdue)} : {available:false,amount:null},
    };
  }
}
