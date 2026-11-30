/*
 * Hosted mode: the same API as server/, answered in the browser.
 * Pricing uses shared/engine.js with the KHG seed data; deals, rate changes,
 * offers, variant edits and roles live in the artifact's shared `db`.
 */
import * as XLSX from 'xlsx';
import seed from '../../../server/seed/seed.json';
import { priceVariant, dealCalc } from '../../../shared/engine.js';
import { BRANCHES as BR, BRANCH_NAMES, dealPrefix, dealNumber } from '../../../shared/branches.js';

let cap = null;          // { db, user, downloads }
let me = null;           // { id, name, role, branch }
let cache = null;
const BRANCHES = BRANCH_NAMES;
const clone = (x) => JSON.parse(JSON.stringify(x));
const err = (status, message) => Object.assign(new Error(message), { status });

async function getCaps() {
  if (cap) return cap;
  const use = (n) => (window.claude?.use ? window.claude.use(n).catch(() => null) : Promise.resolve(null));
  const [db, user, downloads] = await Promise.all([use('db'), use('user'), use('downloads')]);
  cap = { db, user, downloads };
  return cap;
}
const docGet = async (path) => {
  const { db } = await getCaps(); if (!db) return null;
  try { const s = await db.doc(path).get(); return s.exists ? s.data() : null; } catch { return null; }
};
const docSet = async (path, body) => {
  const { db } = await getCaps(); if (!db) throw err(400, 'Saving needs the hosted app to be opened from claude.ai while signed in');
  try { await db.doc(path).set(body); } catch (e) {
    if (e?.code === 'invalid_argument') throw err(403, 'You do not have permission to change this');
    if (e?.code === 'quota_exceeded') throw err(400, 'Storage is full – delete old deals or ask the admin');
    throw err(500, e?.message || 'Could not save');
  }
};

/* ---------- identity & roles ---------- */
export async function whoAmI() {
  if (me) return me;
  const { user } = await getCaps();
  if (!user) { me = { id: 'local', name: 'Guest', role: 'admin', branch: '', local: true }; return me; }
  const [id, owner] = await Promise.all([user.id(), user.isOwner()]);
  const prof = id ? (await user.profiles([id]))[id] : null;
  const roles = (await docGet('config/roles')) || {};
  const r = roles[id] || {};
  me = { id, name: prof?.name || 'Me', role: owner ? 'admin' : r.role || 'sc', branch: r.branch || '' };
  if (id) docSet(`people/${id}`, { seen: new Date().toISOString() }).catch(() => {});
  return me;
}

/* ---------- data (seed + overrides from db) ---------- */
async function data() {
  if (cache) return cache;
  const [rates, cfg, sch, vars, acc] = await Promise.all([docGet('config/rates'), docGet('config/scheme_cfg'), docGet('config/schemes'), docGet('config/variants'), docGet('config/accessories')]);
  const variants = (vars?.rows || seed.variants.map((v, i) => ({ ...v, id: i + 1, active: true })));
  cache = {
    rates: rates?.value || clone(seed.rates), schemeCfg: cfg?.value || clone(seed.schemeCfg), schemes: sch?.rows || clone(seed.schemes),
    ewPrices: seed.ewPrices, variants, accessories: acc?.rows || seed.accessories.map((a, i) => ({ ...a, id: i + 1 })),
    updatedAt: rates?.at || null,
  };
  return cache;
}
const invalidate = () => { cache = null; };
const withTaxi = (p, v, d) => { if (p.taxi || !p.taxiAllowed) return p; const t = priceVariant(v, d, { usage: 'Taxi' }); return { ...p, taxiIns: t.ins, taxiRto: t.rtoi, taxiFit: t.fit, taxiPdisc: t.pdisc, onroadTaxi: t.onroadInd }; };
const priced = async () => { const d = await data(); return d.variants.filter((v) => v.active !== false).map((v) => withTaxi(priceVariant(v, d), v, d)); };
const INTERNAL = ['dpc', 'dm', 'dmv', 'tmar', 'icomm', 'comm', 'pdisc', 'pod', 'pins', 'ihead', 'hsup', 'maxdis', 'ewc', 'sotc', 'gstAmt', 'maxd'];
const forRole = (row) => { if (me.role !== 'sc') return row; const r = { ...row }; INTERNAL.forEach((k) => delete r[k]); return r; };
function dealForRole(result) {
  if (me.role !== 'sc') return result;
  const r = clone(result);
  ['kittyLines', 'kittySheet', 'margin', 'insurancePayout', 'totalEarning', 'hsup', 'dShare', 'exShowroomDiscountPreGst'].forEach((k) => delete r[k]);
  if (r.insurance) { delete r.insurance.payout; delete r.insurance.payoutPct; }
  r.decision = r.decision === 'APPROVE' ? 'Within limit' : r.decision === 'FIX' ? 'Fix: discount below Hyundai offers' : 'Needs manager approval';
  r.flags = (r.flags || []).filter((f) => !/MD approval/.test(f));
  return r;
}
const isManager = () => me.role !== 'sc';
const audit = async (action, entity, detail) => {
  const log = (await docGet('config/audit'))?.rows || [];
  log.unshift({ id: Date.now(), at: new Date().toISOString(), user: me.id, name: me.name, action, entity, detail });
  await docSet('config/audit', { rows: log.slice(0, 300) }).catch(() => {});
};

