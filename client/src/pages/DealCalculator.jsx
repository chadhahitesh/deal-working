import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useToast } from '../components/Toast.jsx';
import DealSheet from '../components/DealSheet.jsx';
import { dealPdf } from '../pdf.js';
import { inr, parseNum, pct } from '../fmt.js';

const F = ['model', 'fuelName', 'trans', 'variant'];
const FL = { model: 'Model', fuelName: 'Fuel', trans: 'Transmission', variant: 'Variant' };
const OFFERS = [['cash', 'HMIL cash discount', 'All customers'], ['diw', 'Festival bonus (Diwali)', 'Retails 1~13 Nov only'], ['upg', 'Upgrade bonus', 'Exchange of a listed family']];
const blank = () => ({ customer: '', mobile: '', branch: '', scName: '', tlName: '', model: '', fuelName: '', trans: '', variant: '', reg: 'I', insInHouse: true, insAmt: '', policyDisc: '',
  offers: { cash: true, diw: false, exch: false, scrap: false, upg: false, govt: false, corp: false, rur: false },
  ew: false, sot: true, rmk: true, kit: false, gps: '', m3: '', otherAcc: '', finType: 'cash', finAmt: '', discount: '', dmPass: '', remarks: '', accessoryIds: [] });

const Opt = ({ on, onClick, t, s, disabled }) => <button type="button" className={`opt ${on && !disabled ? "on" : ""}`} onClick={onClick} disabled={disabled}><span className="t">{t}</span><span className="s">{s}</span></button>;
const Money = ({ label, value, onChange, placeholder = '0', disabled }) => (
  <div className="field"><label>{label}</label>
    <input className="inp num" inputMode="numeric" value={value === '' ? '' : Number(value).toLocaleString('en-IN')} placeholder={placeholder} disabled={disabled}
      onChange={(e) => { const raw = e.target.value.replace(/[^0-9]/g, ''); onChange(raw === '' ? '' : Number(raw)); }} />
  </div>
);

