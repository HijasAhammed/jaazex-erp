import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { AuthUser, AuthCompany } from '../types';
import { AuthService, RegisterPayload } from '../services/auth.service';
import { tokenStorage, SESSION_EXPIRED_EVENT } from '../services/api';

interface AuthContextType {
  user: AuthUser | null;
  company: AuthCompany | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (credentials: { email: string; password: string }) => Promise<AuthUser>;
  register: (payload: RegisterPayload) => Promise<{ companyCode: string }>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [company, setCompany] = useState<AuthCompany | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const refreshProfile = useCallback(async () => {
    const token = tokenStorage.getAccessToken();
    if (!token) {
      setUser(null);
      setCompany(null);
      setIsLoading(false);
      return;
    }

    try {
      const data = await AuthService.getMe();
      if (!tokenStorage.getAccessToken()) return;
      setUser(data.user);
      setCompany(data.company);
    } catch {
      setUser(null);
      setCompany(null);
      tokenStorage.clearTokens();
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshProfile();
  }, [refreshProfile]);

  useEffect(() => {
    const expired = () => { setUser(null); setCompany(null); setIsLoading(false); };
    window.addEventListener(SESSION_EXPIRED_EVENT, expired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, expired);
  }, []);

  const login = async (credentials: { email: string; password: string }) => {
    const data = await AuthService.login(credentials);
    setUser(data.user);
    setCompany(data.company);
    return data.user;
  };

  const register = async (payload: RegisterPayload) => {
    const data = await AuthService.register(payload);
    setUser(data.user);
    setCompany(data.company);
    return { companyCode: data.company.companyCode };
  };

  const logout = async () => {
    await AuthService.logout();
    setUser(null);
    setCompany(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        company,
        isAuthenticated: !!user,
        isLoading,
        login,
        register,
        logout,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