async function compute(body) {
  const d = await data();
  const v = d.variants.find((x) => x.id === Number(body.variantId));
  if (!v) throw err(400, 'Pick a vehicle variant');
  const taxiReg = body.reg === 'T' && (v.usage === 'Taxi' || Number(d.rates.perModel?.[v.model]?.taxiFit) > 0);
  const p = priceVariant(v, d, taxiReg ? { usage: 'Taxi' } : {});
  const ids = new Set((body.accessoryIds || []).map(Number));
  const acc = d.accessories.filter((a) => ids.has(a.id));
  const n = (x) => (x == null || x === '' ? undefined : Number(x));
  const inputs = { reg: ['C', 'B'].includes(body.reg) && !p.taxi ? body.reg : 'I', insInHouse: body.insInHouse !== false, insAmt: n(body.insAmt),
    policyDisc: isManager() ? n(body.policyDisc) : undefined, offers: body.offers || {}, ew: body.ew !== false, sot: body.sot !== false, rmk: body.rmk !== false,
    kit: !!body.kit, gps: Number(body.gps) || 0, m3: Number(body.m3) || 0, otherAcc: Number(body.otherAcc) || 0, finAmt: Number(body.finAmt) || 0,
    discount: Number(body.discount) || 0, dmPass: isManager() ? n(body.dmPass) : undefined, accessories: acc.map((a) => ({ price: a.price, margin: a.margin })) };
  return { p, res: dealCalc(p, inputs, d), acc };
}

/* ---------- deals ---------- */
async function listDeals() {
  const { db } = await getCaps(); if (!db) return [];
  const s = await db.collection('deals').orderBy('created_at', 'desc').limit(500).get();
  return s.docs.map((x) => x.data());
}
const FLOW = { Pending: ['Approved', 'Rejected'], Approved: ['Booked', 'Lost'], Rejected: ['Pending', 'Lost'], Booked: ['Delivered', 'Lost'], Delivered: [], Lost: [] };

/* ---------- excel helpers ---------- */
const sheetRows = async (file) => {
  const wb = XLSX.read(await file.arrayBuffer());
  return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' });
};
const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const findHeader = (rows, needles) => rows.findIndex((r, i) => i < 30 && needles.every((n) => r.map(norm).some((c) => c.includes(n))));
const col = (h, ...names) => { const hh = h.map(norm); for (const n of names) { const i = hh.findIndex((c) => c === n || c.includes(n)); if (i >= 0) return i; } return -1; };

