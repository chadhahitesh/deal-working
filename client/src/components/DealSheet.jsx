import { inr, pct } from '../fmt.js';
import KittySheet from './KittySheet.jsx';
const Ln = ({ l, v, cls = '' }) => <div className={`ln ${cls}`}><span>{l}</span><span className="v">{v}</span></div>;
/* Deal sheet in KHG format. `r` = deal result from the server (already filtered for the user's role). */
export default function DealSheet({ r, internal }) {
  if (!r) return <div className="lines"><p className="hint">Choose a vehicle to build the price.</p></div>;
  return (
    <>
      <div className="lines">
        <Ln l="Particulars" v="Amount" cls="dh" />
        {r.PART.map(([l, v]) => <Ln key={l} l={l} v={v ? inr(v) : '–'} />)}
        {r.actInsurance != null && <Ln l="Act Insurance (policy premium)" v={inr(r.actInsurance)} cls="muted" />}
        <Ln l="Total" v={inr(r.total)} cls="tot" />
        <Ln l="Discount" v="Amount" cls="dh" />
        {r.DISC.map(([l, v]) => <Ln key={l} l={l} v={v ? '− ' + inr(v) : '–'} cls="disc" />)}
        <Ln l="Total Discount" v={'− ' + inr(r.totalDiscount)} cls="dtot" />
      </div>
      <div className="netbar"><span className="l">Net price to customer</span><span className="v">{inr(r.net)}</span></div>
      <div className="office">
        <div className="lines">
          <Ln l="For office use – not for customer" v="" cls="dh" />
          {internal && r.kittyLines && r.kittyLines.map(([l, v]) => <Ln key={l} l={l} v={v < 0 ? '+ ' + inr(-v) : inr(v)} cls="muted" />)}
          <Ln l="Discount kitty available" v={inr(r.kitty)} />
          <Ln l="Discount given" v={inr(r.given)} />
          <Ln l="Kitty balance" v={inr(r.balance)} cls={r.balance < 0 ? 'neg' : 'pos'} />
          {r.insurance?.passed > 0 && <Ln l={`Issue policy at ${pct(r.insurance.issueDisc)} OD discount`} v={inr(r.insurance.customerPays)} />}
          {internal && r.margin !== undefined && <>
            <Ln l="HMIL support on offers (pre-GST)" v={inr(r.hsup)} />
            <Ln l="Cash discount pre-GST" v={inr(r.exShowroomDiscountPreGst)} />
            <Ln l="Net deal margin (excl. payout)" v={inr(r.margin)} cls={r.margin < 0 ? 'neg' : 'pos'} />
            <Ln l={`+ Insurance payout (${pct(r.insurance?.payoutPct)})`} v={inr(r.insurancePayout)} />
            <Ln l="Total earning incl. payout" v={inr(r.totalEarning)} cls={r.totalEarning < 0 ? 'neg' : 'pos'} />
          </>}
        </div>
        {internal && r.kittySheet && <KittySheet r={r} />}
        <div className={`decision ${internal ? r.decision : r.decision === 'Within limit' ? 'ok' : r.decision.startsWith('Fix') ? 'FIX' : 'wait'}`}>{internal ? decisionText(r.decision) : r.decision}</div>
        {r.flags?.length > 0 && <div style={{ padding: '0 18px 12px' }}>{r.flags.map((f) => <div key={f} className="notebox" style={{ marginTop: 6 }}>{f}</div>)}</div>}
      </div>
    </>
  );
}
export const decisionText = (d) => ({ APPROVE: 'APPROVE – within margin', REVIEW: 'REVIEW – below target margin', REJECT: 'REJECT – loss on the deal', FIX: 'FIX – discount below Hyundai offers' }[d] || d);
