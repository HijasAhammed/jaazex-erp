import { apiClient } from './api';
import { ApiResponse } from '../types';
import { CompanyTaxConfig, GstReview, TaxCalculationResult, UpdateTaxConfigInput } from '../types/tax';

export class TaxService {
  static async getGstReview(signal?: AbortSignal) {
    const res = await apiClient.get<ApiResponse<GstReview>>('/tax/gst-review', { signal });
    return res.data;
  }

  static async getTaxConfig(signal?: AbortSignal) {
    const res = await apiClient.get<ApiResponse<CompanyTaxConfig>>('/tax/config', { signal });
    return res.data;
  }

  static async updateTaxConfig(data: UpdateTaxConfigInput) {
    const res = await apiClient.patch<ApiResponse<CompanyTaxConfig>>('/tax/config', data);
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
