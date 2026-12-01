/* Smoke test against a running server: node test/api.test.mjs  (BASE=http://localhost:4000) */
const BASE = process.env.BASE || 'http://localhost:4000';
let bad = 0;
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) bad++; };
const call = async (path, { token, method = 'GET', body } = {}) => {
  const r = await fetch(BASE + '/api' + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, data: await r.json().catch(() => null) };
};
const login = async (u, p) => (await call('/auth/login', { method: 'POST', body: { username: u, password: p } })).data?.token;
const admin = await login('admin', process.env.ADMIN_PASSWORD || 'ChangeMe@123');
ok(!!admin, 'admin login');
ok((await call('/catalog')).status === 401, 'catalog needs sign-in');
const cat = (await call('/catalog', { token: admin })).data;
ok(cat.variants.length > 200, `catalog has ${cat.variants.length} variants`);
const venue = cat.variants.find((v) => v.model === 'New Venue' && v.variant === '1.2 Kappa MT HX5+' && v.fuel === 'P');
const q = (await call('/deals/quote', { token: admin, method: 'POST', body: { variantId: venue.id, policyDisc: 0.85, discount: 70000, ew: true } })).data;
ok(q.net === 1133560 && q.margin === 12958 && q.insurancePayout === 8751, `Venue deal matches Excel (net ${q.net}, margin ${q.margin}, payout ${q.insurancePayout})`);
const ks = q.kittySheet; ok(ks && ks.total === ks.dm + ks.dmGst + ks.insDiff - ks.uncovered + ks.cash + ks.festival + ks.otherOffers && ks.retail === undefined, `kitty sheet total = DM + GST + insurance diff + cash + festival (${ks?.total})`);
const kr = (await call('/kitty-report', { token: admin })).data.rows;
ok(kr.length > 200 && kr.every((x) => x.totalWithPayout === x.kitty + x.payout && x.kitty === x.dm + x.dmGst - x.dealerShare + x.insDiff + x.cash + x.festival + x.otherOffers), 'max kitty = DM + GST − dealer share (incl. GST) + insurance diff + offers; total adds payout');
// sales consultant cannot see margins or change policy discount
const unique = `sc_test_${Date.now()}`;
await call('/admin/users', { token: admin, method: 'POST', body: { name: 'Test SC', username: unique, password: 'Test@12345', role: 'sc', branch: 'Chinchwad' } });
const sc = await login(unique, 'Test@12345');
const qs = (await call('/deals/quote', { token: sc, method: 'POST', body: { variantId: venue.id, policyDisc: 0.85, discount: 70000 } })).data;
ok(qs.margin === undefined && qs.kittyLines === undefined && qs.kittySheet === undefined, 'SC quote hides margin & kitty build-up');
ok(qs.insurance.askedDisc === venue.pdisc || qs.insurance.askedDisc === 0.8, 'SC cannot override policy discount');
ok((await call('/admin/settings/rates', { token: sc })).status === 403, 'SC blocked from admin');
const pl = (await call('/pricelist', { token: sc })).data;
ok(pl[0].dm === undefined && pl[0].maxdis === undefined, 'SC price list hides DM / max discount');
// save -> pending (loss) -> manager approve -> book
const creta = cat.variants.find((v) => v.model === 'New Creta' && v.variant === '1.5 S (O) iVT');
const saved = (await call('/deals', { token: sc, method: 'POST', body: { variantId: creta.id, offers: { cash: true, diw: true }, discount: 155000, customer: 'API test' } })).data;
ok(saved.status === 'Pending', `loss deal goes to approval (${saved.deal_no})`);
ok((await call(`/deals/${saved.id}/status`, { token: sc, method: 'PATCH', body: { status: 'Approved' } })).status === 403, 'SC cannot approve');
ok((await call(`/deals/${saved.id}/status`, { token: admin, method: 'PATCH', body: { status: 'Approved', remarks: 'ok' } })).status === 200, 'manager approves');
ok((await call(`/deals/${saved.id}/status`, { token: sc, method: 'PATCH', body: { status: 'Booked' } })).status === 200, 'SC marks booked');
ok((await call(`/deals/${saved.id}/status`, { token: sc, method: 'PATCH', body: { status: 'Pending' } })).status === 400, 'invalid status move rejected');
// rates change flows into prices
const rates = (await call('/admin/settings/rates', { token: admin })).data.value;
const old = rates.rto.P.ind[0]; rates.rto.P.ind[0] = 0.12;
await call('/admin/settings/rates', { token: admin, method: 'PUT', body: { value: rates } });
const q2 = (await call('/deals/quote', { token: admin, method: 'POST', body: { variantId: venue.id, discount: 0 } })).data;
ok(q2.PART[3][1] === Math.round(999900 * 0.12 * 1.02) + 3120, `RTO follows rate change (${q2.PART[3][1]})`);
rates.rto.P.ind[0] = old; await call('/admin/settings/rates', { token: admin, method: 'PUT', body: { value: rates } });
// booking -> billing -> payments -> location-wise profitability
const bill = `/billing/deal/${saved.id}`;
const m = new Date().toISOString().slice(0, 7), day = `${m}-15`;
ok((await call(bill, { token: sc, method: 'PUT', body: { chassis_no: 'MALTEST' } })).status === 200, 'SC creates billing for own booked deal');
ok((await call(bill, { token: sc, method: 'PUT', body: { invoice_no: 'INV-T1' } })).status === 400, 'invoice no needs an invoice date');
ok((await call(bill, { token: admin, method: 'PUT', body: { invoice_no: `INV-${Date.now()}`, invoice_date: day, other_income: 1000, other_expense: 400 } })).status === 200, 'manager invoices the deal');
ok((await call(`${bill}/payments`, { token: sc, method: 'POST', body: { paid_on: day, amount: 50000, mode: 'UPI', reference: 'UTR1' } })).status === 201, 'payment added');
ok((await call(`${bill}/payments`, { token: sc, method: 'POST', body: { paid_on: day, amount: -5, mode: 'UPI' } })).status === 400, 'bad payment rejected');
const bd = (await call(bill, { token: sc })).data;
ok(bd.received === 50000 && bd.pay_status === 'Part paid' && bd.balance === bd.receivable - 50000, 'part payment tracked');
ok(bd.deal.margin === undefined && bd.billing.other_income === undefined, 'SC billing view hides margin and actuals');
const rep = (await call(`/billing/report?month=${m}`, { token: admin })).data;
const sumP = rep.branches.reduce((a, b) => a + b.profit, 0);
ok(rep.total.units >= 1 && Math.abs(sumP - rep.total.profit) < 1, `profitability report: ${rep.total.units} car(s), profit ${rep.total.profit}`);
ok((await call(`/billing/report?month=${m}`, { token: sc })).status === 403, 'SC blocked from profitability report');
console.log(bad ?`${bad} FAILED` : 'all passed'); process.exit(bad ? 1 : 0);