export async function saveFile(filename, data, mime) {
  const { downloads } = await getCaps();
  if (downloads) {
    try { await downloads.save({ filename, data }); return; } catch (e) { if (e?.code === 'declined') return; }
  }
  const blob = new Blob([data], { type: mime });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

/* ---------- router ---------- */
export async function hostedApi(path, { method = 'GET', body } = {}) {
  await whoAmI();
  const [p, qs] = path.split('?'); const query = Object.fromEntries(new URLSearchParams(qs || ''));
  const d = await data();
  const R = (re) => p.match(re);
  let m;
  if (p === '/auth/me') return { user: me };
  if (p === '/catalog') {
    const list = await priced();
    return { variants: list.map((x) => forRole({ id: x.id, model: x.model, fuel: x.fuel, fuelName: x.fuelName, trans: x.trans, variant: x.variant, usage: x.usage, ex: x.ex,
      gstr: x.gstr, tcs: x.tcs, ins: x.ins, rtoi: x.rtoi, rtoc: x.rtoc, bh: x.bh, ew: x.ew, ewPlan: x.ewPlan, sot: x.sot, rmk: x.rmk, kit: x.kit, fit: x.fit, icat: x.icat,
      insurer: x.insurer, pdisc: x.pdisc, dmv: x.dmv, scheme: x.scheme, taxiAllowed: x.taxiAllowed, taxiIns: x.taxiIns, taxiRto: x.taxiRto, taxiFit: x.taxiFit, taxiPdisc: x.taxiPdisc, onroadTaxi: x.onroadTaxi })), schemeCfg: d.schemeCfg, branches: BRANCHES, branchCodes: BR };
  }
  if (p === '/accessories') return d.accessories.filter((a) => a.model === query.model).sort((a, b) => (a.category + a.name).localeCompare(b.category + b.name))
    .map((a) => ({ id: a.id, model: a.model, category: a.category, part_no: a.partNo, name: a.name, applicable: a.applicable, price: a.price, ...(isManager() ? { ndp: a.ndp, margin: a.margin } : {}) }));
  if (p === '/pricelist') return (await priced()).map(forRole);
  if (p === '/deals/quote') return dealForRole((await compute(body)).res);
  if (p === '/deals' && method === 'POST') {
    const { p: pv, res, acc } = await compute(body);
    const status = (res.decision === 'APPROVE' || isManager()) && res.decision !== 'FIX' ? 'Approved' : 'Pending';
    const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const now = new Date();
    const branch = body.branch || me.branch || '';
    const prefix = dealPrefix(branch, now);
    const used = new Set((await listDeals()).map((x) => x.deal_no).filter((x) => x && x.startsWith(prefix)));
    let n = used.size + 1; while (used.has(dealNumber(prefix, n))) n++;
    const no = dealNumber(prefix, n);
    const deal = { id, deal_no: no, created_at: now.toISOString(), created_by: me.id, created_by_name: me.name, branch, customer: body.customer || '',
      sc_name: String(body.scName || '').trim() || me.name, tl_name: String(body.tlName || '').trim() || null,
      mobile: body.mobile || '', vehicle: `${pv.model} ${pv.variant} (${pv.fuelName})`, inputs: { ...body, accessories: acc }, result: res, total: res.total, discount: res.given,
      net_price: res.net, margin: res.margin, payout: res.insurancePayout, decision: res.decision, status, approved_by_name: status === 'Approved' ? me.name : null,
      approved_at: status === 'Approved' ? now.toISOString() : null, remarks: body.remarks || null };
    await docSet(`deals/${id}`, deal);
    return { id, deal_no: no, status };
  }
  if (p === '/deals' && method === 'GET') {
    let rows = await listDeals();
    if (!isManager()) rows = rows.filter((x) => x.created_by === me.id);
    if (query.status) rows = rows.filter((x) => x.status === query.status);
    if (query.branch) rows = rows.filter((x) => x.branch === query.branch);
    if (query.from) rows = rows.filter((x) => x.created_at >= query.from);
    if (query.to) rows = rows.filter((x) => x.created_at.slice(0, 10) <= query.to);
    if (query.search) { const s = query.search.toLowerCase(); rows = rows.filter((x) => `${x.customer} ${x.mobile} ${x.deal_no} ${x.vehicle} ${x.sc_name || ''} ${x.tl_name || ''}`.toLowerCase().includes(s)); }
    const conv = rows.filter((x) => ['Booked', 'Delivered'].includes(x.status));
    const summary = { deals: rows.length, pending: rows.filter((x) => x.status === 'Pending').length, converted: conv.length, conversion: rows.length ? conv.length / rows.length : 0 };
    if (isManager()) summary.marginConverted = conv.reduce((a, x) => a + (x.margin || 0) + (x.payout || 0), 0);
    return { rows: rows.map((x) => (isManager() ? x : { ...x, margin: undefined, payout: undefined, result: dealForRole(x.result) })), summary };
  }
  if ((m = R(/^\/deals\/([^/]+)$/))) {
    const x = await docGet(`deals/${m[1]}`); if (!x) throw err(404, 'Deal not found');
    if (!isManager() && x.created_by !== me.id) throw err(403, 'Not your deal');
    return isManager() ? x : { ...x, margin: undefined, payout: undefined, result: dealForRole(x.result) };
  }
  if ((m = R(/^\/deals\/([^/]+)\/status$/))) {
    const x = await docGet(`deals/${m[1]}`); if (!x) throw err(404, 'Deal not found');
    if (!(FLOW[x.status] || []).includes(body.status)) throw err(400, `Cannot move a ${x.status} deal to ${body.status}`);
    const appr = ['Approved', 'Rejected'].includes(body.status);
    if (appr && !isManager()) throw err(403, 'Only a manager can approve or reject');
    if (!isManager() && x.created_by !== me.id) throw err(403, 'Not your deal');
    await docSet(`deals/${x.id}`, { ...x, status: body.status, remarks: body.remarks ?? x.remarks, ...(appr ? { approved_by_name: me.name, approved_at: new Date().toISOString() } : {}) });
    return { ok: true };
  }
  if (p === '/auth/password') throw err(400, 'Sign-in is handled by claude.ai in the hosted app');

  /* ---------- admin ---------- */
  if (p.startsWith('/admin')) {
    if (!isManager()) throw err(403, 'Not allowed for your role');
    const adminOnly = () => { if (me.role !== 'admin') throw err(403, 'Only an admin can change this'); };
    if ((m = R(/^\/admin\/settings\/(\w+)$/))) {
      const key = m[1];
      if (method === 'GET') return { value: key === 'rates' ? d.rates : d.schemeCfg, updated_at: d.updatedAt };
      adminOnly(); await docSet(`config/${key}`, { value: body.value, at: new Date().toISOString() }); invalidate(); await audit('settings_update', key); return { ok: true };
    }
    if (p === '/admin/schemes' && method === 'GET') {
      if (query.format === 'xlsx') {
        const ws = XLSX.utils.aoa_to_sheet([['Scheme key', 'Model', 'Trim group', 'GST rate', 'Cash Discount', 'Festival / Diwali bonus', 'Exchange', 'Scrappage', 'Upgrade', 'Government', 'Corporate', 'Rural'],
          ...d.schemes.map((s) => [s.key, s.model, s.trim, s.gst, s.cash, s.diw, s.exch, s.scrap, s.upg, s.govt, s.corp, s.rur])]);
        const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Hyundai Schemes');
        return { __file: ['KHG_Hyundai_Schemes.xlsx', XLSX.write(wb, { bookType: 'xlsx', type: 'array' })] };
      }
      return d.schemes;
    }
    if (p === '/admin/schemes' && method === 'PUT') { adminOnly(); await docSet('config/schemes', { rows: body.rows }); invalidate(); await audit('schemes_replace', 'schemes', { rows: body.rows.length }); return { ok: true }; }
    if (p === '/admin/schemes/upload') {
      adminOnly();
      const rows = await sheetRows(body.get('file')); const hi = findHeader(rows, ['schemekey', 'cash']);
      if (hi < 0) throw err(400, 'Header row must have "Scheme key" and "Cash" columns');
      const h = rows[hi]; const c = { key: col(h, 'schemekey'), model: col(h, 'model'), trim: col(h, 'trim'), gst: col(h, 'gst'), cash: col(h, 'cash'), diw: col(h, 'diwali', 'festival'),
        exch: col(h, 'exchange'), scrap: col(h, 'scrappage'), upg: col(h, 'upgrade'), govt: col(h, 'government', 'govt'), corp: col(h, 'corporate'), rur: col(h, 'rural') };
      const nn = (r, k) => (c[k] >= 0 ? Number(r[c[k]]) || 0 : 0);
      const out = rows.slice(hi + 1).filter((r) => r[c.key]).map((r) => ({ key: String(r[c.key]).trim(), model: r[c.model] || '', trim: r[c.trim] || '', gst: nn(r, 'gst') > 1 ? nn(r, 'gst') / 100 : nn(r, 'gst'),
        cash: nn(r, 'cash'), diw: nn(r, 'diw'), exch: nn(r, 'exch'), scrap: nn(r, 'scrap'), upg: nn(r, 'upg'), govt: nn(r, 'govt'), corp: nn(r, 'corp'), rur: nn(r, 'rur') }));
      if (query.dryRun === '1') return { rows: out };
      await docSet('config/schemes', { rows: out }); invalidate(); await audit('schemes_upload', 'schemes', { rows: out.length }); return { ok: true, rows: out.length };
    }
    if (p === '/admin/hyundai-pricelist') {
      adminOnly();
      const rows = await sheetRows(body.get('file')); const hi = findHeader(rows, ['speccode', 'exsr']);
      if (hi < 0) throw err(400, 'Could not find the header row (needs "Spec Code" and "Ex S/R Price" columns)');
      const h = rows[hi]; const c = { code: col(h, 'speccode'), dpc: col(h, 'dealerpurchasecost'), dm: col(h, 'totaldealermargin'), ex: col(h, 'exsrprice'), name: col(h, 'variantname') };
      const file = rows.slice(hi + 1).filter((r) => r[c.code] && typeof r[c.ex] === 'number').map((r) => ({ code: String(r[c.code]).replace(/\s/g, ''), dpc: Number(r[c.dpc]), dm: Number(r[c.dm]), ex: Math.round(Number(r[c.ex])), name: r[c.name] }));
      const byCode = new Map(file.map((x) => [x.code, x])); const vars = clone(d.variants); const changes = [], notInFile = [];
      for (const v of vars) {
        const x = byCode.get(String(v.code || '').replace(/\s/g, ''));
        if (!x) { notInFile.push(`${v.model} ${v.variant}`); continue; }
        byCode.delete(x.code);
        if (Math.abs(x.ex - v.ex) > 0.5 || Math.abs(x.dpc - v.dpc) > 0.5 || Math.abs(x.dm - v.dm) > 0.5) { changes.push({ id: v.id, vehicle: `${v.model} ${v.variant}`, oldEx: v.ex, newEx: x.ex }); Object.assign(v, { ex: x.ex, dpc: x.dpc, dm: x.dm }); }
      }
      const newInFile = [...byCode.values()].map((x) => ({ code: x.code, name: x.name, ex: x.ex }));
      if (query.dryRun !== '1') { await docSet('config/variants', { rows: vars }); invalidate(); await audit('hyundai_pricelist_upload', 'variants', { updated: changes.length }); }
      return { inFile: file.length, updated: changes.length, changes, newInFile, notInFile, dryRun: query.dryRun === '1' };
    }
    if (p === '/admin/accessories/upload') {
      adminOnly();
      const rows = await sheetRows(body.get('file')); const hi = findHeader(rows, ['model', 'partno']);
      if (hi < 0) throw err(400, 'Header row must have "Model" and "Part No" columns');
      const h = rows[hi]; const c = { model: col(h, 'model'), cat: col(h, 'category'), part: col(h, 'partno'), name: col(h, 'partname', 'name', 'description'), app: col(h, 'applicable'), ndp: col(h, 'ndp'), mrp: col(h, 'mrp'), khg: col(h, 'khgprice', 'sellingprice') };
      const rowsIn = rows.slice(hi + 1).filter((r) => r[c.model] && r[c.part]).map((r) => { const ndp = Number(r[c.ndp]) || 0, mrp = Number(r[c.mrp]) || 0, khg = c.khg >= 0 ? Number(r[c.khg]) || 0 : 0, price = Math.round(khg || mrp);
        return { model: String(r[c.model]).trim(), category: r[c.cat] || 'Other', partNo: String(r[c.part]).trim(), name: String(r[c.name] || '').trim(), applicable: r[c.app] || 'All', ndp, mrp, khg, price, margin: Math.round(price / 1.18 - ndp) }; });
      const models = [...new Set(rowsIn.map((x) => x.model))];
      if (query.dryRun === '1') return { rows: rowsIn.length, models };
      const keep = d.accessories.filter((a) => !models.includes(a.model)); const all = [...keep, ...rowsIn].map((a, i) => ({ ...a, id: i + 1 }));
      await docSet('config/accessories', { rows: all }); invalidate(); await audit('accessories_upload', 'accessories', { rows: rowsIn.length, models }); return { ok: true, rows: rowsIn.length, models };
    }
    if (p === '/admin/variants' && method === 'GET') return d.variants.map((v) => ({ ...v, ew_group: v.ewGroup, ew_ft: v.ewFt, scheme_key: v.schemeKey, active: v.active !== false }));
    if ((m = R(/^\/admin\/variants\/(\d+)$/)) && method === 'PUT') {
      adminOnly(); const vars = clone(d.variants); const v = vars.find((x) => x.id === Number(m[1])); if (!v) throw err(404, 'Variant not found');
      const map = { ew_group: 'ewGroup', ew_ft: 'ewFt', scheme_key: 'schemeKey' };
      Object.entries(body).forEach(([k, val]) => { v[map[k] || k] = val; });
      await docSet('config/variants', { rows: vars }); invalidate(); await audit('variant_update', `${v.model} ${v.variant}`, body); return { ok: true };
    }
    if (p === '/admin/variants' && method === 'POST') {
      adminOnly(); const vars = clone(d.variants); const id = Math.max(...vars.map((x) => x.id)) + 1;
      vars.push({ id, model: body.model, variant: body.variant, fuel: body.fuel, cc: 1197, trans: 'MT', code: '', dpc: 0, dm: 0, ex: 0, sot: 0, rmk: 0, kit: 0, usage: 'Private', seats: 5, active: true });
      await docSet('config/variants', { rows: vars }); invalidate(); return { id };
    }
    if (p === '/admin/users' && method === 'GET') {
      adminOnly();
      const { db, user } = await getCaps();
      const ids = db ? (await db.collection('people').get()).docs.map((x) => x.id) : [];
      const roles = (await docGet('config/roles')) || {};
      const profs = user && ids.length ? await user.profiles(ids) : {};
      return ids.map((id) => ({ id, name: profs[id]?.name || 'Someone', username: id === me.id ? 'you (owner)' : '', role: id === me.id ? 'admin' : roles[id]?.role || 'sc', branch: roles[id]?.branch || '', active: true }));
    }
    if ((m = R(/^\/admin\/users\/(.+)$/)) && method === 'PUT') {
      adminOnly(); const roles = (await docGet('config/roles')) || {};
      roles[m[1]] = { ...(roles[m[1]] || {}), ...(body.role ? { role: body.role } : {}), ...(body.branch !== undefined ? { branch: body.branch } : {}) };
      await docSet('config/roles', roles); await audit('user_update', m[1], body); return { ok: true };
    }
    if (p === '/admin/users' && method === 'POST') throw err(400, 'In the hosted app people join by opening the shared link – then set their role here');
    if (p === '/admin/audit') { adminOnly(); return ((await docGet('config/audit'))?.rows || []).map((a) => ({ ...a, entity_id: '' })); }
    if (p === '/admin/models') return [...new Set(d.variants.map((v) => v.model))];
  }
  throw err(404, `Unknown request ${path}`);
}

export async function hostedPricelistXlsx(list) {
  const internal = me.role !== 'sc';
  const head = ['Model', 'Variant', 'Fuel', 'Trans.', 'Ex-Showroom', 'TCS', 'Insurance', 'Insurer', 'RTO Individual', 'RTO Corporate', 'EW', 'SOT', 'RMK', 'Taxi fitment', 'ON-ROAD INDIVIDUAL', 'ON-ROAD CORPORATE', 'Taxi insurance', 'ON-ROAD TAXI', 'Hyundai offer'];
  if (internal) head.push('DM (pre-GST)', 'Insurance payout', 'Max discount at zero margin');
  const row = (p) => { const r = [p.model, p.variant, p.fuelName, p.trans, p.ex, Math.round(p.tcs), p.ins, p.insurer, p.rtoi, p.rtoc ?? '', p.ew, p.sot, p.rmk, p.fit, p.onroadInd, p.onroadCorp ?? '', p.taxiIns ?? '', p.onroadTaxi ?? '', p.cashoff];
    if (internal) r.push(Math.round(p.dmv), p.icomm, p.maxdis); return r; };
  const wb = XLSX.utils.book_new();
  const add = (name, rows) => { const ws = XLSX.utils.aoa_to_sheet([head, ...rows.map(row)]); ws['!cols'] = head.map((h, i) => ({ wch: i < 2 ? 28 : 13 })); XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 30)); };
  add('All models', list);
  [...new Set(list.map((p) => p.model))].forEach((m) => add(m.replace('The bold new Hyundai ', ''), list.filter((p) => p.model === m)));
  return XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
}
