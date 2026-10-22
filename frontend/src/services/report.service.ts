import { apiClient } from './api';
import { ApiResponse } from '../types';

export interface ReportMeta {
  page: number;
  limit: number;
  totalCount: number;
  totalPages: number;
}

export interface SalesReportSummary {
  totalInvoices: number;
  totalNetSales: string;
  totalTax: string;
  totalGross: string;
  totalPaid: string;
  totalOutstanding: string;
}

export interface SalesReportRow {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate: string;
  customerName: string;
  customerCode: string;
  status: string;
  subtotal: string;
  totalTax: string;
  totalAmount: string;
  paidAmount: string;
  balanceAmount: string;
  paymentCount: number;
}

export interface SalesReportResponse {
  currency: string;
  summary: SalesReportSummary;
  data: SalesReportRow[];
  meta: ReportMeta;
}

export interface PurchasingReportResponse {
  type: 'purchase_orders' | 'goods_receipts' | 'supplier_bills' | 'supplier_payments';
  currency: string;
  summary: {
    totalCount: number;
    totalAmount?: string;
    totalPaid?: string;
    totalOutstanding?: string;
  };
  data: any[];
  meta: ReportMeta;
}

export interface InventoryReportResponse {
  type: 'balances' | 'movements';
  currency: string;
  summary: {
    totalCount: number;
  };
  data: any[];
  meta: ReportMeta;
}

export interface TaxSummaryResponse {
  currency: string;
  regime: 'GST' | 'VAT';
  statutoryDisclaimer: string;
  summary: {
    invoiceCount: number;
    totalNetSales: string;
    totalTaxableAmount: string;
    cgstTotal: string;
    sgstTotal: string;
    igstTotal: string;
    vatTotal: string;
    totalTax: string;
    totalGross: string;
  };
  data: Array<{
    id: string;
    invoiceNumber: string;
    invoiceDate: string;
    taxTreatment: string;
    taxableAmount: string;
    cgstAmount: string;
    sgstAmount: string;
    igstAmount: string;
    vatAmount: string;
    totalTax: string;
    totalAmount: string;
  }>;
}

export class ReportService {
  static async getSalesReport(params: Record<string, unknown>, signal?: AbortSignal) {
    const res = await apiClient.get<ApiResponse<SalesReportResponse>>('/reports/sales', { params, signal });
    return res.data;
  }

  static async getPurchasingReport(params: Record<string, unknown>, signal?: AbortSignal) {
    const res = await apiClient.get<ApiResponse<PurchasingReportResponse>>('/reports/purchasing', { params, signal });
    return res.data;
  }

  static async getInventoryReport(params: Record<string, unknown>, signal?: AbortSignal) {
    const res = await apiClient.get<ApiResponse<InventoryReportResponse>>('/reports/inventory', { params, signal });
    return res.data;
  }

  static async getTaxSummaryReport(params: Record<string, unknown>, signal?: AbortSignal) {
    const res = await apiClient.get<ApiResponse<TaxSummaryResponse>>('/reports/tax-summary', { params, signal });
    return res.data;
  }

  static async downloadCsv(endpoint: string, params: Record<string, unknown>, filename: string) {
    const res = await apiClient.get(`/reports/${endpoint}`, {
      params: { ...params, format: 'csv' },
      responseType: 'blob',
    });
    const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8;' });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
  }
}

