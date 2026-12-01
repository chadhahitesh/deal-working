import { useEffect, useState } from 'react';
import { api, download, HOSTED } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { useToast } from '../../components/Toast.jsx';
import { dateTime, inr } from '../../fmt.js';
import Rates from './Rates.jsx';

const TABS = [['uploads', 'Monthly updates'], ['schemes', 'Hyundai offers'], ['rates', 'Rates & insurance'], ['variants', 'Variants'], ['users', 'Users'], ['audit', 'Change log']];
export default function Admin() {
  const { isAdmin } = useAuth();
  const [tab, setTab] = useState('uploads');
  return (
    <>
      <div className="page-h"><div><h1>Admin</h1><p>{isAdmin ? 'Update prices, offers and rates – every change is logged.' : 'View only – ask an admin to change rates.'}</p></div></div>
      <div className="tabs">{TABS.filter(([k]) => isAdmin || !['users', 'audit'].includes(k)).map(([k, t]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{t}</button>)}</div>
      {tab === 'uploads' && <Uploads />}
      {tab === 'schemes' && <Schemes />}
      {tab === 'rates' && <Rates />}
      {tab === 'variants' && <Variants />}
      {tab === 'users' && <Users />}
      {tab === 'audit' && <Audit />}
    </>
  );
}

function UploadCard({ title, hint, path, render }) {
  const { isAdmin } = useAuth(); const toast = useToast();
  const [file, setFile] = useState(null); const [preview, setPreview] = useState(null); const [busy, setBusy] = useState(false);
  const send = async (dry) => {
    setBusy(true);
    try {
      const fd = new FormData(); fd.append('file', file);
      const r = await api(`${path}${dry ? '?dryRun=1' : ''}`, { method: 'POST', body: fd });
      if (dry) setPreview(r); else { setPreview(null); setFile(null); toast('Updated'); }
    } catch (e) { toast(e.message); } finally { setBusy(false); }
  };
  return (
    <section className="card">
      <div className="card-h"><h2>{title}</h2></div><p className="hint" style={{ margin: 0 }}>{hint}</p>
      <div className="row"><input type="file" accept=".xlsx" disabled={!isAdmin} onChange={(e) => { setFile(e.target.files[0]); setPreview(null); }} />
        <button className="btn" disabled={!file || busy} onClick={() => send(true)}>Check file</button>
        <button className="btn primary" disabled={!file || !preview || busy} onClick={() => send(false)}>Apply</button></div>
      {preview && render(preview)}
    </section>
  );
}

function Uploads() {
  return (
    <>
      <UploadCard title="Hyundai price list (Field Price Structure)" path="/admin/hyundai-pricelist"
        hint="Upload Hyundai's FPS .xlsx. Variants are matched by Spec Code; ex-showroom, dealer purchase cost and DM are updated. Insurance, RTO, TCS and margins recalculate automatically."
        render={(p) => <div>
          <div className="chips"><span className="chip">Rows in file <b>{p.inFile}</b></span><span className="chip ok">Prices changing <b>{p.updated}</b></span>
            <span className="chip warn">New codes in file <b>{p.newInFile.length}</b></span><span className="chip bad">Our variants not in file <b>{p.notInFile.length}</b></span></div>
          {p.changes.length > 0 && <div className="tbl-wrap" style={{ maxHeight: 260, marginTop: 10 }}><table className="tbl"><thead><tr><th>Vehicle</th><th className="r">Old ex-showroom</th><th className="r">New ex-showroom</th></tr></thead>
            <tbody>{p.changes.map((c) => <tr key={c.id}><td>{c.vehicle}</td><td className="r">{inr(c.oldEx)}</td><td className="r">{inr(c.newEx)}</td></tr>)}</tbody></table></div>}
          {p.newInFile.length > 0 && <p className="hint">New in Hyundai's list (add them under Variants): {p.newInFile.slice(0, 12).map((x) => x.name || x.code).join(', ')}{p.newInFile.length > 12 ? '…' : ''}</p>}
        </div>} />
      <UploadCard title="Hyundai consumer offers (scheme circular)" path="/admin/schemes/upload"
        hint="Fixed template: download it from the 'Hyundai offers' tab, type the new month's amounts (and the model / fuel / variant rule of any new row) and upload it back. Variants are re-mapped to the offer rows automatically – no code change."
        render={(p) => <div>
          <div className="chips"><span className="chip">Offer rows <b>{p.rows.length}</b></span>
            <span className="chip ok">Variants changing offer row <b>{p.mapping?.changed ?? 0}</b></span>
            <span className={`chip ${p.mapping?.unmatched?.length ? 'bad' : 'ok'}`}>Variants with no offer row <b>{p.mapping?.unmatched?.length ?? 0}</b></span>
            {p.settings && <span className="chip">Settings sheet read <b>{Object.keys(p.settings).length}</b> fields</span>}</div>
          {p.mapping?.unmatched?.length > 0 && <p className="hint">No offer row matches: {p.mapping.unmatched.slice(0, 12).map((x) => x.vehicle).join(', ')}{p.mapping.unmatched.length > 12 ? '…' : ''} – they will get no Hyundai offer (key NONE). Add or widen a row's rule.</p>}
          {p.mapping?.rules === 0 && <p className="hint">This file has no "Price-list models" rules, so variants keep their current offer row (set on the Variants tab).</p>}
          {p.mapping?.changes?.length > 0 && <div className="tbl-wrap" style={{ maxHeight: 220, marginTop: 10 }}><table className="tbl"><thead><tr><th>Vehicle</th><th>Old row</th><th>New row</th></tr></thead>
            <tbody>{p.mapping.changes.map((c) => <tr key={c.id}><td>{c.vehicle}</td><td>{c.from || '–'}</td><td>{c.to || '–'}</td></tr>)}</tbody></table></div>}
        </div>} />
      <UploadCard title="Accessories price list" path="/admin/accessories/upload"
        hint="Columns: Model, Category, Part No, Part Name, Applicable variants, NDP, MRP, KHG price. Replaces accessories for the models in the file. Margin = price / 1.18 – NDP."
        render={(p) => <p className="hint">{p.rows} accessories for {p.models.join(', ')}</p>} />
    </>
  );
}

const TEXT = ['key', 'model', 'trim', 'models', 'fuels', 'has_any', 'has_not'];
const SCOLS = [['key', 'Key'], ['model', 'Model (circular)'], ['trim', 'Trim group (circular)'], ['models', 'Price-list models'], ['fuels', 'Fuel'], ['has_any', 'Variant contains'], ['has_not', 'Variant excludes'],
  ['gst', 'GST'], ['cash', 'Cash'], ['diw', 'Festival'], ['exch', 'Exchange'], ['scrap', 'Scrappage'], ['upg', 'Upgrade'], ['govt', 'Govt'], ['corp', 'Corporate'], ['rur', 'Rural']];
function Schemes() {
  const { isAdmin } = useAuth(); const toast = useToast();
  const [rows, setRows] = useState([]); const [cfg, setCfg] = useState(null);
  const load = () => { api('/admin/schemes').then(setRows); api('/admin/settings/scheme_cfg').then((x) => setCfg(x.value)); };
  useEffect(load, []);
  const upd = (i, k, v) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: TEXT.includes(k) ? v : v === '' || v === '-' || v.endsWith('.') ? v : Number(v) || 0 } : r)));
  const save = async () => {
    try {
      const r = await api('/admin/schemes', { method: 'PUT', body: { rows } }); await api('/admin/settings/scheme_cfg', { method: 'PUT', body: { value: cfg } });
      toast(`Offers saved · ${r.remapped} variant(s) re-mapped${r.unmatched?.length ? ` · ${r.unmatched.length} without an offer row` : ''}`); load();
    } catch (e) { toast(e.message); }
  };
  if (!cfg) return null;
  return (
    <section className="card">
      <div className="card-h"><h2>Hyundai consumer offers</h2>
        <div className="row"><button className="btn" onClick={() => download('/admin/schemes?format=xlsx', 'KHG_Hyundai_Offers_Template.xlsx')}>Download template (Excel)</button>
          {isAdmin && <button className="btn" onClick={() => setRows([...rows, { key: 'NEW-KEY', model: '', trim: '', models: '', fuels: '', has_any: '', has_not: '', gst: 0.18, cash: 0, diw: 0, exch: 0, scrap: 0, upg: 0, govt: 0, corp: 0, rur: 0 }])}>Add row</button>}
          {isAdmin && <button className="btn primary" onClick={save}>Save</button>}</div></div>
      <div className="grid">
        <div className="field"><label>Include festival bonus in price list?</label><select className="inp" value={cfg.includeDiwali} disabled={!isAdmin} onChange={(e) => setCfg({ ...cfg, includeDiwali: e.target.value })}><option>Yes</option><option>No</option></select></div>
        <div className="field"><label>HMIL share – cash &amp; festival</label><input className="inp num" value={cfg.share} disabled={!isAdmin} onChange={(e) => setCfg({ ...cfg, share: Number(e.target.value) || 0 })} /></div>
        <div className="field"><label>HMIL share – exchange, scrappage, upgrade, govt, corporate</label><input className="inp num" value={cfg.share2} disabled={!isAdmin} onChange={(e) => setCfg({ ...cfg, share2: Number(e.target.value) || 0 })} /></div>
        <div className="field"><label>HMIL share – rural</label><input className="inp num" value={cfg.rshare} disabled={!isAdmin} onChange={(e) => setCfg({ ...cfg, rshare: Number(e.target.value) || 0 })} /></div>
        <div className="field"><label>Circular / period text</label><input className="inp" value={cfg.period || ''} disabled={!isAdmin} onChange={(e) => setCfg({ ...cfg, period: e.target.value })} /></div>
        <div className="field"><label>Festival bonus condition (warning shown when used)</label><input className="inp" value={cfg.festivalNote || ''} disabled={!isAdmin} onChange={(e) => setCfg({ ...cfg, festivalNote: e.target.value })} /></div>
        <div className="field"><label>Other conditions of the circular</label><input className="inp" value={cfg.notes || ''} disabled={!isAdmin} onChange={(e) => setCfg({ ...cfg, notes: e.target.value })} /></div>
      </div>
      <p className="hint" style={{ margin: 0 }}>Amounts are the customer benefit incl. GST. Each row maps itself to price-list variants by <b>Price-list models</b> (comma separated), <b>Fuel</b> (P, D, C, E – blank = any), <b>Variant contains</b> / <b>excludes</b> (words of the variant name). Rows are tried top to bottom and the first match wins, so keep the specific trims above the "rest of the trims" row. Saving re-maps every variant.</p>
      <div className="tbl-wrap"><table className="tbl"><thead><tr>{SCOLS.map(([, h]) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{SCOLS.map(([k]) => <td key={k}><input className="inp" disabled={!isAdmin} value={r[k] ?? ''} onChange={(e) => upd(i, k, e.target.value)} style={{ width: ['model', 'trim'].includes(k) ? 180 : k === 'key' ? 130 : 80 }} /></td>)}</tr>)}</tbody></table></div>
    </section>
  );
}

