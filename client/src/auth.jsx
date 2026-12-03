import { createContext, useContext, useEffect, useState } from 'react';
import { api, tokenStore } from './api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(tokenStore.get()));

  useEffect(() => {
    if (!tokenStore.get()) return;
    api('/auth/me').then((d) => setUser(d.user)).catch(() => tokenStore.clear()).finally(() => setLoading(false));
  }, []);

  async function login(email, password) {
    const d = await api('/auth/login', { method: 'POST', body: { email, password } });
    tokenStore.set(d.token);
    setUser(d.user);
  }
  function logout() { tokenStore.clear(); setUser(null); }
  const can = (...roles) => Boolean(user?.roles?.some((r) => roles.includes(r)));

  return <AuthContext.Provider value={{ user, setUser, loading, login, logout, can }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

export const MANAGERS = ['superadmin', 'hod', 'coordinator'];
export const VERIFIERS = ['superadmin', 'hod', 'coordinator', 'criterion_owner', 'obe_coordinator'];
