import { apiClient } from './api';
import {
  CreateSalesOrderPayload,
  CreateSalesInvoicePayload,
  CreateCustomerPaymentPayload,
} from '../types/sales';

export class SalesService {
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

  static async getSalesInvoice(id: string) {
    const res = await apiClient.get(`/invoices/${id}`);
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
