import { useEffect, useMemo, useState } from 'react';
import { api, download } from '../api.js';
import { inr, pct } from '../fmt.js';

export default function KittyReport() {
  const [months, setMonths] = useState([]); const [month, setMonth] = useState(''); const [meta, setMeta] = useState(null);
  const [rows, setRows] = useState(null); const [festival, setFestival] = useState(false); const [model, setModel] = useState(''); const [q, setQ] = useState(''); const [err, setErr] = useState('');
  useEffect(() => { api('/kitty-report/months').then((x) => { setMonths(x.months); setMonth(x.current); }).catch((e) => setErr(e.message)); }, []);
  useEffect(() => {
    if (!month) return;
    setRows(null); setErr('');
    api(`/kitty-report?month=${month}${festival ? '&festival=1' : ''}`).then((x) => { setRows(x.rows); setMeta(x); }).catch((e) => setErr(e.message));
  }, [month, festival]);
  const mName = (ym) => new Date(`${ym}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  const models = useMemo(() => [...new Set((rows || []).map((r) => r.model))], [rows]);
  const shown = (rows || []).filter((r) => (!model || r.model === model) && (!q || `${r.model} ${r.variant} ${r.fuelName}`.toLowerCase().includes(q.toLowerCase())));
  // per-model summary: highest and lowest max kitty
  const summary = models.map((m) => { const v = (rows || []).filter((r) => r.model === m).map((r) => r.kitty); return { m, n: v.length, lo: Math.min(...v), hi: Math.max(...v) }; });
  return (
    <>
      <div className="page-h"><div><h1>Max kitty – all models</h1>
        <p>Max kitty = DM + GST on DM + insurance difference vs price list + Hyundai cash and festival discount − the dealer's share of the offers (incl. GST). The last column adds the insurance payout.</p></div>
        <button className="btn primary" onClick={() => download(`/kitty-report?format=xlsx&month=${month}${festival ? '&festival=1' : ''}`, `KHG_Max_Kitty_${month}.xlsx`)}>Export Excel</button></div>
      {err && <p className="err">{err}</p>}
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="grid">
          <div className="field"><label>Month</label><select className="inp" value={month} onChange={(e) => setMonth(e.target.value)}>{months.map((m) => <option key={m.month} value={m.month}>{mName(m.month)}{m.savedAt ? '' : ' (live)'}</option>)}</select></div>
          <div className="field"><label>Model</label><select className="inp" value={model} onChange={(e) => setModel(e.target.value)}><option value="">All models</option>{models.map((m) => <option key={m}>{m}</option>)}</select></div>
          <div className="field"><label>Filter variant</label><input className="inp" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <div className="field"><label>Festival bonus</label><select className="inp" value={festival ? '1' : ''} onChange={(e) => setFestival(!!e.target.value)}><option value="">Not included</option><option value="1">Included</option></select></div>
        </div>
        <div className="hint">{meta && (meta.live ? `${mName(month)} – live figures from today's price list and schemes; saved automatically as this month's record.` : `${mName(month)} – figures saved on ${new Date(meta.savedAt).toLocaleDateString('en-IN')}.`)} </div><div className="hint">Set-up: Hyundai cash scheme on{festival ? ', festival bonus on' : ''}, policy at the practice OD discount. Retail margins (EW, SOT, accessories) are not part of this kitty.</div>
      </div>
      {!model && rows && <div className="tbl-wrap" style={{ marginBottom: 14, maxHeight: 260 }}><table className="tbl">
        <thead><tr><th>Model</th><th className="r">Variants</th><th className="r">Lowest max kitty</th><th className="r">Highest max kitty</th></tr></thead>
        <tbody>{summary.map((s) => <tr key={s.m} className="click" onClick={() => setModel(s.m)}><td>{s.m}</td><td className="r">{s.n}</td><td className="r">{inr(s.lo)}</td><td className="r"><b>{inr(s.hi)}</b></td></tr>)}</tbody></table></div>}
      <div className="tbl-wrap"><table className="tbl">
        <thead><tr><th>Model</th><th>Variant</th><th>Fuel</th><th>Trans.</th><th className="r">Ex-showroom</th><th className="r">GST rate</th><th className="r">DM</th><th className="r">GST on DM</th><th className="r">Insurance diff</th><th className="r">Less: dealer share (incl. GST)</th><th className="r">Cash disc.</th><th className="r">Festival disc.</th><th className="r">Other offers</th><th className="r hl-k">MAX KITTY</th><th className="r">Ins. payout</th><th className="r hl-t">TOTAL incl. payout</th></tr></thead>
        <tbody>{shown.map((r) => <tr key={r.id}><td>{r.model}</td><td>{r.variant}</td><td>{r.fuelName}</td><td>{r.trans}</td><td className="r">{inr(r.ex)}</td><td className="r">{pct(r.gstr, 0)}</td><td className="r">{inr(r.dm)}</td><td className="r">{inr(r.dmGst)}</td>
          <td className="r">{inr(r.insDiff)}</td><td className="r">{r.dealerShare ? '− ' + inr(r.dealerShare) : r.uncovered ? '− ' + inr(r.uncovered) : '–'}</td><td className="r">{inr(r.cash)}</td><td className="r">{inr(r.festival)}</td><td className="r">{r.otherOffers ? inr(r.otherOffers) : '–'}</td>
          <td className="r hl-k"><b>{inr(r.kitty)}</b></td><td className="r">{inr(r.payout)}</td><td className="r hl-t"><b>{inr(r.totalWithPayout ?? r.kitty + r.payout)}</b></td></tr>)}
          {rows && !shown.length && <tr><td colSpan={16} className="hint" style={{ padding: 20 }}>No variants match.</td></tr>}</tbody></table></div>
    </>
  );
}
