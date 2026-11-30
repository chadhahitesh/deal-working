import { createContext, useCallback, useContext, useState } from 'react';
const Ctx = createContext(() => {});
export function ToastProvider({ children }) {
  const [msg, setMsg] = useState('');
  const show = useCallback((m) => { setMsg(m); clearTimeout(window.__toastT); window.__toastT = setTimeout(() => setMsg(''), 2800); }, []);
  return <Ctx.Provider value={show}>{children}{msg && <div className="toast" role="status">{msg}</div>}</Ctx.Provider>;
}
export const useToast = () => useContext(Ctx);
