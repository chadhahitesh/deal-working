import { createContext, useContext, useEffect, useState } from 'react';
import { api, getToken, setToken, HOSTED } from './api.js';
import { whoAmI } from './hosted/backend.js';
const Ctx = createContext(null);
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (HOSTED) { whoAmI().then(setUser).finally(() => setReady(true)); return; }
    if (!getToken()) { setReady(true); return; }
    api('/auth/me').then((d) => setUser(d.user)).catch(() => setToken(null)).finally(() => setReady(true));
  }, []);
  const login = async (username, password) => {
    const d = await api('/auth/login', { method: 'POST', body: { username, password } });
    setToken(d.token); setUser(d.user); return d.user;
  };
  const logout = () => { setToken(null); setUser(null); window.location.href = '/login'; };
  return <Ctx.Provider value={{ user, ready, login, logout, isManager: user && user.role !== 'sc', isAdmin: user?.role === 'admin' }}>{children}</Ctx.Provider>;
}
export const useAuth = () => useContext(Ctx);
