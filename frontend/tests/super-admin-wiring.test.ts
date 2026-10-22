import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient, tokenStorage } from '../src/services/api';
import { AuthService } from '../src/services/auth.service';
import { SuperAdminService } from '../src/services/super-admin.service';

const memoryStorage = () => {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value), removeItem: (key: string) => values.delete(key) };
};
const originalAdapter = apiClient.defaults.adapter;
beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage());
  vi.stubGlobal('sessionStorage', memoryStorage());
});
afterEach(() => { apiClient.defaults.adapter = originalAdapter; vi.unstubAllGlobals(); });

describe('Super Admin frontend service wiring (HTTP mocked; no accounts or codes)', () => {
  it('uses shared login and stores its session for protected activation requests', async () => {
    apiClient.defaults.adapter = async config => {
      expect(config.url).toBe('/auth/login');
      expect(config.method).toBe('post');
      return { status: 200, statusText: 'OK', headers: {}, config,
        data: { data: { user: { role: 'SUPER_ADMIN' }, tokens: {
          accessToken: 'mock-access-example', refreshToken: 'mock-refresh-example',
        } } } };
    };
    const data = await AuthService.login({ email: 'owner@example.test', password: '<mock-only-input>' });
    expect(data.user.role).toBe('SUPER_ADMIN');
    expect(tokenStorage.getAccessToken()).toBe('mock-access-example');
    expect(tokenStorage.getRefreshToken()).toBe('mock-refresh-example');
  });
  it('sends issuance options and bearer session to the correct protected endpoint', async () => {
    tokenStorage.setTokens('mock-access-example', 'mock-refresh-example');
    apiClient.defaults.adapter = async config => {
      expect(config.url).toBe('/super-admin/activation-codes');
      expect(config.method).toBe('post');
      expect(config.headers.Authorization).toBe('Bearer mock-access-example');
      expect(JSON.parse(config.data)).toEqual({ maxUses: 1, expiresInDays: 30 });
      return { status: 201, statusText: 'Created', headers: {}, config,
        data: { data: { code: '<mock-response-only>', status: 'ACTIVE' } } };
    };
    const response = await SuperAdminService.createActivationCode({ maxUses: 1, expiresInDays: 30 });
    expect(response.code).toBe('<mock-response-only>');
  });
});
