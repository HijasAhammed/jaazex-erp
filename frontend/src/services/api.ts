import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_URL || '/api/v1';

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
  withCredentials: true,
});

// Helper functions for token persistence
export const tokenStorage = {
  getAccessToken: () => localStorage.getItem('jaazex_access_token'),
  getRefreshToken: () => localStorage.getItem('jaazex_refresh_token'),
  setTokens: (accessToken: string, refreshToken: string) => {
    sessionStorage.removeItem('jaazex_session_expired');
    localStorage.setItem('jaazex_access_token', accessToken);
    localStorage.setItem('jaazex_refresh_token', refreshToken);
  },
  clearTokens: () => {
    localStorage.removeItem('jaazex_access_token');
    localStorage.removeItem('jaazex_refresh_token');
  },
};

// Request interceptor: Attach JWT Bearer token
apiClient.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    const token = tokenStorage.getAccessToken();
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

export const SESSION_EXPIRED_EVENT = 'jaazex:session-expired';
export const hasExpiredSession = () => sessionStorage.getItem('jaazex_session_expired') === 'true';
export const signInPath = () => hasExpiredSession() ? '/login?reason=session-expired' : '/login';
const expireSession = () => {
  tokenStorage.clearTokens();
  sessionStorage.setItem('jaazex_session_expired', 'true');
  window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
};

// One shared refresh promise settles every waiting request, including malformed responses.
let refreshPromise: Promise<string> | null = null;
apiClient.interceptors.response.use(response => response, async (error: AxiosError) => {
  const original = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;
  const isPublicAuth = /\/auth\/(login|register|refresh|verify-activation-code|logout)(?:$|[?])/.test(original?.url || '');
  if (!original || error.response?.status !== 401 || isPublicAuth) throw error;
  if (original._retry) { expireSession(); throw error; }
  original._retry = true;
  const refreshToken = tokenStorage.getRefreshToken();
  if (!refreshToken) { expireSession(); throw error; }
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const response = await axios.post(`${API_BASE_URL}/auth/refresh`, { refreshToken }, { timeout: 15000 });
        const tokens = response.data?.data?.tokens;
        if (typeof tokens?.accessToken !== 'string' || !tokens.accessToken
          || typeof tokens.refreshToken !== 'string' || !tokens.refreshToken) {
          throw new Error('Invalid session refresh response.');
        }
        // Logout or a later sign-in must not be undone by an older refresh response.
        if (tokenStorage.getRefreshToken() !== refreshToken) throw new Error('Session changed during refresh.');
        tokenStorage.setTokens(tokens.accessToken, tokens.refreshToken);
        return tokens.accessToken as string;
      } catch (failure) {
        if (tokenStorage.getRefreshToken() === refreshToken) expireSession();
        throw failure;
      } finally { refreshPromise = null; }
    })();
  }
  const token = await refreshPromise;
  original.headers.Authorization = `Bearer ${token}`;
  return apiClient(original);
});
