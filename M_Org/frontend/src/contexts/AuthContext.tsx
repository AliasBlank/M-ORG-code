import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import axios from 'axios';
import type { AuthUser } from '@/Interfaces';
import { getAppBaseUrl } from '@/c3Action';

export interface AuthConfig {
  googleEnabled: boolean;
  googleClientId: string | null;
  llmProvider: string;
  llmConfigured: boolean;
  seedDemoData: boolean;
}

interface AuthContextValue {
  user: AuthUser | null;
  config: AuthConfig | null;
  loading: boolean;
  login: (identifier: string, password: string) => Promise<AuthUser>;
  register: (payload: {
    username: string;
    email: string;
    password: string;
    firstName?: string;
    lastName?: string;
  }) => Promise<AuthUser>;
  loginWithGoogle: (credential: string, username?: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  updateSettings: (payload: {
    username?: string;
    firstName?: string;
    lastName?: string;
    geminiApiKey?: string;
  }) => Promise<AuthUser>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const api = axios.create({ withCredentials: true });

function extractMsg(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as { message?: string; detail?: string } | undefined;
    if (data?.message) return data.message;
    if (data?.detail) return data.detail;
  }
  return err instanceof Error ? err.message : fallback;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [config, setConfig] = useState<AuthConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const base = getAppBaseUrl();

  const refreshUser = useCallback(async () => {
    try {
      const [cfgRes, meRes] = await Promise.allSettled([
        api.get<AuthConfig>(`${base}/api/auth/config`),
        api.get<{ user: AuthUser }>(`${base}/api/auth/me`),
      ]);
      if (cfgRes.status === 'fulfilled') setConfig(cfgRes.value.data);
      if (meRes.status === 'fulfilled') setUser(meRes.value.data.user);
      else setUser(null);
    } finally {
      setLoading(false);
    }
  }, [base]);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const login = useCallback(
    async (identifier: string, password: string) => {
      try {
        const res = await api.post<{ user: AuthUser }>(`${base}/api/auth/login`, { identifier, password });
        setUser(res.data.user);
        return res.data.user;
      } catch (err) {
        throw new Error(extractMsg(err, 'Could not sign in.'));
      }
    },
    [base],
  );

  const register = useCallback(
    async (payload: { username: string; email: string; password: string; firstName?: string; lastName?: string }) => {
      try {
        const res = await api.post<{ user: AuthUser }>(`${base}/api/auth/register`, payload);
        setUser(res.data.user);
        return res.data.user;
      } catch (err) {
        throw new Error(extractMsg(err, 'Could not create account.'));
      }
    },
    [base],
  );

  const loginWithGoogle = useCallback(
    async (credential: string, username?: string) => {
      try {
        const res = await api.post<{ user: AuthUser }>(`${base}/api/auth/google`, { credential, username });
        setUser(res.data.user);
        return res.data.user;
      } catch (err) {
        throw new Error(extractMsg(err, 'Google sign-in failed.'));
      }
    },
    [base],
  );

  const logout = useCallback(async () => {
    try {
      await api.post(`${base}/api/auth/logout`);
    } finally {
      setUser(null);
    }
  }, [base]);

  const updateSettings = useCallback(
    async (payload: { username?: string; firstName?: string; lastName?: string; geminiApiKey?: string }) => {
      try {
        const res = await api.patch<{ user: AuthUser }>(`${base}/api/auth/settings`, payload);
        setUser(res.data.user);
        return res.data.user;
      } catch (err) {
        throw new Error(extractMsg(err, 'Could not save settings.'));
      }
    },
    [base],
  );

  return (
    <AuthContext.Provider
      value={{ user, config, loading, login, register, loginWithGoogle, logout, refreshUser, updateSettings }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