export default function DealCalculator() {
  const { user, isManager } = useAuth(); const toast = useToast();
  const [cat, setCat] = useState(null);
  const [s, setS] = useState(() => ({ ...blank(), branch: user.branch || '' }));
  const [result, setResult] = useState(null);
  const [err, setErr] = useState('');
  const [acc, setAcc] = useState([]); const [accQ, setAccQ] = useState('');
  const [saved, setSaved] = useState(null);
  const tRef = useRef();

  useEffect(() => { api('/catalog').then(setCat).catch((e) => setErr(e.message)); }, []);
  const set = (patch) => { setSaved(null); setS((x) => ({ ...x, ...patch })); };
  const setOffer = (patch) => set({ offers: { ...s.offers, ...patch } });

  // cascading vehicle picker
  const match = (v, skip) => F.every((f) => f === skip || !s[f] || v[f] === s[f]);
  const options = (f) => [...new Set((cat?.variants || []).filter((v) => match(v, f)).map((v) => v[f]))];
  const pick = (f, val) => {
    const next = { ...s, [f]: val };
    if (val) F.forEach((o) => { if (o !== f && next[o] && !cat.variants.some((v) => F.every((k) => !next[k] || v[k] === next[k]))) next[o] = ''; });
    // autofill single options
    let changed = true;
    while (changed) {
      changed = false;
      for (const o of F) if (!next[o]) { const opts = [...new Set(cat.variants.filter((v) => F.every((k) => k === o || !next[k] || v[k] === next[k])).map((v) => v[o]))]; if (opts.length === 1) { next[o] = opts[0]; changed = true; } }
    }
    if (next.model !== s.model) { next.accessoryIds = []; }
    next.insAmt = ''; next.policyDisc = ''; next.dmPass = ''; if (next.reg === 'T') next.reg = 'I';
    setSaved(null); setS(next);
  };
  const veh = useMemo(() => {
    if (!cat || !F.every((f) => s[f])) return null;
    const m = cat.variants.filter((v) => F.every((f) => v[f] === s[f]));
    return m.length === 1 ? m[0] : null;
  }, [cat, s.model, s.fuelName, s.trans, s.variant]);

  useEffect(() => { if (veh) api(`/accessories?model=${encodeURIComponent(veh.model)}`).then(setAcc); else setAcc([]); }, [veh?.model]);

  // live quote from the server (same engine as the Excel)
  useEffect(() => {
    if (!veh) { setResult(null); return; }
    clearTimeout(tRef.current);
    tRef.current = setTimeout(async () => {
      try {
        const body = buildBody(s, veh);
        setResult(await api('/deals/quote', { method: 'POST', body })); setErr('');
      } catch (e) { setErr(e.message); }
    }, 220);
    return () => clearTimeout(tRef.current);
  }, [veh, s]);

  const sch = veh?.scheme || {};
  const offerAmt = (k) => (sch[k] > 0 ? inr(sch[k]) : 'Not on this model');
  const accSel = new Set(s.accessoryIds);
  const accShown = acc.filter((a) => !accQ || `${a.name} ${a.part_no} ${a.category}`.toLowerCase().includes(accQ.toLowerCase()));
  const accSum = acc.filter((a) => accSel.has(a.id)).reduce((x, a) => x + a.price, 0);

  const save = async () => {
    if (!s.branch) { toast('Pick the branch first – the deal number carries the branch initials'); return; }
    try {
      const d = await api('/deals', { method: 'POST', body: { ...buildBody(s, veh), customer: s.customer, mobile: s.mobile, branch: s.branch, scName: s.scName || user.name, tlName: s.tlName, remarks: s.remarks } });
      setSaved(d); toast(`Saved ${d.deal_no} – ${d.status === 'Approved' ? 'approved' : 'sent to manager for approval'}`);
    } catch (e) { toast(e.message); }
  };
  const info = () => [['Customer', s.customer || '-'], ['Mobile', s.mobile || '-'], ['Sales Consultant', s.scName || user.name], ['Team Leader', s.tlName || '-'], ['Branch', s.branch || '-'],
    ['Date', new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })], ['Model', veh.model], ['Fuel', veh.fuelName],
    ['Variant', veh.variant], ['Registration', { I: 'Individual', C: 'Corporate', B: 'BH Series', T: 'Taxi (T-permit)' }[s.reg]], ['Insurance', s.insInHouse ? 'In-house' : 'Outside']];

  if (!cat) return <p className="hint">{err || 'Loading price list…'}</p>;
  return (
    <>
      <div className="page-h"><div><h1>New deal</h1><p>Enter the total discount – the deal sheet splits it into Hyundai offers, free insurance and cash discount.</p></div>
        <button className="btn" onClick={() => { setS({ ...blank(), branch: user.branch || '' }); setSaved(null); setAccQ(''); }}>Clear</button></div>
      <div className="layout">
        <div>
          <section className="card">
            <div className="card-h"><h2>Customer</h2></div>
            <div className="grid">
              <div className="field"><label>Customer name</label><input className="inp" value={s.customer} onChange={(e) => set({ customer: e.target.value })} /></div>
              <div className="field"><label>Mobile</label><input className="inp" inputMode="tel" value={s.mobile} onChange={(e) => set({ mobile: e.target.value })} /></div>
              <div className="field"><label>Branch</label><select className="inp" value={s.branch} onChange={(e) => set({ branch: e.target.value })}><option value="">Select…</option>{(cat.branchCodes || cat.branches.map((b) => ({ name: b }))).map((b) => <option key={b.name} value={b.name}>{b.name}{b.code ? ` (${b.code})` : ''}</option>)}</select></div>
              <div className="field"><label>Sales consultant</label><input className="inp" value={s.scName} placeholder={user.name} onChange={(e) => set({ scName: e.target.value })} /></div>
              <div className="field"><label>Team leader</label><input className="inp" value={s.tlName} placeholder="Team leader name" onChange={(e) => set({ tlName: e.target.value })} /></div>
            </div>
          </section>

          <section className="card">
            <div className="card-h"><h2>Vehicle</h2><button className="btn sm" onClick={() => set({ model: '', fuelName: '', trans: '', variant: '', accessoryIds: [] })}>Clear</button></div>
            <div className="grid">
              {F.map((f) => <div className="field" key={f}><label>{FL[f]}</label>
                <select className="inp" value={s[f]} onChange={(e) => pick(f, e.target.value)}><option value="">Select {FL[f].toLowerCase()}…</option>{options(f).map((o) => <option key={o}>{o}</option>)}</select></div>)}
            </div>
            {veh && <div className="chips"><span className="chip hl">Ex-showroom <b>{inr(veh.ex)}</b></span><span className="chip">GST <b>{pct(veh.gstr, 0)}</b></span>
              {veh.tcs > 0 && <span className="chip">TCS <b>{inr(veh.tcs)}</b></span>}<span className="chip">Usage <b>{veh.usage}</b></span><span className="chip">Insurance <b>{veh.insurer}</b></span></div>}
          </section>

          <section className="card">
            <div className="card-h"><h2>Hyundai consumer offers</h2><span className="hint">{cat.schemeCfg?.period}</span></div>
            <div className="seg">{OFFERS.map(([k, t, sub]) => <Opt key={k} on={s.offers[k]} disabled={!veh || !(sch[k] > 0)} onClick={() => setOffer({ [k]: !s.offers[k] })} t={t} s={veh ? `${offerAmt(k)} · ${sub}` : sub} />)}</div>
            <div className="lbl">Exchange or scrappage</div>
            <div className="seg">
              <Opt on={!s.offers.exch && !s.offers.scrap} onClick={() => setOffer({ exch: false, scrap: false })} t="No exchange" s="Fresh purchase" />
              <Opt on={s.offers.exch} disabled={!veh || !(sch.exch > 0)} onClick={() => setOffer({ exch: true, scrap: false })} t="Exchange" s={veh ? offerAmt('exch') : '—'} />
              <Opt on={s.offers.scrap} disabled={!veh || !(sch.scrap > 0)} onClick={() => setOffer({ exch: false, scrap: true })} t="Scrappage" s={veh ? offerAmt('scrap') : '—'} />
            </div>
            <div className="lbl">Government / Corporate / Rural – only one applies</div>
            <div className="seg">
              <Opt on={!s.offers.govt && !s.offers.corp && !s.offers.rur} onClick={() => setOffer({ govt: false, corp: false, rur: false })} t="None" s="Not applicable" />
              {[['govt', 'Government'], ['corp', 'Corporate'], ['rur', 'Rural Sambandh']].map(([k, t]) =>
                <Opt key={k} on={s.offers[k]} disabled={!veh || !(sch[k] > 0)} onClick={() => setOffer({ govt: false, corp: false, rur: false, [k]: true })} t={t} s={veh ? offerAmt(k) : '—'} />)}
            </div>
          </section>

          <section className="card">
            <div className="card-h"><h2>Insurance</h2><span className="hint">Zero Dep + PB + EP + RTI + Key + Consumables + Tyre &amp; Rim</span></div>
            <div className="seg">
              <Opt on={s.insInHouse} onClick={() => set({ insInHouse: true })} t="In-house" s="Through dealer" />
              <Opt on={!s.insInHouse} onClick={() => set({ insInHouse: false })} t="Outside" s="Customer's own policy" />
            </div>
            {s.insInHouse && <div className="grid">
              <Money label="Price-list premium (₹)" value={s.insAmt} placeholder={veh ? Math.round(s.reg === 'T' && veh.taxiIns ? veh.taxiIns : veh.ins).toLocaleString('en-IN') : '0'} onChange={(v) => set({ insAmt: v })} />
              {isManager && <div className="field"><label>Policy OD discount % (blank = practice)</label>
                <input className="inp num" inputMode="decimal" value={s.policyDisc} placeholder={veh ? String(Math.round((s.reg === 'T' && veh.taxiPdisc != null ? veh.taxiPdisc : veh.pdisc) * 1000) / 10) : ''} onChange={(e) => set({ policyDisc: e.target.value.replace(/[^0-9.]/g, '') })} /></div>}
            </div>}
            {result?.insurance && s.insInHouse && <div className="chips">
              <span className="chip">Policy at {pct(result.insurance.askedDisc)} <b>{inr(result.insurance.policyAtAsked)}</b></span>
              <span className="chip ok">Free-insurance room <b>{inr(result.insurance.benefit)}</b></span>
              {isManager && result.insurance.payout !== undefined && <span className="chip">Payout {pct(result.insurance.payoutPct)} (outside deal) <b>{inr(result.insurance.payout)}</b></span>}
            </div>}
          </section>

          <section className="card">
            <div className="card-h"><h2>Registration (RTO)</h2><span className="hint">On Hyundai stated ex-showroom · incl. regn, HSRP &amp; Fastag</span></div>
            <div className="seg">
              <Opt on={s.reg === 'I'} onClick={() => set({ reg: 'I', insAmt: '', policyDisc: '' })} t="Individual" s={veh ? inr(veh.rtoi) : '—'} />
              <Opt on={s.reg === 'C'} disabled={veh && !veh.rtoc} onClick={() => set({ reg: 'C' })} t="Corporate" s={veh?.rtoc ? inr(veh.rtoc) : 'n/a'} />
              <Opt on={s.reg === 'B'} disabled={veh && !veh.bh} onClick={() => set({ reg: 'B' })} t="BH Series" s={veh?.bh ? `${inr(veh.bh)} (2 yr)` : 'n/a'} />
              {veh?.taxiAllowed && veh.usage !== 'Taxi' && <Opt on={s.reg === 'T'} onClick={() => set({ reg: 'T', ew: false, sot: false, insAmt: '', policyDisc: '' })} t="Taxi (T-permit)"
                s={`${inr(veh.taxiRto)} + fitment ${inr(veh.taxiFit)}`} />}
            </div>
          </section>

          <section className="card">
            <div className="card-h"><h2>Value packages &amp; extras</h2></div>
            <div className="seg">
              <Opt on={s.ew && s.reg !== 'T'} disabled={(veh && !veh.ew) || s.reg === 'T'} onClick={() => set({ ew: !s.ew })} t="Extended warranty" s={veh ? (veh.ew ? `${inr(veh.ew)} · ${veh.ewPlan}` : 'Not offered') : '—'} />
              <Opt on={s.sot && s.reg !== 'T'} disabled={(veh && !veh.sot) || s.reg === 'T'} onClick={() => set({ sot: !s.sot })} t="Shield of Trust" s={veh ? (veh.sot ? inr(veh.sot) : 'Not offered') : '—'} />
              <Opt on={s.rmk} disabled={veh && !veh.rmk} onClick={() => set({ rmk: !s.rmk })} t="RMK" s={veh ? inr(veh.rmk) : '—'} />
              <Opt on={s.kit} disabled={veh && !veh.kit} onClick={() => set({ kit: !s.kit })} t="Basic accessory kit" s={veh ? inr(veh.kit) : '—'} />
            </div>
            <div className="grid">
              <Money label="GPS (₹)" value={s.gps} onChange={(v) => set({ gps: v })} />
              <Money label="3M coating (₹)" value={s.m3} onChange={(v) => set({ m3: v })} />
              <Money label="Other accessories (₹)" value={s.otherAcc} onChange={(v) => set({ otherAcc: v })} />
            </div>
          </section>

          <section className="card">
            <div className="card-h"><h2>Accessories</h2><span className="hint">{acc.length ? `${acc.length} items for ${veh.model}` : ''}</span></div>
            <div className="accbox">
              <div className="acctools"><input className="inp" placeholder="Search accessory or part number" value={accQ} onChange={(e) => setAccQ(e.target.value)} />
                <span className="chip">Selected <b>{accSel.size}</b> · <b>{inr(accSum)}</b></span></div>
              <div className="acclist">
                {!veh ? <p className="hint" style={{ padding: 16 }}>Select a vehicle to see its accessories.</p> :
                  accShown.map((a, i) => <div key={a.id}>
                    {(i === 0 || accShown[i - 1].category !== a.category) && <div className="acccat">{a.category}</div>}
                    <label className="accrow"><input type="checkbox" checked={accSel.has(a.id)} onChange={() => {
                      const n = new Set(accSel); n.has(a.id) ? n.delete(a.id) : n.add(a.id); set({ accessoryIds: [...n] });
                    }} /><span>{a.name}<small>{a.part_no}{a.applicable && a.applicable !== 'All' ? ` · ${a.applicable}` : ''}</small></span><span className="num">{inr(a.price)}</span></label>
                  </div>)}
              </div>
            </div>
          </section>

          <section className="card">
            <div className="card-h"><h2>Finance</h2></div>
            <div className="seg">
              {[['cash', 'Cash'], ['in', 'In-house finance'], ['out', 'Outside finance']].map(([k, t]) => <Opt key={k} on={s.finType === k} onClick={() => set({ finType: k })} t={t} s={k === 'in' ? 'Through dealer' : k === 'out' ? "Customer's bank" : 'No loan'} />)}
            </div>
            {s.finType === 'in' && <div className="grid"><Money label="Loan amount (₹)" value={s.finAmt} onChange={(v) => set({ finAmt: v })} /></div>}
          </section>

          <section className="card">
            <div className="card-h"><h2>Discount</h2><span className="hint">Total discount to customer, including Hyundai offers</span></div>
            <div className="grid">
              <Money label="Total discount (₹)" value={s.discount} onChange={(v) => set({ discount: v })} />
              {isManager && <Money label="DM to pass (₹, pre-GST) – blank = price list" value={s.dmPass} placeholder={veh ? Math.round(veh.dmv).toLocaleString('en-IN') : '0'} onChange={(v) => set({ dmPass: v })} />}
            </div>
            <div className="field"><label>Remarks</label><textarea className="inp" rows={2} value={s.remarks} onChange={(e) => set({ remarks: e.target.value })} /></div>
          </section>
        </div>

        <aside className="summary" aria-label="Deal sheet">
          <div className="sum-h"><h2>Deal sheet</h2><div className="veh">{veh ? `${veh.model} · ${veh.fuelName} · ${veh.variant}` : 'No vehicle selected'}</div></div>
          {err && <div className="err" style={{ padding: '8px 18px' }}>{err}</div>}
          <DealSheet r={result} internal={isManager} />
          <div className="actions">
            <button className="btn primary" disabled={!result || !!saved} onClick={save}>{saved ? `Saved ${saved.deal_no}` : 'Save deal'}</button>
            <button className="btn" disabled={!result} onClick={() => dealPdf({ r: result, info: info(), dealNo: saved?.deal_no, internal: false })}>Customer PDF</button>
            {isManager && <button className="btn wide" disabled={!result} onClick={() => dealPdf({ r: result, info: info(), dealNo: saved?.deal_no, internal: true })}>PDF with office section</button>}
          </div>
        </aside>
      </div>
    </>
  );
}

function buildBody(s, veh) {
  return {
    variantId: veh.id, reg: s.reg, insInHouse: s.insInHouse, insAmt: s.insAmt === '' ? undefined : s.insAmt,
    policyDisc: s.policyDisc === '' ? undefined : parseNum(s.policyDisc) / 100, offers: s.offers, ew: s.ew, sot: s.sot, rmk: s.rmk, kit: s.kit,
    gps: s.gps || 0, m3: s.m3 || 0, otherAcc: s.otherAcc || 0, finAmt: s.finType === 'in' ? s.finAmt || 0 : 0, discount: s.discount || 0,
    dmPass: s.dmPass === '' ? undefined : s.dmPass, accessoryIds: s.accessoryIds,
  };
}
