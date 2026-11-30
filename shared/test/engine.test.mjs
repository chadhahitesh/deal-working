import { readFileSync } from 'node:fs';
import { priceVariant, dealCalc } from '../engine.js';
const seed = JSON.parse(readFileSync(new URL('../../server/seed/seed.json', import.meta.url)));
const exp = JSON.parse(readFileSync(new URL('../../tools/expected_pricelist.json', import.meta.url)));
const data = { rates: seed.rates, ewPrices: seed.ewPrices, schemes: seed.schemes, schemeCfg: seed.schemeCfg };
const F = { Insurer: 'insurer', 'INSURANCE (zone selected)': 'ins', 'RTO Individual': 'rtoi', 'RTO Corporate': 'rtoc', 'BH passing RTO 2 yr': 'bh',
  'Ext Warranty (incl GST)': 'ew', 'ON-ROAD INDIVIDUAL': 'onroadInd', 'ON-ROAD CORPORATE': 'onroadCorp', 'Insurance commission': 'icomm',
  'MAX DISCOUNT AT ZERO MARGIN (excl. insurance payout)': 'maxdis', 'Policy premium as issued (incl GST)': 'pins', 'GST rate on car': 'gstr' };
let bad = 0, n = 0;
seed.variants.forEach((v, i) => {
  const p = priceVariant(v, data); const e = exp[i];
  if (e.Model !== v.model || e.Variant !== v.variant) { console.log('order mismatch', i); bad++; return; }
  for (const [k, f] of Object.entries(F)) {
    n++;
    const a = p[f], b = e[k];
    const ok = (b === null || b === '' || b === undefined) ? (a === null || a === 0 || a === '' || a === undefined) : typeof b === 'number' ? Math.abs(a - b) < 0.6 : a === b;
    if (!ok) { bad++; if (bad < 15) console.log(v.model, v.variant, k, 'engine', a, 'excel', b); }
  }
});
console.log(`price list: ${n} checks, ${bad} mismatches`);
const find = (m, va, f) => seed.variants.find((x) => x.model === m && x.variant === va && x.fuel === f);
const ok = (lab, a, b) => { const g = Math.abs(a - b) < 1.5; if (!g) bad++; console.log((g ? 'OK  ' : 'BAD ') + lab, a, b); };
let p = priceVariant(find('New Venue', '1.2 Kappa MT HX5+', 'P'), data);
let d = dealCalc(p, { reg: 'I', policyDisc: 0.85, offers: {}, discount: 70000 }, data);
ok('venue net', d.net, 1133560); ok('venue margin', d.margin, 12958); ok('venue payout', d.insurancePayout, 8751); ok('venue kitty', d.kitty, 85290);
p = priceVariant(find('New Creta', '1.5 S (O) iVT', 'P'), data);
d = dealCalc(p, { reg: 'I', offers: { cash: true, diw: true }, ew: false, discount: 155000 }, data);
ok('creta net', d.net, 1730277); ok('creta margin', d.margin, -20486); ok('creta payout', d.insurancePayout, 49622); ok('creta free ins', d.DISC[5][1], 5762); ok('creta cash disc', d.DISC[1][1], 109238);
console.log(d.decision, d.flags);
process.exit(bad ? 1 : 0);
