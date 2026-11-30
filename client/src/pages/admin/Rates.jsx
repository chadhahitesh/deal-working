import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { useToast } from '../../components/Toast.jsx';
import { dateTime } from '../../fmt.js';

const clone = (x) => JSON.parse(JSON.stringify(x));
const toNum = (v) => (v === '' || v === null || v === undefined ? '' : Number(v));

export default function Rates() {
  const { isAdmin } = useAuth(); const toast = useToast();
  const [r, setR] = useState(null); const [at, setAt] = useState(null); const [dirty, setDirty] = useState(false);
  const load = () => api('/admin/settings/rates').then((x) => { setR(x.value); setAt(x.updated_at); setDirty(false); });
  useEffect(() => { load(); }, []);
  if (!r) return null;
  const edit = (fn) => { const n = clone(r); fn(n); setR(n); setDirty(true); };
  const save = async () => { try { await api('/admin/settings/rates', { method: 'PUT', body: { value: r } }); toast('Rates saved – price list recalculated'); load(); } catch (e) { toast(e.message); } };
  const dis = !isAdmin;
  const ctx = { r, edit, dis };
  return (
    <>
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}><span className="hint">Last saved {at ? dateTime(at) : '–'}</span>
        {isAdmin && <button className="btn primary" disabled={!dirty} onClick={save}>Save rates</button>}</div>

      <section className="card"><div className="card-h"><h2>Insurance – how prices are shown and how we issue policies</h2></div>
        <div className="grid">
          <S ctx={ctx} label="Insurer used in price list" path={['insurer']} options={['Highest of all insurers', ...r.insurers]} />
          <S ctx={ctx} label="OD tariff zone" path={['zone']} options={['A', 'B']} />
          <S ctx={ctx} label="Battery Protect on EVs" path={['includeBP']} options={['Yes', 'No']} />
          <S ctx={ctx} label="Include owner-driver CPA" path={['includeCPA']} options={['No', 'Yes']} />
          <N ctx={ctx} label="IDV depreciation" path={['dep']} /><N ctx={ctx} label="GST on insurance" path={['gstIns']} /><N ctx={ctx} label="Add-on fixed Rs" path={['addFixed']} /><N ctx={ctx} label="Taxi add-on %" path={['taxiAdd']} />
        </div>
        <div className="lbl">Policy practice & payout by category</div>
        <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Category</th><th>OD discount on policy</th><th>Payout % (on OD + add-on)</th></tr></thead>
          <tbody>{Object.entries(r.categories).map(([k, v]) => <tr key={k}><td>{k}</td>
            <td>{v.disc === 'max' ? 'Insurer maximum' : <input className="inp" type="number" step="0.01" disabled={dis} value={v.disc} onChange={(e) => edit((n) => { n.categories[k].disc = toNum(e.target.value); })} />}</td>
            <td><input className="inp" type="number" step="0.001" disabled={dis} value={v.comm} onChange={(e) => edit((n) => { n.categories[k].comm = toNum(e.target.value); })} /></td></tr>)}</tbody></table></div>
      </section>

      <section className="card"><div className="card-h"><h2>RTO, TCS &amp; registration</h2><span className="hint">Road tax = Hyundai stated ex-showroom × rate × (1 + cess) + fixed</span></div>
        <div className="grid"><N ctx={ctx} label="Fixed charges incl. Fastag (Rs)" path={['fix']} /><N ctx={ctx} label="Fastag part (Rs)" path={['fastag']} /><N ctx={ctx} label="Cess on road tax" path={['cess']} />
          <N ctx={ctx} label="Slab 1 up to (Rs)" path={['s1']} /><N ctx={ctx} label="Slab 2 up to (Rs)" path={['s2']} /><N ctx={ctx} label="TCS above (Rs)" path={['tcsTh']} /><N ctx={ctx} label="TCS rate" path={['tcsR']} />
          <N ctx={ctx} label="Taxi registration (Rs)" path={['taxiReg']} /><N ctx={ctx} label="BH safety" path={['bhSafe']} /><N ctx={ctx} label="BH multiplier" path={['bhMult']} /></div>
        <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Fuel</th>{['Indiv ≤ S1', 'Indiv S1–S2', 'Indiv > S2', 'Corp ≤ S1', 'Corp S1–S2', 'Corp > S2', 'BH ≤ S1', 'BH S1–S2', 'BH > S2'].map((h) => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>{Object.entries(r.rto).map(([code, t]) => <tr key={code}><td>{t.name}</td>{['ind', 'corp', 'bh'].flatMap((k) => [0, 1, 2].map((i) =>
            <td key={k + i}><input className="inp" type="number" step="0.01" disabled={dis} value={t[k][i]} onChange={(e) => edit((n) => { n.rto[code][k][i] = toNum(e.target.value); })} /></td>))}</tr>)}</tbody></table></div>
      </section>

      <section className="card"><div className="card-h"><h2>Margins, EW &amp; deal approval</h2></div>
        <div className="grid"><N ctx={ctx} label="Deal target margin (Rs) – below = manager approval" path={['dealTarget']} /><N ctx={ctx} label="SOT commission % (of price excl GST)" path={['sotComm']} />
          <N ctx={ctx} label="EW commission %" path={['ew', 'comm']} /><S ctx={ctx} label="EW type" path={['ew', 'type']} options={['Comprehensive', 'Powertrain']} /><N ctx={ctx} label="EW slab" path={['ew', 'slab']} />
          <div className="field"><label>EW plan</label><input className="inp" disabled={dis} value={r.ew.plan} onChange={(e) => edit((n) => { n.ew.plan = e.target.value; })} /></div>
          <N ctx={ctx} label="Finance payout % of loan" path={['financePct']} /><N ctx={ctx} label="Basic kit margin %" path={['kitPct']} /><N ctx={ctx} label="Other accessories margin %" path={['otherAccPct']} /></div>
      </section>

      <section className="card"><div className="card-h"><h2>OD tariff, TP &amp; covers by CC slab</h2></div>
        <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Slab</th><th>CC up to</th><th>OD Zone A</th><th>OD Zone B</th><th>Default add-on</th><th>TP 3 yr</th><th>Taxi TP</th><th>Taxi OD</th></tr></thead>
          <tbody>{r.slabs.map((s, i) => <tr key={s.name}><td>{s.name}</td>{['upto', 'odA', 'odB', 'defAdd', 'tp3', 'tp1Taxi', 'odTaxi'].map((k) =>
            <td key={k}><input className="inp" type="number" step="any" disabled={dis} value={s[k] ?? ''} onChange={(e) => edit((n) => { n.slabs[i][k] = toNum(e.target.value); })} /></td>)}</tr>)}</tbody></table></div>
        <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Cover</th><th>Private</th><th>Taxi</th></tr></thead>
          <tbody>{Object.entries(r.covers).map(([k, v]) => <tr key={k}><td>{{ cpa: 'Owner-driver PA', paSeat: 'PA per seat', paDriver: 'PA paid driver', llDriver: 'LL paid driver', cngTp: 'CNG kit TP add', cngOd: 'CNG OD loading %' }[k] || k}</td>
            {['priv', 'taxi'].map((t) => <td key={t}><input className="inp" type="number" step="any" disabled={dis} value={v[t]} onChange={(e) => edit((n) => { n.covers[k][t] = toNum(e.target.value); })} /></td>)}</tr>)}</tbody></table></div>
      </section>

      <Matrix title="Add-on pack % of IDV – model × insurer" hint="Zero Dep + PB + EP + RTI + Key + Consumables + Tyre & Rim. Blank = insurer not quoted." r={r} k="addon" edit={edit} dis={dis} step="0.0001" />
      <Matrix title="Battery Protect % of IDV (EVs)" r={r} k="bp" edit={edit} dis={dis} step="0.0001" />
      <Matrix title="Maximum OD discount allowed by insurer – model|fuel × insurer" r={r} k="maxDisc" edit={edit} dis={dis} step="0.05" />

      <section className="card"><div className="card-h"><h2>Per model</h2></div>
        <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Model</th><th>OD discount in price list</th><th>Taxi fitment (Rs)</th></tr></thead>
          <tbody>{Object.entries(r.perModel).map(([m, v]) => <tr key={m}><td>{m}</td>
            <td><input className="inp" type="number" step="0.05" disabled={dis} value={v.disc} onChange={(e) => edit((n) => { n.perModel[m].disc = toNum(e.target.value) || 0; })} /></td>
            <td><input className="inp" type="number" disabled={dis} value={v.taxiFit} onChange={(e) => edit((n) => { n.perModel[m].taxiFit = toNum(e.target.value) || 0; })} /></td></tr>)}</tbody></table></div>
      </section>
    </>
  );
}

const N = ({ ctx: { r, edit, dis }, label, path, step, hint }) => {
  const get = path.reduce((o, k) => o?.[k], r);
  return <div className="field"><label>{label}</label><input className="inp num" type="number" step={step || 'any'} disabled={dis} value={get ?? ''}
    onChange={(e) => edit((n) => { let o = n; path.slice(0, -1).forEach((k) => { o = o[k]; }); o[path[path.length - 1]] = toNum(e.target.value); })} />{hint && <span className="hint">{hint}</span>}</div>;
};
const S = ({ ctx: { r, edit, dis }, label, path, options }) => (
  <div className="field"><label>{label}</label><select className="inp" disabled={dis} value={path.reduce((o, k) => o?.[k], r) ?? ''}
    onChange={(e) => edit((n) => { let o = n; path.slice(0, -1).forEach((k) => { o = o[k]; }); o[path[path.length - 1]] = e.target.value; })}>{options.map((x) => <option key={x}>{x}</option>)}</select></div>
);

function Matrix({ title, hint, r, k, edit, dis, step }) {
  const rows = Object.keys(r[k]);
  return (
    <section className="card"><div className="card-h"><h2>{title}</h2>{hint && <span className="hint">{hint}</span>}</div>
      <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Row</th>{r.insurers.map((ic) => <th key={ic}>{ic.replace(/ (GIC|ICL|IL|ACL)$/, '')}</th>)}</tr></thead>
        <tbody>{rows.map((m) => <tr key={m}><td>{m}</td>{r.insurers.map((ic) => <td key={ic}>
          <input className="inp" type="number" step={step} disabled={dis} value={r[k][m][ic] ?? ''} style={{ width: 80 }}
            onChange={(e) => edit((n) => { if (e.target.value === '') delete n[k][m][ic]; else n[k][m][ic] = Number(e.target.value); })} /></td>)}</tr>)}</tbody></table></div>
    </section>
  );
}
