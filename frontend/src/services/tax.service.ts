import { apiClient } from './api';
import { ApiResponse } from '../types';
import { CompanyTaxConfig, TaxCalculationResult } from '../types/tax';

export class TaxService {
  static async getTaxConfig() {
    const res = await apiClient.get('/tax/config');
    return res.data;
  }

  static async updateTaxConfig(data: Partial<CompanyTaxConfig>) {
    const res = await apiClient.patch('/tax/config', data);
    return res.data;
  }

  static async listTaxCategories() {
    const res = await apiClient.get('/tax/categories');
    return res.data;
  }

  static async createTaxCategory(data: {
    code: string;
    name: string;
    taxRegime: string;
    rate: number;
    description?: string;
  }) {
    const res = await apiClient.post('/tax/categories', data);
    return res.data;
  }

  static async calculateTax(payload: {
    customerId: string;
    pricingMode?: 'TAX_EXCLUSIVE' | 'TAX_INCLUSIVE';
    lines: Array<{
      productId: string;
      quantity: number;
      unitPrice: number;
      discountAmount?: number;
    }>;
  }) {
    const res = await apiClient.post<ApiResponse<TaxCalculationResult>>('/tax/calculate', payload);
    return res.data;
  }
}
