import { apiClient } from './api';
import { ApiResponse } from '../types';
import { Customer, Supplier, ProductCategory, UnitOfMeasure, Product } from '../types/master-data';

export class MasterDataService {
  // --- Customers API ---
  static async listCustomers(params?: { q?: string; status?: string; page?: number; limit?: number }) {
    const res = await apiClient.get<ApiResponse<Customer[]>>('/customers', { params });
    return res.data;
  }

  static async getCustomer(id: string) {
    const res = await apiClient.get<ApiResponse<Customer>>(`/customers/${id}`);
    return res.data.data;
  }

  static async createCustomer(data: Partial<Customer>) {
    const res = await apiClient.post<ApiResponse<Customer>>('/customers', data);
    return res.data.data;
  }

  static async updateCustomer(id: string, data: Partial<Customer>) {
    const res = await apiClient.patch<ApiResponse<Customer>>(`/customers/${id}`, data);
    return res.data.data;
  }

  static async deactivateCustomer(id: string) {
    const res = await apiClient.delete<ApiResponse<Customer>>(`/customers/${id}`);
    return res.data.data;
  }

  // --- Suppliers API ---
  static async listSuppliers(params?: { q?: string; status?: string; page?: number; limit?: number }) {
    const res = await apiClient.get<ApiResponse<Supplier[]>>('/suppliers', { params });
    return res.data;
  }

  static async getSupplier(id: string) {
    const res = await apiClient.get<ApiResponse<Supplier>>(`/suppliers/${id}`);
    return res.data.data;
  }

  static async createSupplier(data: Partial<Supplier>) {
    const res = await apiClient.post<ApiResponse<Supplier>>('/suppliers', data);
    return res.data.data;
  }

  static async updateSupplier(id: string, data: Partial<Supplier>) {
    const res = await apiClient.patch<ApiResponse<Supplier>>(`/suppliers/${id}`, data);
    return res.data.data;
  }

  static async deactivateSupplier(id: string) {
    const res = await apiClient.delete<ApiResponse<Supplier>>(`/suppliers/${id}`);
    return res.data.data;
  }

  // --- Categories API ---
  static async listCategories(params?: { q?: string; status?: string }) {
    const res = await apiClient.get<ApiResponse<ProductCategory[]>>('/product-categories', { params });
    return res.data.data;
  }

  static async createCategory(data: Partial<ProductCategory>) {
    const res = await apiClient.post<ApiResponse<ProductCategory>>('/product-categories', data);
    return res.data.data;
  }

  static async updateCategory(id: string, data: Partial<ProductCategory>) {
    const res = await apiClient.patch<ApiResponse<ProductCategory>>(`/product-categories/${id}`, data);
    return res.data.data;
  }

  static async deactivateCategory(id: string) {
    const res = await apiClient.delete<ApiResponse<ProductCategory>>(`/product-categories/${id}`);
    return res.data.data;
  }

  // --- Units API ---
  static async listUnits(params?: { q?: string; status?: string }) {
    const res = await apiClient.get<ApiResponse<UnitOfMeasure[]>>('/units', { params });
    return res.data.data;
  }

  static async createUnit(data: Partial<UnitOfMeasure>) {
    const res = await apiClient.post<ApiResponse<UnitOfMeasure>>('/units', data);
    return res.data.data;
  }

  static async updateUnit(id: string, data: Partial<UnitOfMeasure>) {
    const res = await apiClient.patch<ApiResponse<UnitOfMeasure>>(`/units/${id}`, data);
    return res.data.data;
  }

  static async deactivateUnit(id: string) {
    const res = await apiClient.delete<ApiResponse<UnitOfMeasure>>(`/units/${id}`);
    return res.data.data;
  }

  // --- Products API ---
  static async listProducts(params?: { q?: string; categoryId?: string; status?: string; page?: number; limit?: number }) {
    const res = await apiClient.get<ApiResponse<Product[]>>('/products', { params });
    return res.data;
  }

  static async getProduct(id: string) {
    const res = await apiClient.get<ApiResponse<Product>>(`/products/${id}`);
    return res.data.data;
  }

  static async createProduct(data: Partial<Product>) {
    const res = await apiClient.post<ApiResponse<Product>>('/products', data);
    return res.data.data;
  }

  static async updateProduct(id: string, data: Partial<Product>) {
    const res = await apiClient.patch<ApiResponse<Product>>(`/products/${id}`, data);
    return res.data.data;
  }

  static async deactivateProduct(id: string) {
    const res = await apiClient.delete<ApiResponse<Product>>(`/products/${id}`);
    return res.data.data;
  }
}

