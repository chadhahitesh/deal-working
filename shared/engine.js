/**
 * KHG pricing & deal engine – one source of truth for server and browser.
 * Ported 1:1 from the KHG_Price_List_Calculator.xlsx formulas (Price List, Deal Register, Deal Calculator).
 *
 *   priceVariant(variant, data, opts)  -> full on-road price row (insurance, RTO, EW, margins, kitty)
 *   dealCalc(priced, inputs, data)     -> deal sheet in KHG format (Particulars / Discount / Net price)
 *
 * `data` = { rates, ewPrices, schemes (array), schemeCfg }
 */

export const HIGHEST = 'Highest of all insurers';
export const FUEL_NAMES = { P: 'Petrol', D: 'Diesel', C: 'CNG', E: 'Electric' };

/** Excel-style ROUND (half away from zero, tolerant to binary noise). */
export function xround(x, d = 0) {
  if (x === null || x === undefined || Number.isNaN(x)) return 0;
  const f = 10 ** d;
  return (Math.sign(x) * Math.round(Math.abs(x) * f + 1e-7)) / f;
}

const num = (x, dflt = 0) => (typeof x === 'number' && isFinite(x) ? x : dflt);

export function ccSlab(rates, fuel, cc) {
  const s = rates.slabs;
  if (fuel === 'E') return s.find((x) => x.name === 'Electric') || s[3];
  if (cc <= s[0].upto) return s[0];
  if (cc <= s[1].upto) return s[1];
  return s[2];
}

/** Insurer whose premium for the SAME pack (+BP on EVs) is highest for this model. */
export function topInsurer(rates, model) {
  const row = rates.addon[model];
  if (!row) return '';
  let best = -1, who = '';
  for (const ic of rates.insurers) {
    const a = row[ic];
    if (typeof a !== 'number') continue;
    const bp = rates.includeBP === 'Yes' ? num(rates.bp?.[model]?.[ic]) : 0;
    if (a + bp > best + 1e-12) { best = a + bp; who = ic; }
  }
  return who;
}

export function pickInsurer(rates, model, override) {
  if (override) return override;
  if (rates.insurer === HIGHEST) return topInsurer(rates, model) || rates.insurers[0];
  return rates.insurer;
}

export function category(rates, v, gstr) {
  if (v.usage === 'Taxi') return 'Tourist / Taxi';
  if (v.fuel === 'E') return 'Electric';
  return num(gstr) >= 0.4 ? 'Big car (GST 40%)' : 'Small car (GST 18%)';
}

export function schemeFor(data, key) {
  return (data.schemes || []).find((s) => s.key === key) || null;
}

/**
 * Full price-list row for one variant.
 * opts: { insurer, odDisc, zone, ewType, ewSlab, ewPlan }
 */
export function taxiAllowed(v, rates) {
  return v.usage === 'Taxi' || num(rates.perModel?.[v.model]?.taxiFit) > 0;
}

