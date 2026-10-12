import { apiClient } from './api';
import { ApiResponse } from '../types';
import {
  PlatformStats,
  CompanyListItem,
  CompanyDetail,
  ModuleEntitlement,
  SubscriptionPlan,
  MasterModule,
  SuperAdminAuditLog,
  ActivationCodeItem,
} from '../types/super-admin';

export class SuperAdminService {
  /**
   * Retrieves platform-level KPIs and overview
   */
  static async getPlatformStats(): Promise<PlatformStats> {
    const res = await apiClient.get<ApiResponse<PlatformStats>>('/super-admin/stats');
    return res.data.data;
  }

  /**
   * Lists customer companies with filters
   */
  static async listCompanies(params?: {
    q?: string;
    status?: string;
    country?: string;
  }): Promise<CompanyListItem[]> {
    const res = await apiClient.get<ApiResponse<CompanyListItem[]>>('/super-admin/companies', {
      params,
    });
    return res.data.data;
  }

  /**
   * Retrieves single company details, users, and module entitlement matrix
   */
  static async getCompanyDetail(id: string): Promise<CompanyDetail> {
    const res = await apiClient.get<ApiResponse<CompanyDetail>>(`/super-admin/companies/${id}`);
    return res.data.data;
  }

  /**
   * Activates or deactivates a customer company
   */
  static async updateCompanyStatus(
    id: string,
    status: 'ACTIVE' | 'INACTIVE'
  ): Promise<{ companyId: string; status: string }> {
    const res = await apiClient.patch<ApiResponse<{ companyId: string; status: string }>>(
      `/super-admin/companies/${id}/status`,
      { status }
    );
    return res.data.data;
  }

  /**
   * Assigns a subscription plan to a company
   */
  static async assignCompanyPlan(id: string, planId: string): Promise<any> {
    const res = await apiClient.post<ApiResponse<any>>(
      `/super-admin/companies/${id}/plan`,
      { planId }
    );
    return res.data.data;
  }

  /**
   * Retrieves all module entitlements for a company
   */
  static async getCompanyModules(id: string): Promise<ModuleEntitlement[]> {
    const res = await apiClient.get<ApiResponse<ModuleEntitlement[]>>(
      `/super-admin/companies/${id}/modules`
    );
    return res.data.data;
  }

  /**
   * Overrides or resets a company-specific module
   */
  static async updateCompanyModuleOverride(
    id: string,
    moduleId: string,
    body: { enabled?: boolean; reason?: string; resetToPlan?: boolean }
  ): Promise<any> {
    const res = await apiClient.patch<ApiResponse<any>>(
      `/super-admin/companies/${id}/modules/${moduleId}`,
      body
    );
    return res.data.data;
  }

  /**
   * Lists all platform subscription plans with assigned modules
   */
  static async listPlans(): Promise<SubscriptionPlan[]> {
    const res = await apiClient.get<ApiResponse<SubscriptionPlan[]>>('/super-admin/plans');
    return res.data.data;
  }

  /**
   * Creates a new subscription plan
   */
  static async createPlan(data: {
    code: string;
    name: string;
    description?: string;
    moduleCodes?: string[];
  }): Promise<SubscriptionPlan> {
    const res = await apiClient.post<ApiResponse<SubscriptionPlan>>('/super-admin/plans', data);
    return res.data.data;
  }

  /**
   * Updates an existing subscription plan
   */
  static async updatePlan(
    id: string,
    data: {
      name?: string;
      description?: string;
      isActive?: boolean;
      moduleCodes?: string[];
    }
  ): Promise<SubscriptionPlan> {
    const res = await apiClient.patch<ApiResponse<SubscriptionPlan>>(
      `/super-admin/plans/${id}`,
      data
    );
    return res.data.data;
  }

  /**
   * Lists all 16 platform ERP master modules
   */
  static async listModules(): Promise<MasterModule[]> {
    const res = await apiClient.get<ApiResponse<MasterModule[]>>('/super-admin/modules');
    return res.data.data;
  }

  /**
   * Retrieves platform-wide audit log stream
   */
  static async listAuditLogs(params?: {
    event?: string;
    limit?: number;
  }): Promise<SuperAdminAuditLog[]> {
    const res = await apiClient.get<ApiResponse<SuperAdminAuditLog[]>>('/super-admin/audit-logs', {
      params,
    });
    return res.data.data;
  }

  /**
   * Lists customer activation codes
   */
  static async listActivationCodes(params?: {
    status?: string;
  }): Promise<ActivationCodeItem[]> {
    const res = await apiClient.get<ApiResponse<ActivationCodeItem[]>>(
      '/super-admin/activation-codes',
      { params }
    );
    return res.data.data;
  }

  /**
   * Generates a new customer activation code
   */
  static async createActivationCode(data: {
    maxUses?: number;
    expiresInDays?: number;
  }): Promise<{ code: string; codeHash: string; status: string; expiresAt?: string }> {
    const res = await apiClient.post<
      ApiResponse<{ code: string; codeHash: string; status: string; expiresAt?: string }>
    >('/super-admin/activation-codes', data);
    return res.data.data;
  }

  /**
   * Revokes an existing activation code
   */
  static async revokeActivationCode(id: string): Promise<ActivationCodeItem> {
    const res = await apiClient.patch<ApiResponse<ActivationCodeItem>>(
      `/super-admin/activation-codes/${id}/revoke`
    );
    return res.data.data;
  }
}

