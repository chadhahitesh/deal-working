import { inr, pct } from '../fmt.js';
const Ln = ({ l, v, cls = '', sub }) => <div className={`ln ${cls}`}><span>{l}{sub && <small className="hint" style={{ display: 'block' }}>{sub}</small>}</span><span className="v">{v}</span></div>;
/* Kitty sheet (office only): DM + GST + insurance difference + cash and festival discount = total, then the insurance payout on its own. */
export default function KittySheet({ r }) {
  const k = r?.kittySheet; if (!k) return null;
  return (
    <div className="lines">
      <Ln l="Kitty sheet – office only" v="Amount" cls="dh" />
      <Ln l="DM (dealer margin)" v={inr(k.dm)} />
      <Ln l="GST on DM" v={inr(k.dmGst)} />
      <Ln l="Difference in insurance vs price list" v={inr(k.insDiff)}
        sub={`List premium ${inr(k.insListPremium)} − policy at ${pct(k.insDiscPct)} OD discount ${inr(k.insPolicyPremium)}`} />
      {k.uncovered > 0 && <Ln l="Less: dealer share of offers not covered" v={'− ' + inr(k.uncovered)} cls="muted" />}
      <Ln l="Cash discount (Hyundai HMIL scheme)" v={inr(k.cash)} />
      <Ln l="Festival discount" v={inr(k.festival)} />
      {k.otherOffers > 0 && <Ln l="Other Hyundai offers (exchange / corporate etc.)" v={inr(k.otherOffers)} />}
      <Ln l="Total kitty" v={inr(k.total)} cls="tot" />
      <Ln l="Discount given" v={inr(r.given)} />
      <Ln l="Kitty balance" v={inr(k.total - r.given)} cls={k.total - r.given < 0 ? 'neg' : 'pos'} />
      <Ln l={`Insurance payout (${pct(r.insurance?.payoutPct)}) – kept out of the kitty`} v={inr(r.insurancePayout)} cls="tot" />
    </div>
  );
}