export function priceVariant(v, data, opts = {}) {
  const R = data.rates;
  const taxi = opts.usage ? opts.usage === 'Taxi' && taxiAllowed(v, R) : v.usage === 'Taxi';
  const ex = num(v.ex);
  const gstr = v.dpc + v.dm > 0 ? xround(ex / (v.dpc + v.dm) - 1, 2) : null;
  const tcs = ex > R.tcsTh ? ex * R.tcsR : 0;
  const pslab = ex > R.s2 ? 2 : ex > R.s1 ? 1 : 0;
  const slab = ccSlab(R, v.fuel, v.cc);
  const ic = pickInsurer(R, v.model, opts.insurer);
  const zone = opts.zone || R.zone;
  const pv = (k) => (taxi ? R.covers[k].taxi : R.covers[k].priv);

  const idv = xround(ex * (1 - R.dep));
  const odr = taxi ? slab.odTaxi : zone === 'A' ? slab.odA : slab.odB;
  const odt = xround(idv * odr);
  const mrow = R.maxDisc[taxi ? 'Taxi' : `${v.model}|${v.fuel}`];
  const maxd = mrow && typeof mrow[ic] === 'number' ? mrow[ic] : 1;
  const want = opts.odDisc ?? num(R.perModel[v.model]?.disc);
  const disc = Math.min(want, maxd);
  const od = xround(odt * (1 - disc));
  const cngl = v.fuel === 'C' ? pv('cngOd') : 0;
  const cngod = xround(od * cngl);
  const addRow = R.addon[v.model];
  const addr = taxi ? R.taxiAdd : addRow && typeof addRow[ic] === 'number' ? addRow[ic] : slab.defAdd;
  const bpr = v.fuel === 'E' && R.includeBP === 'Yes' ? num(R.bp?.[v.model]?.[ic]) : 0;
  const bp = xround(idv * bpr);
  const add = xround(idv * addr + (taxi ? 0 : R.addFixed)) + bp;
  const tp = (taxi ? slab.tp1Taxi : slab.tp3) + (v.fuel === 'C' ? pv('cngTp') : 0);
  const cpaOn = R.includeCPA === 'Yes';
  const pa = taxi
    ? (cpaOn ? R.covers.cpa.taxi : 0) + R.covers.paSeat.taxi + R.covers.paDriver.taxi + R.covers.llDriver.taxi
    : (cpaOn ? num(R.cpaByInsurer[ic], R.covers.cpa.priv) : 0) + R.covers.paSeat.priv * num(v.seats, 5) + R.covers.paDriver.priv + R.covers.llDriver.priv;
  const premium = (odv) => {
    const net = odv + xround(odv * cngl) + add + tp + pa;
    return net + xround(net * R.gstIns);
  };
  const ins = premium(od);

  const rt = R.rto[v.fuel];
  const rtoi = taxi ? R.taxiReg : xround(ex * rt.ind[pslab] * (1 + R.cess)) + R.fix;
  const rtoc = taxi ? null : xround(ex * rt.corp[pslab] * (1 + R.cess)) + R.fix;
  const bhtax = (v.dpc + v.dm) * rt.bh[pslab];
  const bh = taxi || v.fuel === 'E' ? null : xround(bhtax * R.bhMult * 2 / 15 + bhtax * R.bhSafe) + R.fix;

  const ewType = opts.ewType || R.ew.type, ewSlab = opts.ewSlab || R.ew.slab, ewPlan = opts.ewPlan || R.ew.plan;
  const ewRow = data.ewPrices?.[`${ewType}|${ewSlab}|${v.ewGroup}|${v.ewFt}`];
  const ew = taxi ? 0 : ewRow && typeof ewRow[ewPlan] === 'number' ? xround(ewRow[ewPlan] * (1 + R.gstIns)) : 0;
  const ewc = xround((ew / (1 + R.gstIns)) * num(R.ew.comm));
  const sot = taxi ? 0 : num(v.sot);
  const sotc = xround((sot / (1 + R.gstIns)) * num(R.sotComm));
  const fit = taxi ? num(R.perModel[v.model]?.taxiFit) : 0;
  const rmk = num(v.rmk);

  // policy as we actually issue it (practice discount) and payout
  const icat = category(R, { ...v, usage: taxi ? 'Taxi' : 'Private' }, gstr);
  const cat = R.categories[icat] || { disc: 0, comm: 0 };
  const pdisc = taxi || cat.disc === 'max' ? maxd : num(cat.disc);
  const pod = xround(odt * (1 - pdisc));
  const pins = premium(pod);
  const ihead = Math.max(0, ins - pins);
  const comm = num(cat.comm);
  const icomm = xround((pod + xround(pod * cngl) + add) * comm);
  const dm = num(v.dm);
  const tmar = dm + ewc + sotc + icomm;

  const sch = schemeFor(data, v.schemeKey);
  const cashoff = sch ? sch.cash + (data.schemeCfg?.includeDiwali === 'Yes' ? sch.diw : 0) : 0;
  const hsup = sch ? xround((cashoff / (1 + sch.gst)) * data.schemeCfg.share) : 0;
  const maxdis = gstr === null ? null : ihead + xround((1 + gstr) * (tmar - icomm + hsup));

  const base = ex + tcs + ins + ew + sot + rmk + fit;
  return {
    ...v, usage: taxi ? 'Taxi' : 'Private', taxiAllowed: taxiAllowed(v, R), fuelName: FUEL_NAMES[v.fuel], taxi, gstr, gstAmt: gstr === null ? null : xround(ex - (v.dpc + v.dm)), tcs, pslab: pslab + 1,
    ccSlab: slab.name, insurer: ic, idv, odr, odt, maxd, disc, od, cngl, cngod, addr, bp, add, tp, pa, tppa: tp + pa, ins,
    rtoi, rtoc, bh, ewPlan: taxi ? '–' : `${ewType} S${ewSlab} ${ewPlan}`, ew, ewc, sot, sotc, rmk, fit,
    icat, pdisc, comm, pod, pins, ihead, icomm, dmv: dm, tmar, scheme: sch, cashoff, hsup, maxdis,
    onroadInd: base + rtoi, onroadCorp: taxi ? null : base + rtoc,
  };
}

