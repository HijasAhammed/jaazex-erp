import { apiClient } from './api';
import {
  PurchaseOrder,
  CreatePurchaseOrderPayload,
  UpdatePurchaseOrderPayload,
} from '../types/purchases';
import { ApiResponse } from '../types';

export class PurchaseOrderService {
  static async listPurchaseOrders(params?: {
    search?: string;
    supplierId?: string;
    status?: string;
    page?: number;
    limit?: number;
  }) {
    const res = await apiClient.get<ApiResponse<PurchaseOrder[]>>('/purchase-orders', { params });
    return res.data;
  }

  static async getPurchaseOrder(id: string) {
    const res = await apiClient.get<ApiResponse<PurchaseOrder>>(`/purchase-orders/${id}`);
    return res.data;
  }

  static async createPurchaseOrder(payload: CreatePurchaseOrderPayload) {
    const res = await apiClient.post<ApiResponse<PurchaseOrder>>('/purchase-orders', payload);
    return res.data;
  }

  static async updatePurchaseOrder(id: string, payload: UpdatePurchaseOrderPayload) {
    const res = await apiClient.patch<ApiResponse<PurchaseOrder>>(`/purchase-orders/${id}`, payload);
    return res.data;
  }

  static async confirmPurchaseOrder(id: string) {
    const res = await apiClient.post<ApiResponse<PurchaseOrder>>(`/purchase-orders/${id}/confirm`);
    return res.data;
  }

  static async cancelPurchaseOrder(id: string) {
    const res = await apiClient.post<ApiResponse<PurchaseOrder>>(`/purchase-orders/${id}/cancel`);
    return res.data;
  }
}

