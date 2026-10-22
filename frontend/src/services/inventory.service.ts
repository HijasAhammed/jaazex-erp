import { apiClient } from './api';
import { ApiResponse } from '../types';
import {
  Warehouse,
  WarehouseLocation,
  InventoryStockItem,
  InventoryMetrics,
  StockMovement,
  StockTransfer,
} from '../types/inventory';

export class InventoryService {
  // --- Warehouses API ---
  static async listWarehouses(params?: { search?: string; isActive?: boolean }, signal?: AbortSignal) {
    const res = await apiClient.get<ApiResponse<Warehouse[]>>('/warehouses', { params, signal });
    return res.data.data;
  }

  static async getWarehouse(id: string) {
    const res = await apiClient.get<ApiResponse<Warehouse>>(`/warehouses/${id}`);
    return res.data.data;
  }

  static async createWarehouse(data: {
    name: string;
    description?: string;
    address?: string;
    city?: string;
    state?: string;
    postalCode?: string;
    country?: string;
    isPrimary?: boolean;
  }) {
    const res = await apiClient.post<ApiResponse<Warehouse>>('/warehouses', data);
    return res.data.data;
  }

  static async updateWarehouse(
    id: string,
    data: {
      name?: string;
      description?: string;
      address?: string;
      city?: string;
      state?: string;
      postalCode?: string;
      isPrimary?: boolean;
      isActive?: boolean;
    }
  ) {
    const res = await apiClient.patch<ApiResponse<Warehouse>>(`/warehouses/${id}`, data);
    return res.data.data;
  }

  static async deactivateWarehouse(id: string) {
    const res = await apiClient.delete<ApiResponse<Warehouse>>(`/warehouses/${id}`);
    return res.data.data;
  }

  // --- Warehouse Locations API ---
  static async listLocations(warehouseId: string) {
    const res = await apiClient.get<ApiResponse<WarehouseLocation[]>>(
      `/warehouses/${warehouseId}/locations`
    );
    return res.data.data;
  }

  static async createLocation(
    warehouseId: string,
    data: { code: string; name: string; description?: string }
  ) {
    const res = await apiClient.post<ApiResponse<WarehouseLocation>>(
      `/warehouses/${warehouseId}/locations`,
      data
    );
    return res.data.data;
  }

  // --- Real Inventory Summary API ---
  static async getInventorySummary(params?: {
    search?: string;
    warehouseId?: string;
    categoryId?: string;
    lowStockOnly?: boolean;
    outOfStockOnly?: boolean;
    page?: number;
    limit?: number;
  }) {
    const res = await apiClient.get<{
      success: boolean;
      data: InventoryStockItem[];
      metrics: InventoryMetrics;
      meta: { page: number; limit: number; totalCount: number; totalPages: number };
    }>('/inventory', { params });
    return res.data;
  }

  // --- Stock Operations API ---
  static async createOpeningStock(data: {
    productId: string;
    warehouseId: string;
    locationId?: string;
    quantity: number;
    unitCost: number;
  }) {
    const res = await apiClient.post<ApiResponse<any>>('/inventory/opening-stock', data);
    return res.data;
  }

  static async createStockReceipt(data: {
    productId: string;
    warehouseId: string;
    locationId?: string;
    quantity: number;
    unitCost: number;
    referenceType?: string;
    referenceId?: string;
    reason?: string;
  }) {
    const res = await apiClient.post<ApiResponse<any>>('/inventory/receipt', data);
    return res.data;
  }

  static async createStockIssue(data: {
    productId: string;
    warehouseId: string;
    locationId?: string;
    quantity: number;
    reason?: string;
  }) {
    const res = await apiClient.post<ApiResponse<any>>('/inventory/issue', data);
    return res.data;
  }

  static async createStockAdjustment(data: {
    productId: string;
    warehouseId: string;
    locationId?: string;
    adjustmentType: 'ADJUSTMENT_IN' | 'ADJUSTMENT_OUT';
    quantity: number;
    unitCost?: number;
    reason: string;
  }) {
    const res = await apiClient.post<ApiResponse<any>>('/inventory/adjustment', data);
    return res.data;
  }

  static async createStockTransfer(data: {
    productId: string;
    sourceWarehouseId: string;
    sourceLocationId?: string;
    destinationWarehouseId: string;
    destinationLocationId?: string;
    quantity: number;
    reason?: string;
  }) {
    const res = await apiClient.post<ApiResponse<any>>('/inventory/transfers', data);
    return res.data;
  }

  // --- Stock Ledger / Movements API ---
  static async getStockMovements(params?: {
    productId?: string;
    warehouseId?: string;
    movementType?: string;
    page?: number;
    limit?: number;
  }) {
    const res = await apiClient.get<{
      success: boolean;
      data: StockMovement[];
      meta: { page: number; limit: number; totalCount: number; totalPages: number };
    }>('/inventory/movements', { params });
    return res.data;
  }

  // --- Stock Transfers API ---
  static async getStockTransfers(params?: {
    productId?: string;
    sourceWarehouseId?: string;
    destinationWarehouseId?: string;
    page?: number;
    limit?: number;
  }) {
    const res = await apiClient.get<{
      success: boolean;
      data: StockTransfer[];
      meta: { page: number; limit: number; totalCount: number; totalPages: number };
    }>('/inventory/transfers', { params });
    return res.data;
  }
}