/** policy premium for any OD amount on a priced row */
export function premiumFor(p, odv, gstIns) {
  const net = odv + xround(odv * p.cngl) + p.add + p.tppa;
  return net + xround(net * gstIns);
}

/**
 * Deal in KHG format.
 * inputs: { reg: 'I'|'C'|'B', insInHouse, insAmt?, policyDisc?, offers:{cash,diw,exch,scrap,upg,govt,corp,rur},
 *           ew, sot, rmk, kit, gps, m3, accessories:[{price,margin}], otherAcc, finAmt, dmPass?, discount }
 */
export function dealCalc(p, inp, data) {
  const R = data.rates, C = data.schemeCfg;
  const g = num(p.gstr), G1 = 1 + g;
  const inhouse = inp.insInHouse !== false;
  const ins = inhouse ? num(inp.insAmt, p.ins) : 0;
  const reg = inp.reg === 'C' ? num(p.rtoc) : inp.reg === 'B' ? num(p.bh) : p.rtoi;
  const items = inp.accessories || [];
  const accAmt = items.reduce((a, x) => a + num(x.price), 0), accMargin = items.reduce((a, x) => a + num(x.margin), 0);
  const ewOn = inp.ew !== false && p.ew > 0, sotOn = inp.sot !== false && p.sot > 0, rmkOn = inp.rmk !== false && p.rmk > 0, kitOn = !!inp.kit && p.kit > 0;
  const gps = num(inp.gps), m3 = num(inp.m3), other = num(inp.otherAcc);

  // Hyundai offers (customer amounts incl GST) – passed 100% on the invoice
  const sch = p.scheme || {};
  const o = inp.offers || {};
  const OFF = [
    ['HMIL Scheme', 'cash', o.cash !== false ? num(sch.cash) : 0, C.share],
    ['Festival Bonus', 'diw', o.diw ? num(sch.diw) : 0, C.share],
    ['Exchange', 'exch', o.exch && !o.scrap ? num(sch.exch) : 0, C.share2],
    ['Scrappage', 'exch', o.scrap ? num(sch.scrap) : 0, C.share2],
    ['Upgrade', 'exch', o.upg ? num(sch.upg) : 0, C.share2],
    ['Government', 'corp', o.govt ? num(sch.govt) : 0, C.share2],
    ['Corporate', 'corp', o.corp ? num(sch.corp) : 0, C.share2],
    ['Rural Sambandh', 'corp', o.rur ? num(sch.rur) : 0, C.rshare],
  ].filter((x) => x[2] > 0);
  const stot = OFF.reduce((a, x) => a + x[2], 0);
  const hsup = xround(OFF.reduce((a, x) => a + x[2] * x[3], 0) / G1);
  const dShare = xround(stot / G1 - hsup);

  // insurance at practice (or requested) OD discount
  const pd = inp.policyDisc ?? p.pdisc;
  const pod1 = xround(p.odt * (1 - pd)), prem1 = premiumFor(p, pod1, R.gstIns);
  const save = inhouse ? Math.max(0, ins - prem1) : 0;

  // kitty: DM first, then other margins; insurance payout stays OUT of the deal
  let need = dShare;
  const take = (v) => { v = xround(v); const t = Math.min(Math.max(v, 0), need); need -= t; return v - t; };
  const ewc = ewOn ? p.ewc : 0, sotc = sotOn ? p.sotc : 0;
  const kitM = kitOn ? xround((p.kit / 1.18) * num(R.kitPct)) : 0, othM = xround((other / 1.18) * num(R.otherAccPct));
  const finM = xround(num(inp.finAmt) * num(R.financePct));
  const dmAvail = inp.dmPass === undefined || inp.dmPass === null ? xround(p.dmv) : num(inp.dmPass);
  const dmNet = take(dmAvail);
  const needAfterDm = need;                              // dealer share left once DM has covered what it can (kitty sheet has no retail)
  const M = [['EW commission', ewc], ['SOT commission', sotc], ['Basic kit margin', kitM], ['Accessories margin', accMargin],
             ['Other accessories margin', othM], ['Finance payout', finM]].map(([l, v]) => [l, v, take(v)]);
  const uncovered = need;
  const kittyLines = [...OFF.map((x) => [`Hyundai ${x[0]}`, x[2]])];
  if (inhouse) kittyLines.push([`Insurance (policy at ${Math.round(pd * 1000) / 10}% OD discount)`, save]);
  kittyLines.push(['DM x (1 + GST)', xround(dmNet * G1)]);
  M.forEach(([l, v, n]) => { if (v) kittyLines.push([`${l} x (1 + GST)`, xround(n * G1)]); });
  if (uncovered > 0) kittyLines.push(['Dealer share of offers (not covered)', -xround(uncovered * G1)]);
  const kitty = kittyLines.reduce((a, x) => a + x[1], 0);
  // kitty sheet: DM + GST + insurance difference (price-list premium vs policy at practice discount) + Hyundai cash and festival discount
  const gstOf = (n) => xround(n * G1) - n;
  const offAmt = (label) => OFF.filter((x) => x[0] === label).reduce((a, x) => a + x[2], 0);
  const cashOff = offAmt('HMIL Scheme'), festOff = offAmt('Festival Bonus');
  const kittySheet = {
    dm: dmNet, dmGst: gstOf(dmNet),
    insListPremium: ins, insPolicyPremium: inhouse ? prem1 : 0, insDiff: save, insDiscPct: pd,
    uncovered: needAfterDm > 0 ? xround(needAfterDm * G1) : 0,
    cash: cashOff, festival: festOff, otherOffers: stot - cashOff - festOff,
  };
  // gross view for the Max kitty report: full DM + its GST, less the dealer's share of the offers incl. GST (always shown, not only when DM falls short)
  kittySheet.dmFull = xround(dmAvail); kittySheet.dmFullGst = gstOf(kittySheet.dmFull);
  kittySheet.dealerShareGst = kittySheet.dmFull + kittySheet.dmFullGst - (kittySheet.dm + kittySheet.dmGst - kittySheet.uncovered);
  kittySheet.total = xround(kittySheet.dm + kittySheet.dmGst + kittySheet.insDiff - kittySheet.uncovered + kittySheet.cash + kittySheet.festival + kittySheet.otherOffers);

  // routing the actual discount: offers on invoice, then insurance, then ex-showroom
  const given = xround(num(inp.discount));
  const pass = inhouse ? Math.min(save, Math.max(0, given - stot)) : 0;
  let deff = pd;
  if (inhouse && pass < save) deff = Math.max(0, xround(1 - ((ins - pass) / (1 + R.gstIns) - p.add - p.tppa) / (1 + p.cngl) / p.odt, 3));
  const pod = xround(p.odt * (1 - deff));
  const cins = inhouse ? (pass < save ? ins - pass : premiumFor(p, pod, R.gstIns)) : 0;
  const icomm = inhouse ? xround((pod + xround(pod * p.cngl) + p.add) * p.comm) : 0;
  const xd = Math.max(0, given - pass), xpre = xd / G1, inv = p.ex - xd;
  const tcsList = xround(p.tcs), tcs2 = inv > R.tcsTh ? xround(inv * R.tcsR) : 0;
  const tcsSave = tcsList - tcs2;                        // RTO stays on the company-stated ex-showroom
  const margin = xround(xround(p.dmv) - (xpre - hsup) + ewc + sotc + kitM + accMargin + othM + finM);

  const accTot = (kitOn ? p.kit : 0) + accAmt + other;
  const PART = [['Ex showroom Price', p.ex], ['Insurance', ins], ['TCS', tcsList], ['RTO', reg], ['RMK', rmkOn ? p.rmk : 0], ['GPS', gps],
                ['Extended warranty', ewOn ? p.ew : 0], ['SOT', sotOn ? p.sot : 0], ['3M', m3], ['Accessories', accTot]];
  if (p.fit) PART.push(['Taxi fitment', p.fit]);
  const total = PART.reduce((a, x) => a + x[1], 0);
  const grp = (k) => OFF.filter((x) => x[1] === k).reduce((a, x) => a + x[2], 0);
  const DISC = [['HMIL Scheme', grp('cash')], ['Cash Discount', Math.max(0, given - stot - pass)], ['Corporate / Govt / Rural Discount', grp('corp')],
                ['Festival Bonus (Diwali)', grp('diw')], ['Exchange / Scrappage / Upgrade', grp('exch')], ['Free Insurance', pass],
                ['TCS saving on discounted invoice', tcsSave]];
  const totalDiscount = DISC.reduce((a, x) => a + x[1], 0);
  const net = total - totalDiscount;

  const flags = [];
  if (stot > 0 && given < stot) flags.push('Discount is below the Hyundai offers – the offers must be shown on the invoice.');
  if (o.exch && o.scrap) flags.push('Exchange OR scrappage, not both (scrappage counted).');
  if (o.upg && !o.exch && !o.scrap) flags.push('Upgrade bonus needs exchange of a listed family.');
  if (inhouse && pass < save) flags.push(`Issue the policy at ${(deff * 100).toFixed(1)}% OD discount (not ${Math.round(pd * 100)}%).`);
  if (o.diw && C.festivalNote) flags.push(C.festivalNote);
  if (o.rur) flags.push('Rural Sambandh: RSO outlet sale + category documents.');
  if (inp.dmPass != null && num(inp.dmPass) > p.dmv) flags.push('DM entered is more than price-list DM – MD approval needed.');
  const target = num(R.dealTarget, 5000);
  const decision = stot > 0 && given < stot ? 'FIX' : margin < 0 ? 'REJECT' : margin < target ? 'REVIEW' : 'APPROVE';

  return {
    PART, actInsurance: inhouse ? cins : null, total, DISC, totalDiscount, net,
    offers: OFF.map((x) => ({ label: x[0], amount: x[2] })), stot, hsup, dShare,
    insurance: { listPremium: ins, askedDisc: pd, policyAtAsked: prem1, benefit: save, passed: pass, issueDisc: deff, customerPays: cins, payout: icomm, payoutPct: p.comm },
    kittyLines, kitty, given, balance: kitty - given,
    exShowroomDiscount: xd, exShowroomDiscountPreGst: xpre, invoice: inv, tcsSave,
    kittySheet, margin, insurancePayout: icomm, totalEarning: margin + icomm, decision, flags,
  };
}
