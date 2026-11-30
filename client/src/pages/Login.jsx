import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
export default function Login() {
  const { login } = useAuth(); const nav = useNavigate();
  const [u, setU] = useState(''); const [p, setP] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await login(u.trim(), p); nav('/deal'); } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <div className="login">
      <form className="card" onSubmit={submit}>
        <div><div className="lbl" style={{ color: 'var(--accent)' }}>Kundan Hyundai · Kundan Cars Pvt Ltd</div><h1 style={{ marginTop: 6 }}>Deal Desk</h1></div>
        <p className="hint" style={{ margin: 0 }}>Price list, deal calculator and approvals.</p>
        <div className="field"><label htmlFor="u">Username</label><input id="u" className="inp" value={u} onChange={(e) => setU(e.target.value)} autoFocus autoComplete="username" /></div>
        <div className="field"><label htmlFor="p">Password</label><input id="p" className="inp" type="password" value={p} onChange={(e) => setP(e.target.value)} autoComplete="current-password" /></div>
        {err && <div className="err" role="alert">{err}</div>}
        <button className="btn primary" disabled={busy}>Sign in</button>
      </form>
    </div>
  );
}
