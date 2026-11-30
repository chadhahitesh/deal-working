import { Router } from 'express';
import { q, audit } from '../db.js';
import { requireAuth, isManager } from '../auth.js';
import { engineData } from '../data.js';
import { priceVariant, dealCalc } from '../../../shared/engine.js';
import { dealForRole, dealRowForRole } from '../lib/dealview.js';
import { dealPrefix, dealNumber } from '../../../shared/branches.js';
const r = Router();
r.use(requireAuth);

async function compute(body) {
  const d = await engineData();
  const v = d.variants.find((x) => x.id === Number(body.variantId));
  if (!v) { const e = new Error('Pick a vehicle variant'); e.status = 400; throw e; }
  const taxiReg = body.reg === 'T' && (v.usage === 'Taxi' || Number(d.rates.perModel?.[v.model]?.taxiFit) > 0);
  const p = priceVariant(v, d, taxiReg ? { usage: 'Taxi' } : {});
  // accessories: trust only ids, price & margin come from the DB
  let acc = [];
  const ids = (body.accessoryIds || []).map(Number).filter(Boolean);
  if (ids.length) acc = (await q('SELECT id, part_no, name, price, margin FROM accessories WHERE id = ANY($1)', [ids])).rows;
  const inputs = {
    reg: ['C', 'B'].includes(body.reg) && !p.taxi ? body.reg : 'I',
    insInHouse: body.insInHouse !== false,
    insAmt: body.insAmt == null || body.insAmt === '' ? undefined : Number(body.insAmt),
    policyDisc: body.policyDisc == null || body.policyDisc === '' ? undefined : Number(body.policyDisc),
    offers: body.offers || {},
    ew: body.ew !== false, sot: body.sot !== false, rmk: body.rmk !== false, kit: !!body.kit,
    gps: Number(body.gps) || 0, m3: Number(body.m3) || 0, otherAcc: Number(body.otherAcc) || 0,
    finAmt: Number(body.finAmt) || 0, discount: Number(body.discount) || 0,
    dmPass: body.dmPass == null || body.dmPass === '' ? undefined : Number(body.dmPass),
    accessories: acc.map((a) => ({ price: a.price, margin: a.margin })),
  };
  const res = dealCalc(p, inputs, d);
  return { p, inputs, res, acc };
}

/* live calculation while the deal is being built */
r.post('/quote', async (req, res, next) => {
  try {
    const body = { ...req.body };
    if (req.user.role === 'sc') { delete body.policyDisc; delete body.dmPass; }
    const { res: out } = await compute(body);
    res.json(dealForRole(out, req.user));
  } catch (e) { next(e); }
});

/* save a deal: within limit -> Approved, otherwise Pending for a manager */
r.post('/', async (req, res, next) => {
  try {
    const body = { ...req.body };
    if (req.user.role === 'sc') { delete body.policyDisc; delete body.dmPass; }
    const { p, inputs, res: out, acc } = await compute(body);
    const auto = out.decision === 'APPROVE' || isManager(req.user);
    const status = auto && out.decision !== 'FIX' ? 'Approved' : 'Pending';
    const vehicle = `${p.model} ${p.variant} (${p.fuelName})`;
    const branch = body.branch || req.user.branch || '';
    const scName = String(body.scName || '').trim() || req.user.name;
    const tlName = String(body.tlName || '').trim();
    const row = (await q(`INSERT INTO deals (created_by, branch, customer, mobile, variant_id, vehicle, inputs, snapshot, result, total, discount, net_price, margin, payout, decision, status, approved_by, approved_at, remarks, sc_name, tl_name)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21) RETURNING *`,
    [req.user.id, branch, body.customer || '', body.mobile || '', p.id, vehicle,
      JSON.stringify({ ...body, accessories: acc }), JSON.stringify(p), JSON.stringify(out), out.total, out.given, out.net, out.margin, out.insurancePayout,
      out.decision, status, status === 'Approved' ? req.user.id : null, status === 'Approved' ? new Date() : null, body.remarks || null, scName, tlName || null])).rows[0];
    // deal number: KHG-<branch initials>-<YYMM>-<running no. for that branch and month>
    const prefix = dealPrefix(branch, new Date(row.created_at));
    let n = Number((await q('SELECT COUNT(*) AS c FROM deals WHERE deal_no LIKE $1', [`${prefix}%`])).rows[0].c) + 1, no;
    for (;; n++) {
      no = dealNumber(prefix, n);
      try { await q('UPDATE deals SET deal_no=$1 WHERE id=$2', [no, row.id]); break; } catch (e) { if (e.code !== '23505') throw e; }
    }
    await audit(req.user.id, 'deal_create', 'deal', row.id, { status, decision: out.decision, net: out.net });
    res.status(201).json({ id: row.id, deal_no: no, status });
  } catch (e) { next(e); }
});

