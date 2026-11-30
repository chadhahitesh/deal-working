import { useEffect, useState } from 'react';
import { BRANCHES } from '../../../shared/branches.js';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useToast } from '../components/Toast.jsx';
import { date, inr } from '../fmt.js';
import BillingReport from './BillingReport.jsx';

const thisMonth = () => new Date().toISOString().slice(0, 7);

export default function Billing() {
  const { isManager } = useAuth();
  const [tab, setTab] = useState('register');
  const [f, setF] = useState({ month: '', branch: '', pay: '', search: '' });
  const [rows, setRows] = useState(null); const [pending, setPending] = useState([]); const [open, setOpen] = useState(null); const [err, setErr] = useState('');
  const load = () => {
    const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
    api(`/billing?${qs}`).then(setRows).catch((e) => setErr(e.message));
    api('/billing/pending').then(setPending).catch(() => {});
  };
  useEffect(load, [f.month, f.branch, f.pay]);
  const sum = (k) => (rows || []).reduce((a, x) => a + Number(x[k] || 0), 0);
  return (
    <>
      <div className="page-h"><div><h1>Booking to billing</h1><p>Booked deals are billed here – invoice, vehicle, customer, insurance, finance and payment details.</p></div></div>
      <div className="tabs">
        <button className={tab === 'register' ? 'on' : ''} onClick={() => setTab('register')}>Billing register</button>
        {isManager && <button className={tab === 'report' ? 'on' : ''} onClick={() => setTab('report')}>Profitability report</button>}
      </div>
      {tab === 'report' ? <BillingReport /> : <>
        <div className="kpis">
          <div className="kpi"><div className="l">Waiting for billing</div><div className="v">{pending.length}</div></div>
          <div className="kpi"><div className="l">Bills listed</div><div className="v">{rows?.length ?? '–'}</div></div>
          <div className="kpi"><div className="l">Receivable</div><div className="v">{inr(sum('receivable'))}</div></div>
          <div className="kpi"><div className="l">Received</div><div className="v">{inr(sum('received'))}</div></div>
          <div className="kpi"><div className="l">Outstanding</div><div className="v">{inr(sum('balance'))}</div></div>
        </div>
        {pending.length > 0 && <div className="card" style={{ marginBottom: 14 }}>
          <div className="card-h"><h2>Booked – start billing</h2><span className="hint">{pending.length} deal(s) have no billing record yet</span></div>
          <div className="tbl-wrap" style={{ maxHeight: 220 }}><table className="tbl"><tbody>
            {pending.map((d) => <tr key={d.id} className="click" onClick={() => setOpen(d.id)}>
              <td>{d.deal_no}</td><td>{d.customer || '–'}</td><td>{d.vehicle}</td><td>{d.branch || '–'}</td><td className="r">{inr(d.net_price)}</td><td><button className="btn sm primary">Bill this deal</button></td></tr>)}
          </tbody></table></div>
        </div>}
        <div className="card" style={{ marginBottom: 14 }}>
          <div className="grid">
            <div className="field"><label>Billing month</label><input className="inp" type="month" value={f.month} onChange={(e) => setF({ ...f, month: e.target.value })} /></div>
            <div className="field"><label>Branch</label><select className="inp" value={f.branch} onChange={(e) => setF({ ...f, branch: e.target.value })}><option value="">All</option>{BRANCHES.map((b) => <option key={b.name}>{b.name}</option>)}</select></div>
            <div className="field"><label>Payment</label><select className="inp" value={f.pay} onChange={(e) => setF({ ...f, pay: e.target.value })}><option value="">All</option><option>Unpaid</option><option>Part paid</option><option>Paid</option></select></div>
            <div className="field"><label>Search</label><input className="inp" placeholder="Customer, invoice, chassis, reg no" value={f.search} onChange={(e) => setF({ ...f, search: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && load()} /></div>
          </div>
        </div>
        {err && <p className="err">{err}</p>}
        <div className="tbl-wrap"><table className="tbl">
          <thead><tr><th>Invoice</th><th>Invoice date</th><th>Deal no</th><th>Customer</th><th>Vehicle</th><th>Branch</th><th>Chassis</th><th className="r">Receivable</th><th className="r">Received</th><th className="r">Balance</th><th>Payment</th>
            {isManager && <th className="r">Profit</th>}<th>Bill</th></tr></thead>
          <tbody>
            {rows?.map((b) => <tr key={b.id} className="click" onClick={() => setOpen(b.deal_id)}>
              <td>{b.invoice_no || '–'}</td><td>{b.invoice_date ? date(b.invoice_date) : '–'}</td><td>{b.deal_no}</td><td>{b.customer || '–'}</td><td>{b.vehicle}</td><td>{b.branch || '–'}</td><td>{b.chassis_no || '–'}</td>
              <td className="r">{inr(b.receivable)}</td><td className="r">{inr(b.received)}</td><td className="r">{inr(b.balance)}</td>
              <td><span className={`status ${b.pay_status === 'Paid' ? 'Delivered' : b.pay_status === 'Unpaid' ? 'Rejected' : 'Pending'}`}>{b.pay_status}</span></td>
              {isManager && <td className="r">{inr(b.margin + b.payout + b.other_income - b.other_expense)}</td>}
              <td><span className={`status ${b.bill_status === 'Invoiced' ? 'Booked' : 'Pending'}`}>{b.bill_status}</span></td></tr>)}
            {rows && !rows.length && <tr><td colSpan={13} className="hint" style={{ padding: 20 }}>No bills for this filter.</td></tr>}
          </tbody></table></div>
      </>}
      {open && <BillModal dealId={open} onClose={() => setOpen(null)} onChanged={load} />}
    </>
  );
}

const F = (label, key, form, set, props = {}) => (
  <div className="field" key={key}><label>{label}</label>
    <input className="inp" value={form[key] ?? ''} onChange={(e) => set({ ...form, [key]: e.target.value })} {...props} /></div>);

function BillModal({ dealId, onClose, onChanged }) {
  const { isManager } = useAuth(); const toast = useToast();
  const [data, setData] = useState(null); const [form, setForm] = useState({}); const [modes, setModes] = useState([]);
  const [pay, setPay] = useState({ paid_on: new Date().toISOString().slice(0, 10), amount: '', mode: 'UPI', reference: '', remarks: '' });
  const load = () => api(`/billing/deal/${dealId}`).then((x) => {
    setData(x);
    const b = x.billing || {};
    const day = (v) => (v ? String(v).slice(0, 10) : '');
    setForm({ ...b, invoice_date: day(b.invoice_date), delivery_date: day(b.delivery_date),
      cust_name: b.cust_name ?? x.deal.customer ?? '', loan_amount: b.loan_amount ?? x.deal.loan ?? 0, insurer: b.insurer ?? '', financier: b.financier ?? '' });
  });
  useEffect(() => { load(); api('/billing/modes').then(setModes); }, [dealId]);
  if (!data) return null;
  const { deal } = data;
  const save = async () => {
    try { await api(`/billing/deal/${dealId}`, { method: 'PUT', body: form }); toast('Billing saved'); await load(); onChanged(); } catch (e) { toast(e.message); }
  };
  const addPay = async () => {
    try { await api(`/billing/deal/${dealId}/payments`, { method: 'POST', body: pay }); setPay({ ...pay, amount: '', reference: '', remarks: '' }); toast('Payment added'); await load(); onChanged(); } catch (e) { toast(e.message); }
  };
  const delPay = async (id) => { if (!confirm('Delete this payment?')) return; try { await api(`/billing/payments/${id}`, { method: 'DELETE' }); await load(); onChanged(); } catch (e) { toast(e.message); } };
  const profit = isManager ? deal.margin + deal.payout + Number(form.other_income || 0) - Number(form.other_expense || 0) : null;
  return (
    <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-label="Billing">
        <div className="modal-h"><div><h2>{deal.deal_no} · {deal.customer || 'Customer'}</h2><div className="hint">{deal.vehicle} · {deal.branch || '–'} · {deal.sc_name}</div></div>
          <button className="btn sm" onClick={onClose}>Close</button></div>
        <div className="modal-b">
          <div className="kpis" style={{ marginBottom: 0 }}>
            <div className="kpi"><div className="l">Net price (receivable)</div><div className="v">{inr(data.receivable)}</div></div>
            <div className="kpi"><div className="l">Received</div><div className="v">{inr(data.received)}</div></div>
            <div className="kpi"><div className="l">Balance</div><div className="v">{inr(data.balance)}</div></div>
            {isManager && <div className="kpi"><div className="l">Deal profit</div><div className="v">{inr(profit)}</div></div>}
          </div>
          <div className="card">
            <div className="card-h"><h2>Invoice & vehicle</h2><span className={`status ${data.bill_status === 'Invoiced' ? 'Booked' : 'Pending'}`}>{data.bill_status}</span></div>
            <div className="grid">
              {F('Invoice no', 'invoice_no', form, setForm)}{F('Invoice date', 'invoice_date', form, setForm, { type: 'date' })}{F('Delivery date', 'delivery_date', form, setForm, { type: 'date' })}
              {F('Chassis / VIN', 'chassis_no', form, setForm)}{F('Engine no', 'engine_no', form, setForm)}{F('Registration no', 'reg_no', form, setForm)}{F('Colour', 'color', form, setForm)}
            </div>
          </div>
          <div className="card">
            <h2>Customer</h2>
            <div className="grid">
              {F('Name on invoice', 'cust_name', form, setForm)}{F('Address', 'cust_address', form, setForm)}{F('City', 'cust_city', form, setForm)}{F('Pincode', 'cust_pincode', form, setForm)}
              {F('PAN', 'cust_pan', form, setForm)}{F('GSTIN', 'cust_gstin', form, setForm)}{F('Email', 'cust_email', form, setForm, { type: 'email' })}
            </div>
          </div>
          <div className="card">
            <h2>Insurance & finance</h2>
            <div className="grid">
              {F('Insurer', 'insurer', form, setForm)}{F('Policy no', 'policy_no', form, setForm)}{F('Financier', 'financier', form, setForm)}{F('Loan amount', 'loan_amount', form, setForm, { type: 'number', min: 0 })}
            </div>
          </div>
          {isManager && <div className="card">
            <h2>Actuals (office only)</h2><div className="hint">Deal margin {inr(deal.margin)} + insurance payout {inr(deal.payout)} is the planned profit. Add what actually differed.</div>
            <div className="grid">{F('Other income', 'other_income', form, setForm, { type: 'number', min: 0 })}{F('Other expense', 'other_expense', form, setForm, { type: 'number', min: 0 })}{F('Note', 'adjustment_note', form, setForm)}</div>
          </div>}
          <div className="field"><label>Remarks</label><textarea className="inp" rows={2} value={form.remarks ?? ''} onChange={(e) => setForm({ ...form, remarks: e.target.value })} /></div>
          <div className="row"><button className="btn primary" onClick={save}>Save billing</button>
            <span className="hint">Invoice no + date make it “Invoiced” and put it in that month’s profitability report. A delivery date marks the deal Delivered.</span></div>
          <div className="card">
            <div className="card-h"><h2>Payments</h2><span className={`status ${data.pay_status === 'Paid' ? 'Delivered' : data.pay_status === 'Unpaid' ? 'Rejected' : 'Pending'}`}>{data.pay_status}</span></div>
            {data.payments.length > 0 && <div className="tbl-wrap" style={{ maxHeight: 200 }}><table className="tbl">
              <thead><tr><th>Date</th><th>Mode</th><th>Reference</th><th className="r">Amount</th><th>By</th>{isManager && <th />}</tr></thead>
              <tbody>{data.payments.map((p) => <tr key={p.id}><td>{date(p.paid_on)}</td><td>{p.mode}</td><td>{p.reference || '–'}</td><td className="r">{inr(p.amount)}</td><td>{p.by_name}</td>
                {isManager && <td><button className="btn sm bad" onClick={() => delPay(p.id)}>Delete</button></td>}</tr>)}</tbody></table></div>}
            {data.billing ? <div className="grid">
              <div className="field"><label>Date</label><input className="inp" type="date" value={pay.paid_on} onChange={(e) => setPay({ ...pay, paid_on: e.target.value })} /></div>
              <div className="field"><label>Amount</label><input className="inp" type="number" min="0" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} /></div>
              <div className="field"><label>Mode</label><select className="inp" value={pay.mode} onChange={(e) => setPay({ ...pay, mode: e.target.value })}>{modes.map((m) => <option key={m}>{m}</option>)}</select></div>
              <div className="field"><label>Reference / UTR / cheque no</label><input className="inp" value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} /></div>
              <div className="field"><label>&nbsp;</label><button className="btn good" onClick={addPay}>Add payment</button></div>
            </div> : <div className="hint">Save the billing details first, then payments can be added.</div>}
          </div>
        </div>
      </div>
    </div>
  );
}
