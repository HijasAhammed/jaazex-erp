import { apiClient } from './api';
import { ApiResponse } from '../types';
import { TenantRole, TenantUser, CreateTenantUserInput, UpdateTenantUserInput } from '../types/tenant-users';

function checkedUser(data: TenantUser, companyId: string) {
  if (!data || data.companyId !== companyId || typeof data.id !== 'string' || !data.role ||
      typeof data.fullName !== 'string' || typeof data.email !== 'string' || typeof data.status !== 'string' ||
      typeof data.role.id !== 'string' || typeof data.role.name !== 'string' ||
      !Array.isArray(data.permissions) || data.permissions.some(p => typeof p !== 'string')) throw new Error('Invalid company user response.');
  return data;
}
export const TenantUserService = {
  async list(companyId: string, page: number, search: string, signal?: AbortSignal) {
    const { data } = await apiClient.get<ApiResponse<TenantUser[]>>('/users', { params: { page, limit: 20, search }, signal });
    if (data.success !== true || !Array.isArray(data.data) || typeof data.meta?.totalPages !== 'number') throw new Error('Invalid user list response.');
    return { users: data.data.map(row => checkedUser(row, companyId)), totalPages: data.meta.totalPages as number };
  },
  async roles(signal?: AbortSignal) {
    const { data } = await apiClient.get<ApiResponse<TenantRole[]>>('/users/roles', { signal });
    if (data.success !== true || !Array.isArray(data.data) || data.data.some(role =>
      !['COMPANY_ADMIN', 'MANAGER', 'EMPLOYEE'].includes(role.name) || typeof role.id !== 'string' ||
      typeof role.assignable !== 'boolean' || !Array.isArray(role.permissions))) throw new Error('Invalid role list response.');
    return data.data;
  },
  async create(companyId: string, input: CreateTenantUserInput) {
    const { data } = await apiClient.post<ApiResponse<TenantUser>>('/users', input);
    if (data.success !== true) throw new Error('User creation was not confirmed.');
    return checkedUser(data.data, companyId);
  },
  async update(companyId: string, id: string, input: UpdateTenantUserInput) {
    const { data } = await apiClient.patch<ApiResponse<TenantUser>>(`/users/${encodeURIComponent(id)}`, input);
    if (data.success !== true || data.data?.id !== id) throw new Error('User update was not confirmed.');
    return checkedUser(data.data, companyId);
  },
};
