import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { inr, pct, date } from '../fmt.js';

const monthName = (ym) => new Date(`${ym}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
const COLORS = ['#1F4E8C', '#2E8B57', '#C7772B', '#8A4FB3', '#B23A48', '#5C6B7A'];

export default function BillingReport() {
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [d, setD] = useState(null); const [err, setErr] = useState(''); const [show, setShow] = useState('');
  useEffect(() => { api(`/billing/report?month=${month}`).then(setD).catch((e) => setErr(e.message)); }, [month]);
  if (err) return <p className="err">{err}</p>;
  const t = d?.total;
  const exportCsv = () => {
    const head = ['Branch', 'Invoices', 'Revenue', 'Deal margin', 'Insurance payout', 'Other income', 'Other expense', 'Net profit', 'Profit per car', 'Profit % of revenue', 'Collected', 'Outstanding'];
    const lines = [...d.branches, { ...d.total, branch: 'Total' }].map((b) => [b.branch, b.units, b.revenue, b.margin, b.payout, b.otherIncome, b.otherExpense, b.profit, Math.round(b.perCar), (b.marginPct * 100).toFixed(1), b.collected, b.outstanding]);
    const csv = [head, ...lines].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = `profitability-${month}.csv`; a.click();
  };
  const max = Math.max(1, ...(d?.trend || []).map((x) => Math.abs(x.profit)));
  const detail = d?.rows.filter((x) => !show || x.branch === show) || [];
  return (
    <>
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="grid">
          <div className="field"><label>Billing month (by invoice date)</label><input className="inp" type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} /></div>
          <div className="field"><label>&nbsp;</label><button className="btn" onClick={exportCsv} disabled={!d}>Download CSV</button></div>
        </div>
        <div className="hint">Counts invoiced bills only. Profit = deal margin + insurance payout + other income − other expense.</div>
      </div>
      {t && <div className="kpis">
        <div className="kpi"><div className="l">Cars invoiced</div><div className="v">{t.units}</div></div>
        <div className="kpi"><div className="l">Revenue</div><div className="v">{inr(t.revenue)}</div></div>
        <div className="kpi"><div className="l">Net profit</div><div className="v" style={{ color: t.profit < 0 ? 'var(--bad)' : undefined }}>{inr(t.profit)}</div></div>
        <div className="kpi"><div className="l">Profit per car</div><div className="v">{inr(t.perCar)}</div></div>
        <div className="kpi"><div className="l">Outstanding</div><div className="v">{inr(t.outstanding)}</div></div>
      </div>}
      {d && <>
        <h2 style={{ margin: '4px 0 8px' }}>Location-wise profitability · {monthName(month)}</h2>
        <div className="tbl-wrap"><table className="tbl">
          <thead><tr><th>Branch</th><th className="r">Cars</th><th className="r">Revenue</th><th className="r">Deal margin</th><th className="r">Ins. payout</th><th className="r">Other inc.</th><th className="r">Other exp.</th><th className="r">Net profit</th><th className="r">Per car</th><th className="r">% of revenue</th><th className="r">Collected</th><th className="r">Outstanding</th></tr></thead>
          <tbody>
            {d.branches.map((b) => <tr key={b.branch} className="click" onClick={() => setShow(show === b.branch ? '' : b.branch)}>
              <td><b>{b.branch}</b></td><td className="r">{b.units}</td><td className="r">{inr(b.revenue)}</td><td className="r">{inr(b.margin)}</td><td className="r">{inr(b.payout)}</td><td className="r">{inr(b.otherIncome)}</td><td className="r">{inr(b.otherExpense)}</td>
              <td className="r" style={{ color: b.profit < 0 ? 'var(--bad)' : undefined, fontWeight: 700 }}>{inr(b.profit)}</td><td className="r">{b.units ? inr(b.perCar) : '–'}</td><td className="r">{b.units ? pct(b.marginPct) : '–'}</td><td className="r">{inr(b.collected)}</td><td className="r">{inr(b.outstanding)}</td></tr>)}
            <tr style={{ fontWeight: 700, background: 'var(--sunk)' }}><td>Total</td><td className="r">{t.units}</td><td className="r">{inr(t.revenue)}</td><td className="r">{inr(t.margin)}</td><td className="r">{inr(t.payout)}</td><td className="r">{inr(t.otherIncome)}</td><td className="r">{inr(t.otherExpense)}</td>
              <td className="r">{inr(t.profit)}</td><td className="r">{t.units ? inr(t.perCar) : '–'}</td><td className="r">{t.units ? pct(t.marginPct) : '–'}</td><td className="r">{inr(t.collected)}</td><td className="r">{inr(t.outstanding)}</td></tr>
          </tbody></table></div>

        <h2 style={{ margin: '22px 0 8px' }}>Month-wise trend (last 12 months)</h2>
        <div className="tbl-wrap"><table className="tbl">
          <thead><tr><th>Month</th><th className="r">Cars</th>{d.branchNames.map((n, i) => <th key={n} className="r"><span style={{ color: COLORS[i % COLORS.length], background: '#fff', padding: '0 4px', borderRadius: 3 }}>●</span> {n}</th>)}<th className="r">Total profit</th><th style={{ minWidth: 160 }} /></tr></thead>
          <tbody>{d.trend.map((x) => <tr key={x.month} className="click" onClick={() => setMonth(x.month)} style={x.month === month ? { background: 'var(--accent-soft)' } : undefined}>
            <td>{monthName(x.month)}</td><td className="r">{x.units}</td>{d.branchNames.map((n) => <td key={n} className="r">{x.byBranch[n] ? inr(x.byBranch[n]) : '–'}</td>)}
            <td className="r"><b>{inr(x.profit)}</b></td>
            <td><div style={{ height: 10, width: `${Math.round((Math.abs(x.profit) / max) * 100)}%`, background: x.profit < 0 ? 'var(--bad)' : 'var(--accent)', borderRadius: 3 }} /></td></tr>)}</tbody></table></div>

        <h2 style={{ margin: '22px 0 8px' }}>Invoices in {monthName(month)}{show ? ` · ${show}` : ''} {show && <button className="btn sm" onClick={() => setShow('')}>Show all</button>}</h2>
        <div className="tbl-wrap"><table className="tbl">
          <thead><tr><th>Invoice</th><th>Date</th><th>Deal</th><th>Customer</th><th>Vehicle</th><th>Branch</th><th>SC</th><th className="r">Net price</th><th className="r">Profit</th></tr></thead>
          <tbody>{detail.map((x) => <tr key={x.id}><td>{x.invoice_no}</td><td>{date(x.invoice_date)}</td><td>{x.deal_no}</td><td>{x.customer || '–'}</td><td>{x.vehicle}</td><td>{x.branch}</td><td>{x.sc_name}</td><td className="r">{inr(x.net_price)}</td>
            <td className="r" style={{ color: x.profit < 0 ? 'var(--bad)' : undefined }}>{inr(x.profit)}</td></tr>)}
            {!detail.length && <tr><td colSpan={9} className="hint" style={{ padding: 20 }}>No invoiced bills in this month yet.</td></tr>}</tbody></table></div>
      </>}
    </>
  );
}
