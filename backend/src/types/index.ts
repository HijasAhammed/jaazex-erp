export interface ApiResponseMeta {
  page?: number;
  limit?: number;
  total?: number;
  totalPages?: number;
  [key: string]: unknown;
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  message?: string;
  data?: T;
  meta?: ApiResponseMeta;
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export interface AuthUser {
  id: string;
  companyId: string;
  email: string;
  fullName: string;
  role: string;
  permissions: string[];
}

export interface AuthCompany {
  id: string;
  companyCode: string;
  name: string;
  country: string;
  currency: string;
  status: string;
}

export interface AccessTokenPayload {
  sub: string; // User ID
  userId: string;
  companyId: string;
  role: string;
  jti?: string;
  tokenType: 'access';
  iat?: number;
  exp?: number;
}

export interface RefreshTokenPayload {
  sub: string; // User ID
  userId: string;
  companyId: string;
  familyId?: string;
  jti?: string;
  tokenType: 'refresh';
  iat?: number;
  exp?: number;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: string; // e.g., '15m'
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      company?: AuthCompany;
    }
  }
}
