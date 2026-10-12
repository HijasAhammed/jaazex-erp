export interface PlatformMetrics {
  totalCompanies: number;
  activeCompanies: number;
  inactiveCompanies: number;
  indiaCompanies: number;
  uaeCompanies: number;
  totalUsers: number;
  activeUsers: number;
}

export interface PlanDistribution {
  code: string;
  name: string;
  companiesCount: number;
}

export interface PlatformStats {
  metrics: PlatformMetrics;
  planDistribution: PlanDistribution[];
  recentRegistrations: Array<{
    id: string;
    companyCode: string;
    name: string;
    country: string;
    status: string;
    createdAt: string;
    subscription?: {
      plan?: { code: string; name: string };
    };
  }>;
  recentAuditLogs: SuperAdminAuditLog[];
}

export interface CompanyListItem {
  id: string;
  companyCode: string;
  name: string;
  country: string;
  currency: string;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt: string;
  updatedAt: string;
  plan: { id: string; code: string; name: string } | null;
  userCount: number;
  overrideCount: number;
}

export interface ModuleEntitlement {
  moduleId: string;
  moduleCode: string;
  moduleName: string;
  category: string;
  planEnabled: boolean;
  effectiveEnabled: boolean;
  hasOverride: boolean;
  overrideEnabled?: boolean;
  overrideReason?: string;
}

export interface CompanyDetail {
  company: {
    id: string;
    companyCode: string;
    name: string;
    country: string;
    currency: string;
    status: 'ACTIVE' | 'INACTIVE';
    createdAt: string;
    updatedAt: string;
  };
  subscription: {
    id: string;
    status: string;
    plan: {
      id: string;
      code: string;
      name: string;
      description?: string;
    };
  } | null;
  users: Array<{
    id: string;
    email: string;
    fullName: string;
    role: string;
    status: string;
    createdAt: string;
  }>;
  entitlements: ModuleEntitlement[];
  recentAuditLogs: SuperAdminAuditLog[];
}

export interface SubscriptionPlan {
  id: string;
  code: string;
  name: string;
  description?: string;
  isActive: boolean;
  createdAt: string;
  companiesCount: number;
  modules: Array<{
    id: string;
    code: string;
    name: string;
    category: string;
    enabled: boolean;
  }>;
}

export interface MasterModule {
  id: string;
  code: string;
  name: string;
  description: string;
  category: string;
  isActive: boolean;
}

export interface SuperAdminAuditLog {
  id: string;
  event: string;
  details: any;
  ipAddress?: string;
  createdAt: string;
  company?: {
    id: string;
    companyCode: string;
    name: string;
  } | null;
  user?: {
    id: string;
    email: string;
    fullName: string;
  } | null;
}

export interface ActivationCodeItem {
  id: string;
  codeHash: string;
  code?: string;
  status: 'ACTIVE' | 'CONSUMED' | 'EXPIRED' | 'REVOKED';
  maxUses: number;
  usedCount: number;
  expiresAt: string | null;
  consumedAt: string | null;
  consumedByCompanyId: string | null;
  consumedByCompany?: {
    id: string;
    name: string;
    companyCode: string;
  } | null;
  createdAt: string;
  updatedAt: string;
}

