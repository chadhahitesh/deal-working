import { hostedApi, saveFile, hostedPricelistXlsx } from './hosted/backend.js';
export const HOSTED = import.meta.env.VITE_HOSTED === '1';
const KEY = 'khg_token';
export const getToken = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
export const setToken = (t) => { try { t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY); } catch { /* ignore */ } };
export async function api(path, { method = 'GET', body, raw } = {}) {
  if (HOSTED) return hostedApi(path, { method, body });
  const headers = {};
  const t = getToken(); if (t) headers.Authorization = `Bearer ${t}`;
  let payload;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(`/api${path}`, { method, headers, body: payload });
  if (res.status === 401 && !path.startsWith('/auth/login')) { setToken(null); window.location.assign('/login'); throw new Error('Session expired'); }
  if (raw) { if (!res.ok) throw new Error((await res.json()).error || res.statusText); return res; }
  const data = res.headers.get('content-type')?.includes('json') ? await res.json() : null;
  if (!res.ok) throw new Error(data?.error || res.statusText);
  return data;
}
export async function download(path, filename) {
  if (HOSTED) {
    if (path.startsWith('/pricelist')) return saveFile(filename, await hostedPricelistXlsx(await hostedApi('/pricelist')), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    const r = await hostedApi(path); if (r?.__file) return saveFile(r.__file[0], r.__file[1], 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    return;
  }
  const res = await api(path, { raw: true });
  const blob = await res.blob();
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
export { saveFile };
