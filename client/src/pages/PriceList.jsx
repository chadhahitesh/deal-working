import { useEffect, useMemo, useState } from 'react';
import { api, download } from '../api.js';
import { useAuth } from '../auth.jsx';
import { inr, pct } from '../fmt.js';
export default function PriceList() {
  const { isManager } = useAuth();
  const [rows, setRows] = useState(null); const [model, setModel] = useState(''); const [q, setQ] = useState(''); const [err, setErr] = useState('');
  useEffect(() => { api('/pricelist').then((r) => { setRows(r); setModel(r[0]?.model || ''); }).catch((e) => setErr(e.message)); }, []);
  const models = useMemo(() => [...new Set((rows || []).map((r) => r.model))], [rows]);
  const shown = (rows || []).filter((r) => (!model || r.model === model) && (!q || `${r.variant} ${r.fuelName}`.toLowerCase().includes(q.toLowerCase())));
  const cols = [['Variant', (r) => r.variant], ['Fuel', (r) => r.fuelName], ['Trans.', (r) => r.trans], ['Ex-showroom', (r) => inr(r.ex), 1], ['TCS', (r) => inr(r.tcs), 1],
    ['Insurance', (r) => inr(r.ins), 1], ['Insurer', (r) => r.insurer], ['RTO (Indiv.)', (r) => inr(r.rtoi), 1], ['RTO (Corp.)', (r) => inr(r.rtoc), 1], ['EW', (r) => inr(r.ew), 1],
    ['SOT', (r) => inr(r.sot), 1], ['RMK', (r) => inr(r.rmk), 1], ['ON-ROAD (Indiv.)', (r) => <b>{inr(r.onroadInd)}</b>, 1], ['ON-ROAD (Corp.)', (r) => inr(r.onroadCorp), 1],
    ['ON-ROAD (Taxi)', (r) => (r.onroadTaxi ? inr(r.onroadTaxi) : r.taxi ? inr(r.onroadInd) : '–'), 1], ['Hyundai offer', (r) => inr(r.cashoff), 1]];
  if (isManager) cols.push(['GST', (r) => pct(r.gstr, 0), 1], ['DM (pre-GST)', (r) => inr(r.dmv), 1], ['Ins. payout', (r) => inr(r.icomm), 1], ['Max discount @ 0 margin', (r) => <b>{inr(r.maxdis)}</b>, 1]);
  return (
    <>
      <div className="page-h"><div><h1>On-road price list</h1><p>Insurance = highest of all insurers for the same 7-cover pack · RTO on Hyundai stated ex-showroom.</p></div>
        <button className="btn primary" onClick={() => download('/pricelist?format=xlsx', `KHG_Price_List_${new Date().toISOString().slice(0, 10)}.xlsx`)}>Export Excel (model-wise)</button></div>
      {err && <p className="err">{err}</p>}
      <div className="tabs">{models.map((m) => <button key={m} className={m === model ? 'on' : ''} onClick={() => setModel(m)}>{m.replace('The bold new Hyundai ', '')}</button>)}
        <button className={!model ? 'on' : ''} onClick={() => setModel('')}>All</button></div>
      <div className="row" style={{ marginBottom: 10 }}><input className="inp" style={{ maxWidth: 320 }} placeholder="Filter variant" value={q} onChange={(e) => setQ(e.target.value)} /><span className="hint">{shown.length} variants</span></div>
      <div className="tbl-wrap">
        <table className="tbl"><thead><tr>{!model && <th>Model</th>}{cols.map(([h, , r]) => <th key={h} className={r ? 'r' : ''}>{h}</th>)}</tr></thead>
          <tbody>{shown.map((r) => <tr key={r.id}>{!model && <td>{r.model}</td>}{cols.map(([h, fn, rr]) => <td key={h} className={rr ? 'r' : ''}>{fn(r)}</td>)}</tr>)}</tbody></table>
      </div>
    </>
  );
}
