import { useState } from 'react';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
export default function Account() {
  const toast = useToast(); const [cur, setCur] = useState(''); const [nx, setNx] = useState(''); const [err, setErr] = useState('');
  const save = async (e) => {
    e.preventDefault(); setErr('');
    try { await api('/auth/password', { method: 'POST', body: { current: cur, next: nx } }); setCur(''); setNx(''); toast('Password changed'); } catch (x) { setErr(x.message); }
  };
  return (
    <form className="card" style={{ maxWidth: 420 }} onSubmit={save}>
      <h2>Change password</h2>
      <div className="field"><label>Current password</label><input className="inp" type="password" value={cur} onChange={(e) => setCur(e.target.value)} /></div>
      <div className="field"><label>New password (8+ characters)</label><input className="inp" type="password" value={nx} onChange={(e) => setNx(e.target.value)} /></div>
      {err && <div className="err">{err}</div>}
      <button className="btn primary">Save</button>
    </form>
  );
}
