import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient, tokenStorage, SESSION_EXPIRED_EVENT, hasExpiredSession, signInPath } from '../src/services/api';

function memoryStorage() {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key), clear: () => values.clear() };
}
const unauthorized = (config: InternalAxiosRequestConfig) => new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, undefined,
  { status: 401, statusText: 'Unauthorized', headers: {}, data: {}, config });

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage());
  vi.stubGlobal('sessionStorage', memoryStorage());
  vi.stubGlobal('window', new EventTarget());
  tokenStorage.setTokens('isolated-access-fixture', 'isolated-refresh-fixture');
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('Expired session recovery', () => {
  it('notifies authentication state and requests sign-in when refresh expires', async () => {
    const expired = vi.fn(); window.addEventListener(SESSION_EXPIRED_EVENT, expired);
    apiClient.defaults.adapter = async config => { throw unauthorized(config); };
    vi.spyOn(axios, 'post').mockRejectedValue({ response: { status: 401 } });
    await expect(apiClient.get('/auth/me')).rejects.toBeDefined();
    expect(tokenStorage.getAccessToken()).toBeNull(); expect(tokenStorage.getRefreshToken()).toBeNull();
    expect(expired).toHaveBeenCalledOnce(); expect(hasExpiredSession()).toBe(true);
    expect(signInPath()).toBe('/login?reason=session-expired');
  });
  it('settles all concurrent requests using a single failed refresh', async () => {
    apiClient.defaults.adapter = async config => { throw unauthorized(config); };
    const refresh = vi.spyOn(axios, 'post').mockImplementation(async () => {
      await new Promise(resolve => setTimeout(resolve, 20)); throw new Error('Isolated expired refresh');
    });
    const results = await Promise.allSettled(Array.from({ length: 8 }, () => apiClient.get('/tenant/profile')));
    expect(results.every(result => result.status === 'rejected')).toBe(true);
    expect(refresh).toHaveBeenCalledOnce(); expect(hasExpiredSession()).toBe(true);
  });
  it('refreshes once and retries all concurrent requests without signing out', async () => {
    apiClient.defaults.adapter = async config => {
      if (!config.headers.Authorization?.toString().includes('renewed-access-fixture')) throw unauthorized(config);
      return { status: 200, statusText: 'OK', data: {}, headers: {}, config };
    };
    const refresh = vi.spyOn(axios, 'post').mockImplementation(async () => {
      await new Promise(resolve => setTimeout(resolve, 20));
      return { data: { data: { tokens: { accessToken: 'renewed-access-fixture', refreshToken: 'renewed-refresh-fixture' } } } };
    });
    const results = await Promise.all(Array.from({ length: 8 }, () => apiClient.get('/tenant/profile')));
    expect(results.every(result => result.status === 200)).toBe(true);
    expect(refresh).toHaveBeenCalledOnce(); expect(hasExpiredSession()).toBe(false);
  });
  it('rejects malformed refresh responses without leaving requests waiting', async () => {
    apiClient.defaults.adapter = async config => { throw unauthorized(config); };
    vi.spyOn(axios, 'post').mockResolvedValue({ data: { data: { tokens: { accessToken: 'incomplete-test-fixture' } } } });
    const results = await Promise.allSettled([apiClient.get('/auth/me'), apiClient.get('/tenant/profile')]);
    expect(results.every(result => result.status === 'rejected')).toBe(true);
    expect(hasExpiredSession()).toBe(true);
  });
  it('handles a missing refresh token without calling the refresh endpoint', async () => {
    localStorage.removeItem('jaazex_refresh_token');
    apiClient.defaults.adapter = async config => { throw unauthorized(config); };
    const refresh = vi.spyOn(axios, 'post');
    await expect(apiClient.get('/auth/me')).rejects.toBeDefined();
    expect(refresh).not.toHaveBeenCalled(); expect(hasExpiredSession()).toBe(true);
  });
  it('does not refresh or expire a session for incorrect login credentials', async () => {
    apiClient.defaults.adapter = async config => { throw unauthorized(config); };
    const refresh = vi.spyOn(axios, 'post');
    await expect(apiClient.post('/auth/login', {})).rejects.toBeDefined();
    expect(refresh).not.toHaveBeenCalled(); expect(hasExpiredSession()).toBe(false);
  });
  it('bounds retries when a refreshed access token is also rejected', async () => {
    apiClient.defaults.adapter = async config => { throw unauthorized(config); };
    const refresh = vi.spyOn(axios, 'post').mockResolvedValue({ data: { data: { tokens: {
      accessToken: 'renewed-access-fixture', refreshToken: 'renewed-refresh-fixture',
    } } } });
    await expect(apiClient.get('/auth/me')).rejects.toBeDefined();
    expect(refresh).toHaveBeenCalledOnce(); expect(hasExpiredSession()).toBe(true);
  });
  it('never restores an old session after logout during refresh', async () => {
    apiClient.defaults.adapter = async config => { throw unauthorized(config); };
    vi.spyOn(axios, 'post').mockImplementation(async () => {
      tokenStorage.clearTokens();
      return { data: { data: { tokens: { accessToken: 'stale-access-fixture', refreshToken: 'stale-refresh-fixture' } } } };
    });
    await expect(apiClient.get('/auth/me')).rejects.toThrow('Session changed');
    expect(tokenStorage.getAccessToken()).toBeNull();
  });
  it('clears the expired notice on successful sign-in', () => {
    sessionStorage.setItem('jaazex_session_expired', 'true');
    tokenStorage.setTokens('new-login-access-fixture', 'new-login-refresh-fixture');
    expect(hasExpiredSession()).toBe(false); expect(signInPath()).toBe('/login');
  });
});