r.get('/', async (req, res) => {
  const { status, branch, from, to, search } = req.query;
  const w = [], p = [];
  if (req.user.role === 'sc') { p.push(req.user.id); w.push(`d.created_by = $${p.length}`); }
  if (status) { p.push(status); w.push(`d.status = $${p.length}`); }
  if (branch) { p.push(branch); w.push(`d.branch = $${p.length}`); }
  if (from) { p.push(from); w.push(`d.created_at >= $${p.length}`); }
  if (to) { p.push(to); w.push(`d.created_at < ($${p.length}::date + 1)`); }
  if (search) { p.push(`%${search}%`); w.push(`(d.customer ILIKE $${p.length} OR d.mobile ILIKE $${p.length} OR d.deal_no ILIKE $${p.length} OR d.vehicle ILIKE $${p.length} OR d.sc_name ILIKE $${p.length} OR d.tl_name ILIKE $${p.length})`); }
  const rows = (await q(`SELECT d.id, d.deal_no, d.created_at, d.branch, d.customer, d.mobile, d.vehicle, d.total, d.discount, d.net_price, d.margin, d.payout,
      d.decision, d.status, d.remarks, d.sc_name, d.tl_name, u.name AS created_by_name, a.name AS approved_by_name
      FROM deals d JOIN users u ON u.id = d.created_by LEFT JOIN users a ON a.id = d.approved_by
      ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY d.created_at DESC LIMIT 500`, p)).rows;
  const sum = { deals: rows.length, pending: rows.filter((x) => x.status === 'Pending').length,
    converted: rows.filter((x) => ['Booked', 'Delivered'].includes(x.status)).length };
  sum.conversion = sum.deals ? sum.converted / sum.deals : 0;
  if (req.user.role !== 'sc') sum.marginConverted = rows.filter((x) => ['Booked', 'Delivered'].includes(x.status)).reduce((a, x) => a + Number(x.margin || 0) + Number(x.payout || 0), 0);
  res.json({ rows: rows.map((x) => dealRowForRole(x, req.user)), summary: sum });
});

r.get('/:id', async (req, res) => {
  const d = (await q(`SELECT d.*, u.name AS created_by_name, a.name AS approved_by_name FROM deals d JOIN users u ON u.id=d.created_by
     LEFT JOIN users a ON a.id=d.approved_by WHERE d.id=$1`, [req.params.id])).rows[0];
  if (!d) return res.status(404).json({ error: 'Deal not found' });
  if (req.user.role === 'sc' && d.created_by !== req.user.id) return res.status(403).json({ error: 'Not your deal' });
  res.json(dealRowForRole(d, req.user));
});

const FLOW = { Pending: ['Approved', 'Rejected'], Approved: ['Booked', 'Lost'], Rejected: ['Pending', 'Lost'], Booked: ['Delivered', 'Lost'], Delivered: [], Lost: [] };
r.patch('/:id/status', async (req, res) => {
  const { status, remarks } = req.body || {};
  const d = (await q('SELECT * FROM deals WHERE id=$1', [req.params.id])).rows[0];
  if (!d) return res.status(404).json({ error: 'Deal not found' });
  if (!(FLOW[d.status] || []).includes(status)) return res.status(400).json({ error: `Cannot move a ${d.status} deal to ${status}` });
  if (['Approved', 'Rejected'].includes(status) && !isManager(req.user)) return res.status(403).json({ error: 'Only a manager can approve or reject' });
  if (req.user.role === 'sc' && d.created_by !== req.user.id) return res.status(403).json({ error: 'Not your deal' });
  const appr = ['Approved', 'Rejected'].includes(status);
  await q(`UPDATE deals SET status=$1, remarks=COALESCE($2, remarks) ${appr ? ', approved_by=$4, approved_at=now()' : ''} WHERE id=$3`,
    appr ? [status, remarks || null, d.id, req.user.id] : [status, remarks || null, d.id]);
  await audit(req.user.id, 'deal_status', 'deal', d.id, { from: d.status, to: status, remarks });
  res.json({ ok: true });
});
export default r;
