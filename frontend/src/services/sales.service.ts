import { apiClient } from './api';
import {
  CreateSalesOrderPayload,
  CreateSalesInvoicePayload,
  CreateCustomerPaymentPayload,
  CreateQuotationPayload,
  ConvertQuotationPayload,
} from '../types/sales';

export class SalesService {
  // Quotations
  static async listQuotations(params?: {
    search?: string;
    customerId?: string;
    status?: string;
    page?: number;
    limit?: number;
  }) {
    const res = await apiClient.get('/quotations', { params });
    return res.data;
  }

  static async getQuotation(id: string) {
    const res = await apiClient.get(`/quotations/${id}`);
    return res.data;
  }

  static async createQuotation(payload: CreateQuotationPayload) {
    const res = await apiClient.post('/quotations', payload);
    return res.data;
  }

  static async updateQuotation(id: string, payload: Partial<CreateQuotationPayload> & { status?: string }) {
    const res = await apiClient.patch(`/quotations/${id}`, payload);
    return res.data;
  }

  static async convertQuotation(id: string, payload?: ConvertQuotationPayload) {
    const res = await apiClient.post(`/quotations/${id}/convert`, payload || {});
    return res.data;
  }

  // Sales Orders
  static async listSalesOrders(params?: {
    search?: string;
    customerId?: string;
    status?: string;
    page?: number;
    limit?: number;
  }) {
    const res = await apiClient.get('/sales-orders', { params });
    return res.data;
  }

  static async getSalesOrder(id: string) {
    const res = await apiClient.get(`/sales-orders/${id}`);
    return res.data;
  }

  static async createSalesOrder(payload: CreateSalesOrderPayload) {
    const res = await apiClient.post('/sales-orders', payload);
    return res.data;
  }

  static async confirmSalesOrder(id: string) {
    const res = await apiClient.post(`/sales-orders/${id}/confirm`);
    return res.data;
  }

  static async cancelSalesOrder(id: string) {
    const res = await apiClient.post(`/sales-orders/${id}/cancel`);
    return res.data;
  }

  // Sales Invoices
  static async listSalesInvoices(params?: {
    search?: string;
    customerId?: string;
    status?: string;
    overdue?: boolean;
    page?: number;
    limit?: number;
  }) {
    const res = await apiClient.get('/invoices', { params });
    return res.data;
  }

  static async getSalesInvoice(id: string, signal?: AbortSignal) {
    const res = await apiClient.get(`/invoices/${encodeURIComponent(id)}`, { signal });
    return res.data;
  }

  static async assignInvoiceWarehouse(id: string, warehouseId: string, signal?: AbortSignal) {
    const res = await apiClient.patch(`/invoices/${encodeURIComponent(id)}`, { warehouseId }, { signal });
    return res.data;
  }

  static async createSalesInvoice(payload: CreateSalesInvoicePayload) {
    const res = await apiClient.post('/invoices', payload);
    return res.data;
  }

  static async finalizeSalesInvoice(id: string) {
    const res = await apiClient.post(`/invoices/${id}/finalize`);
    return res.data;
  }

  static async cancelSalesInvoice(id: string) {
    const res = await apiClient.post(`/invoices/${id}/cancel`);
    return res.data;
  }

  static async getInvoicePdf(id: string) {
    const res = await apiClient.get(`/invoices/${id}/pdf`);
    return res.data;
  }

  static async downloadInvoicePdf(id: string, invoiceNumber: string) {
    const res = await apiClient.get(`/invoices/${id}/pdf`, {
      params: { format: 'pdf' },
      responseType: 'blob',
    });
    const blob = new Blob([res.data], { type: 'application/pdf' });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `${invoiceNumber || 'invoice'}.pdf`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
  }

  // Customer Payments & Transactions
  static async listPayments(params?: {
    customerId?: string;
    salesInvoiceId?: string;
    page?: number;
    limit?: number;
  }) {
    const res = await apiClient.get('/payments', { params });
    return res.data;
  }

  static async recordPayment(payload: CreateCustomerPaymentPayload) {
    const res = await apiClient.post('/payments', payload);
    return res.data;
  }

  static async getCustomerTransactions(customerId: string) {
    const res = await apiClient.get(`/payments/customers/${customerId}/transactions`);
    return res.data;
  }
}
