import { apiClient, tokenStorage } from './api';
import {
  ApiResponse,
  LoginResponseData,
  RegisterResponseData,
  MeResponseData,
  ActivationCodeVerifyResult,
} from '../types';

export interface RegisterPayload {
  companyName: string;
  country: 'INDIA' | 'UAE';
  state?: string;
  gstRegistered?: boolean;
  gstin?: string;
  fullName: string;
  email: string;
  password: string;
  activationCode: string;
}

export class AuthService {
  /**
   * Logs in user with email & password
   */
  static async login(credentials: { email: string; password: string }): Promise<LoginResponseData> {
    const response = await apiClient.post<ApiResponse<LoginResponseData>>(
      '/auth/login',
      credentials
    );
    const data = response.data.data;
    if (data?.tokens) {
      tokenStorage.setTokens(data.tokens.accessToken, data.tokens.refreshToken);
    }
    return data;
  }

  /**
   * Registers a new company tenant and company administrator
   */
  static async register(payload: RegisterPayload): Promise<RegisterResponseData> {
    const response = await apiClient.post<ApiResponse<RegisterResponseData>>(
      '/auth/register',
      payload
    );
    const data = response.data.data;
    if (data?.tokens) {
      tokenStorage.setTokens(data.tokens.accessToken, data.tokens.refreshToken);
    }
    return data;
  }

  /**
   * Logs out the user and revokes refresh token
   */
  static async logout(): Promise<void> {
    const refreshToken = tokenStorage.getRefreshToken();
    try {
      await apiClient.post('/auth/logout', { refreshToken });
    } catch {
      // Ignore network errors on logout
    } finally {
      tokenStorage.clearTokens();
    }
  }

  /**
   * Fetches currently authenticated user and company profile
   */
  static async getMe(): Promise<MeResponseData> {
    const response = await apiClient.get<ApiResponse<MeResponseData>>('/auth/me');
    return response.data.data;
  }

  /**
   * Verifies an activation code before registration
   */
  static async verifyActivationCode(code: string): Promise<ActivationCodeVerifyResult> {
    const response = await apiClient.post<ApiResponse<ActivationCodeVerifyResult>>(
      '/auth/verify-activation-code',
      { code }
    );
    return response.data.data;
  }
}

