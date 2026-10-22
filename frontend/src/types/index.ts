export interface HealthStatusResponse {
  service: string;
  version: string;
  status: 'healthy' | 'degraded';
  timestamp: string;
  uptimeSeconds: number;
  database: {
    status: 'connected' | 'disconnected';
    latencyMs?: number;
    message: string;
  };
  system: {
    nodeVersion: string;
    platform: string;
    memory: {
      heapUsedMB: number;
      heapTotalMB: number;
      rssMB: number;
    };
  };
}

export interface ApiResponse<T> {
  success: boolean;
  message?: string;
  data: T;
  meta?: Record<string, unknown>;
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export interface AuthUser {
  id: string;
  // Auth responses provide tenant identity in the sibling company object.
  companyId?: string;
  email: string;
  fullName: string;
  role: string;
  status: string;
  permissions: string[];
  createdAt?: string;
}

export interface AuthCompany {
  id: string;
  companyCode: string;
  name: string;
  country: 'INDIA' | 'UAE' | string;
  currency: string;
  status: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: string;
}

export interface LoginResponseData {
  user: AuthUser;
  company: AuthCompany;
  tokens: AuthTokens;
}

export interface RegisterResponseData {
  company: AuthCompany;
  user: AuthUser;
  tokens: AuthTokens;
}

export interface MeResponseData {
  user: AuthUser;
  company: AuthCompany;
}

export interface ActivationCodeVerifyResult {
  valid: boolean;
  message: string;
  reason?: string;
}
