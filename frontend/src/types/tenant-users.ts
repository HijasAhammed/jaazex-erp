export interface TenantRole { id: string; name: 'COMPANY_ADMIN' | 'MANAGER' | 'EMPLOYEE'; permissions: string[]; assignable: boolean }
export interface TenantUser {
  id: string; companyId: string; fullName: string; email: string; status: string;
  role: { id: string; name: string }; permissions: string[]; createdAt: string; lastLoginAt: string | null;
}
export interface CreateTenantUserInput { fullName: string; email: string; password: string; roleId: string }
export interface UpdateTenantUserInput { fullName?: string; roleId?: string; status?: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED' }
