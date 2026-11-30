import { BRANCHES } from '../../../shared/branches.js';
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useToast } from '../components/Toast.jsx';
import DealSheet from '../components/DealSheet.jsx';
import { dealPdf } from '../pdf.js';
import { date, dateTime, inr } from '../fmt.js';

const STATUSES = ['Pending', 'Approved', 'Rejected', 'Booked', 'Delivered', 'Lost'];
const NEXT = { Pending: ['Approved', 'Rejected'], Approved: ['Booked', 'Lost'], Rejected: ['Pending', 'Lost'], Booked: ['Delivered', 'Lost'], Delivered: [], Lost: [] };

export default function Deals() {
  const { isManager } = useAuth();
  const [f, setF] = useState({ status: isManager ? 'Pending' : '', branch: '', from: '', to: '', search: '' });
  const [data, setData] = useState(null); const [open, setOpen] = useState(null); const [err, setErr] = useState('');
  const load = () => {
    const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
    api(`/deals?${qs}`).then(setData).catch((e) => setErr(e.message));
  };
  useEffect(load, [f.status, f.branch, f.from, f.to]);
  const s = data?.summary;
  return (
    <>
      <div className="page-h"><div><h1>{isManager ? 'Deals & approvals' : 'My deals'}</h1><p>Deals within margin are approved automatically; the rest wait here for a manager.</p></div></div>
      {s && <div className="kpis">
        <div className="kpi"><div className="l">Deals</div><div className="v">{s.deals}</div></div>
        <div className="kpi"><div className="l">Waiting approval</div><div className="v">{s.pending}</div></div>
        <div className="kpi"><div className="l">Booked + delivered</div><div className="v">{s.converted}</div></div>
        <div className="kpi"><div className="l">Conversion</div><div className="v">{Math.round(s.conversion * 100)}%</div></div>
        {s.marginConverted !== undefined && <div className="kpi"><div className="l">Earning on converted</div><div className="v">{inr(s.marginConverted)}</div></div>}
      </div>}
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="grid">
          <div className="field"><label>Status</label><select className="inp" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="">All</option>{STATUSES.map((x) => <option key={x}>{x}</option>)}</select></div>
          <div className="field"><label>Branch</label><select className="inp" value={f.branch} onChange={(e) => setF({ ...f, branch: e.target.value })}><option value="">All</option>{BRANCHES.map((b) => <option key={b.name} value={b.name}>{b.name} ({b.code})</option>)}</select></div>
          <div className="field"><label>From</label><input className="inp" type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></div>
          <div className="field"><label>To</label><input className="inp" type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></div>
          <div className="field"><label>Search</label><input className="inp" placeholder="Customer, mobile, deal no, car, SC, TL" value={f.search} onChange={(e) => setF({ ...f, search: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && load()} /></div>
        </div>
      </div>
      {err && <p className="err">{err}</p>}
      <div className="tbl-wrap">
        <table className="tbl">
          <thead><tr><th>Deal no</th><th>Date</th><th>Customer</th><th>Vehicle</th><th>Branch</th><th>SC</th><th>TL</th><th className="r">Total</th><th className="r">Discount</th><th className="r">Net price</th>
            {isManager && <><th className="r">Margin</th><th className="r">Payout</th><th>Decision</th></>}<th>Status</th></tr></thead>
          <tbody>
            {data?.rows.map((d) => <tr key={d.id} className="click" onClick={() => setOpen(d.id)}>
              <td>{d.deal_no}</td><td>{date(d.created_at)}</td><td>{d.customer || '–'}</td><td>{d.vehicle}</td><td>{d.branch || '–'}</td><td>{d.sc_name || d.created_by_name}</td><td>{d.tl_name || '–'}</td>
              <td className="r">{inr(d.total)}</td><td className="r">{inr(d.discount)}</td><td className="r">{inr(d.net_price)}</td>
              {isManager && <><td className="r" style={{ color: d.margin < 0 ? 'var(--bad)' : undefined }}>{inr(d.margin)}</td><td className="r">{inr(d.payout)}</td><td>{d.decision}</td></>}
              <td><span className={`status ${d.status}`}>{d.status}</span></td></tr>)}
            {data && !data.rows.length && <tr><td colSpan={14} className="hint" style={{ padding: 20 }}>No deals for this filter.</td></tr>}
          </tbody>
        </table>
      </div>
      {open && <DealModal id={open} onClose={() => setOpen(null)} onChanged={load} />}
    </>
  );
}

function DealModal({ id, onClose, onChanged }) {
  const { isManager, user } = useAuth(); const toast = useToast();
  const [d, setD] = useState(null); const [remarks, setRemarks] = useState('');
  const load = () => api(`/deals/${id}`).then((x) => { setD(x); setRemarks(x.remarks || ''); });
  useEffect(() => { load(); }, [id]);
  if (!d) return null;
  const move = async (status) => {
    try { await api(`/deals/${id}/status`, { method: 'PATCH', body: { status, remarks } }); toast(`Deal ${status.toLowerCase()}`); load(); onChanged(); } catch (e) { toast(e.message); }
  };
  const allowed = (NEXT[d.status] || []).filter((x) => !['Approved', 'Rejected'].includes(x) || isManager);
  const i = d.inputs || {};
  const info = [['Customer', d.customer || '-'], ['Mobile', d.mobile || '-'], ['Sales Consultant', d.sc_name || d.created_by_name], ['Team Leader', d.tl_name || '-'], ['Branch', d.branch || '-'], ['Date', date(d.created_at)], ['Vehicle', d.vehicle],
    ['Registration', { I: 'Individual', C: 'Corporate', B: 'BH Series', T: 'Taxi (T-permit)' }[i.reg] || 'Individual'], ['Insurance', i.insInHouse === false ? 'Outside' : 'In-house']];
  return (
    <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-label="Deal">
        <div className="modal-h"><div><h2>{d.deal_no} · {d.customer || 'Customer'}</h2><div className="hint">{d.vehicle} · {d.sc_name || d.created_by_name}{d.tl_name ? ` (TL ${d.tl_name})` : ''} · {dateTime(d.created_at)}</div></div>
          <button className="btn sm" onClick={onClose}>Close</button></div>
        <div className="modal-b">
          <div className="row"><span className={`status ${d.status}`}>{d.status}</span>
            {d.approved_by_name && <span className="hint">{d.status === 'Rejected' ? 'Rejected' : 'Approved'} by {d.approved_by_name} · {dateTime(d.approved_at)}</span>}</div>
          <div className="two">
            <div className="summary" style={{ position: 'static' }}><DealSheet r={d.result} internal={isManager} /></div>
            <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
              <div className="field"><label>Remarks</label><textarea className="inp" rows={3} value={remarks} onChange={(e) => setRemarks(e.target.value)} /></div>
              <div className="row">{allowed.map((x) => <button key={x} className={`btn ${x === 'Approved' || x === 'Delivered' || x === 'Booked' ? 'good' : x === 'Rejected' || x === 'Lost' ? 'bad' : ''}`}
                onClick={() => move(x)} disabled={user.role === 'sc' && d.created_by !== user.id}>{x === 'Approved' ? 'Approve' : x === 'Rejected' ? 'Reject' : x === 'Pending' ? 'Re-submit' : `Mark ${x}`}</button>)}</div>
              <button className="btn" onClick={() => dealPdf({ r: d.result, info, dealNo: d.deal_no, internal: false })}>Customer PDF</button>
              {isManager && <button className="btn" onClick={() => dealPdf({ r: d.result, info, dealNo: d.deal_no, internal: true })}>PDF with office section</button>}
              {i.accessories?.length > 0 && <div><div className="lbl">Accessories</div>{i.accessories.map((a) => <div key={a.id} className="ln"><span>{a.name}</span><span className="v">{inr(a.price)}</span></div>)}</div>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
