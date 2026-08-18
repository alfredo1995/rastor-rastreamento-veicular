import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { saveAuth, loadAuth, clearAuth } from '../services/storage';
import { login as apiLogin, setOnUnauthorized } from '../services/api';

export type User = {
  id: number;
  nome: string;
  email: string;
  perfil: string;
  tenant_id: number | null;
};

type AuthContextValue = {
  user: User | null;
  token: string | null;
  loading: boolean;
  login: (email: string, senha: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Carrega auth persistido ao subir
  useEffect(() => {
    (async () => {
      try {
        const { token: t, user: u } = await loadAuth();
        if (t && u) {
          setToken(t);
          setUser(u as User);
        }
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const logout = useCallback(async () => {
    await clearAuth();
    setUser(null);
    setToken(null);
  }, []);

  // Quando API responde 401 (token expirado), forca logout
  useEffect(() => {
    setOnUnauthorized(() => { void logout(); });
    return () => setOnUnauthorized(null);
  }, [logout]);

  const login = useCallback(async (email: string, senha: string) => {
    try {
      const res = await apiLogin(email, senha);
      if (!res.success || !res.data?.access_token) {
        return { ok: false, error: res.message ?? 'Credenciais invalidas.' };
      }
      const u = res.data.user;
      const t = res.data.access_token;
      await saveAuth(t, u);
      setUser(u);
      setToken(t);
      return { ok: true };
    } catch (err: any) {
      const msg = err?.response?.data?.message ?? err?.message ?? 'Erro de rede.';
      return { ok: false, error: msg };
    }
  }, []);

  const value = useMemo<AuthContextValue>(() => ({
    user, token, loading, login, logout,
  }), [user, token, loading, login, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth deve estar dentro de <AuthProvider>');
  return ctx;
}