const VCOLS = [['model', 160], ['variant', 200], ['fuel', 40], ['trans', 50], ['cc', 60], ['code', 150], ['ex', 100], ['dpc', 100], ['dm', 90], ['sot', 80], ['rmk', 70], ['kit', 70], ['usage', 70], ['seats', 45], ['ew_group', 110], ['ew_ft', 100], ['scheme_key', 120], ['active', 50]];
function Variants() {
  const { isAdmin } = useAuth(); const toast = useToast();
  const [rows, setRows] = useState([]); const [q, setQ] = useState(''); const [dirty, setDirty] = useState({});
  const load = () => api('/admin/variants').then((r) => { setRows(r); setDirty({}); });
  useEffect(() => { load(); }, []);
  const upd = (id, k, v) => { setRows(rows.map((r) => (r.id === id ? { ...r, [k]: v } : r))); setDirty({ ...dirty, [id]: { ...(dirty[id] || {}), [k]: v } }); };
  const save = async () => {
    try {
      for (const [id, ch] of Object.entries(dirty)) {
        const body = Object.fromEntries(Object.entries(ch).map(([k, v]) => [k, ['ex', 'dpc', 'dm', 'sot', 'rmk', 'kit', 'cc', 'seats'].includes(k) ? Number(v) || 0 : v]));
        await api(`/admin/variants/${id}`, { method: 'PUT', body });
      }
      toast(`Saved ${Object.keys(dirty).length} variants`); load();
    } catch (e) { toast(e.message); }
  };
  const [nv, setNv] = useState({ model: '', variant: '', fuel: 'P' });
  const add = async () => {
    if (!nv.model || !nv.variant) return toast('Enter model and variant');
    try { await api('/admin/variants', { method: 'POST', body: nv }); toast('Variant added – fill in its prices below'); setNv({ model: '', variant: '', fuel: 'P' }); load(); } catch (e) { toast(e.message); }
  };
  const shown = rows.filter((r) => !q || `${r.model} ${r.variant} ${r.code}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <section className="card">
      <div className="card-h"><h2>Variants</h2><div className="row"><input className="inp" style={{ width: 240 }} placeholder="Filter" value={q} onChange={(e) => setQ(e.target.value)} />
        {isAdmin && <><input className="inp" style={{ width: 150 }} placeholder="New: model" value={nv.model} onChange={(e) => setNv({ ...nv, model: e.target.value })} />
          <input className="inp" style={{ width: 170 }} placeholder="variant" value={nv.variant} onChange={(e) => setNv({ ...nv, variant: e.target.value })} />
          <select className="inp" style={{ width: 70 }} value={nv.fuel} onChange={(e) => setNv({ ...nv, fuel: e.target.value })}>{['P', 'D', 'C', 'E'].map((f) => <option key={f}>{f}</option>)}</select>
          <button className="btn" onClick={add}>Add variant</button></>}{isAdmin && <button className="btn primary" disabled={!Object.keys(dirty).length} onClick={save}>Save {Object.keys(dirty).length || ''} changes</button>}</div></div>
      <div className="tbl-wrap"><table className="tbl"><thead><tr>{VCOLS.map(([k]) => <th key={k}>{k}</th>)}</tr></thead>
        <tbody>{shown.map((r) => <tr key={r.id}>{VCOLS.map(([k, w]) => <td key={k}>{k === 'active'
          ? <input type="checkbox" checked={r.active} disabled={!isAdmin} onChange={(e) => upd(r.id, k, e.target.checked)} />
          : <input className="inp" style={{ width: w }} disabled={!isAdmin} value={r[k] ?? ''} onChange={(e) => upd(r.id, k, e.target.value)} />}</td>)}</tr>)}</tbody></table></div>
    </section>
  );
}

function Users() {
  const toast = useToast();
  const [rows, setRows] = useState([]); const [n, setN] = useState({ name: '', username: '', password: '', role: 'sc', branch: '' });
  const load = () => api('/admin/users').then(setRows);
  useEffect(() => { load(); }, []);
  const create = async () => { try { await api('/admin/users', { method: 'POST', body: n }); setN({ name: '', username: '', password: '', role: 'sc', branch: '' }); toast('User created'); load(); } catch (e) { toast(e.message); } };
  const upd = async (id, body) => { try { await api(`/admin/users/${id}`, { method: 'PUT', body }); toast('Saved'); load(); } catch (e) { toast(e.message); } };
  const branches = ['Chinchwad', 'Chakan-Chimbli', 'Bavdhan', 'Pimple Saudagar'];
  return (
    <>
      {HOSTED ? <section className="card"><p className="hint" style={{ margin: 0 }}>People appear here after they open the shared link once. Share the app from claude.ai (Contributor access), then set each person's role and branch below. You are the admin as owner.</p></section> : <section className="card">
        <div className="card-h"><h2>Add user</h2></div>
        <div className="grid">
          <div className="field"><label>Name</label><input className="inp" value={n.name} onChange={(e) => setN({ ...n, name: e.target.value })} /></div>
          <div className="field"><label>Username</label><input className="inp" value={n.username} onChange={(e) => setN({ ...n, username: e.target.value })} /></div>
          <div className="field"><label>Password (8+)</label><input className="inp" type="password" value={n.password} onChange={(e) => setN({ ...n, password: e.target.value })} /></div>
          <div className="field"><label>Role</label><select className="inp" value={n.role} onChange={(e) => setN({ ...n, role: e.target.value })}><option value="sc">Sales consultant</option><option value="manager">Manager</option><option value="admin">Admin</option></select></div>
          <div className="field"><label>Branch</label><select className="inp" value={n.branch} onChange={(e) => setN({ ...n, branch: e.target.value })}><option value="">–</option>{branches.map((b) => <option key={b}>{b}</option>)}</select></div>
        </div>
        <div><button className="btn primary" onClick={create}>Create user</button></div>
      </section>}
      <section className="card"><div className="tbl-wrap"><table className="tbl"><thead><tr><th>Name</th><th>Username</th><th>Role</th><th>Branch</th><th>Active</th><th></th></tr></thead>
        <tbody>{rows.map((u) => <tr key={u.id}><td>{u.name}</td><td>{u.username}</td>
          <td><select className="inp small" value={u.role} onChange={(e) => upd(u.id, { role: e.target.value })}><option value="sc">Sales consultant</option><option value="manager">Manager</option><option value="admin">Admin</option></select></td>
          <td><select className="inp small" value={u.branch || ''} onChange={(e) => upd(u.id, { branch: e.target.value })}><option value="">–</option>{branches.map((b) => <option key={b}>{b}</option>)}</select></td>
          <td><input type="checkbox" checked={u.active} disabled={HOSTED} onChange={(e) => upd(u.id, { active: e.target.checked })} /></td>
          <td>{!HOSTED && <button className="btn sm" onClick={() => { const p = prompt(`New password for ${u.username} (8+ characters)`); if (p) upd(u.id, { password: p }); }}>Reset password</button>}</td></tr>)}</tbody></table></div></section>
    </>
  );
}

function Audit() {
  const [rows, setRows] = useState([]);
  useEffect(() => { api('/admin/audit').then(setRows); }, []);
  return <section className="card"><div className="tbl-wrap"><table className="tbl"><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Item</th><th>Detail</th></tr></thead>
    <tbody>{rows.map((a) => <tr key={a.id}><td>{dateTime(a.at)}</td><td>{a.name || '–'}</td><td>{a.action}</td><td>{a.entity} {a.entity_id || ''}</td>
      <td style={{ whiteSpace: 'normal', maxWidth: 420, fontSize: 12 }}>{a.detail ? JSON.stringify(a.detail).slice(0, 200) : ''}</td></tr>)}</tbody></table></div></section>;
}
