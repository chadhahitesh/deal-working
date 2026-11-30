import { Router } from 'express';
import { q, tx, audit } from '../db.js';
import { requireAuth, requireRole, isManager } from '../auth.js';
import { BRANCH_NAMES } from '../../../shared/branches.js';
const r = Router();
r.use(requireAuth);

export const PAY_MODES = ['Cash', 'UPI', 'Cheque', 'NEFT / RTGS', 'Card', 'Finance disbursal', 'Exchange adjustment', 'Other'];
const TEXT = ['invoice_no', 'chassis_no', 'engine_no', 'reg_no', 'color', 'cust_name', 'cust_address', 'cust_city', 'cust_pincode', 'cust_pan', 'cust_gstin', 'cust_email',
  'insurer', 'policy_no', 'financier', 'adjustment_note', 'remarks'];
const DATES = ['invoice_date', 'delivery_date'];
const MONEY = ['loan_amount', 'other_income', 'other_expense'];
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };

// SC sees only own deals' billing, and never the margin / payout / adjustment columns
const hideMoney = (user, row) => {
  if (isManager(user)) return row;
  const x = { ...row }; for (const k of ['margin', 'payout', 'other_income', 'other_expense', 'adjustment_note', 'profit']) delete x[k];
  return x;
};
async function ownDeal(user, dealId) {
  const d = (await q('SELECT * FROM deals WHERE id=$1', [dealId])).rows[0];
  if (!d) { const e = new Error('Deal not found'); e.status = 404; throw e; }
  if (user.role === 'sc' && d.created_by !== user.id) { const e = new Error('Not your deal'); e.status = 403; throw e; }
  return d;
}
const status = (b) => (!b ? 'Not started' : b.invoice_no && b.invoice_date ? 'Invoiced' : 'Draft');
const payState = (receivable, received) => (received <= 0 ? 'Unpaid' : received + 0.5 < receivable ? 'Part paid' : 'Paid');

/* booked deals that still need a billing record */
r.get('/pending', async (req, res) => {
  const p = [], w = [`d.status IN ('Booked','Delivered')`, 'b.id IS NULL'];
  if (req.user.role === 'sc') { p.push(req.user.id); w.push(`d.created_by = $${p.length}`); }
  const rows = (await q(`SELECT d.id, d.deal_no, d.created_at, d.branch, d.customer, d.mobile, d.vehicle, d.net_price, d.sc_name
    FROM deals d LEFT JOIN billings b ON b.deal_id = d.id WHERE ${w.join(' AND ')} ORDER BY d.created_at DESC LIMIT 300`, p)).rows;
  res.json(rows);
});

/* billing register */
r.get('/', async (req, res) => {
  const { month, branch, search, pay } = req.query;
  const p = [], w = [];
  if (req.user.role === 'sc') { p.push(req.user.id); w.push(`d.created_by = $${p.length}`); }
  if (month) { p.push(`${month}-01`); w.push(`b.invoice_date >= $${p.length}::date AND b.invoice_date < ($${p.length}::date + interval '1 month')`); }
  if (branch) { p.push(branch); w.push(`d.branch = $${p.length}`); }
  if (search) { p.push(`%${search}%`); w.push(`(d.customer ILIKE $${p.length} OR d.deal_no ILIKE $${p.length} OR b.invoice_no ILIKE $${p.length} OR b.chassis_no ILIKE $${p.length} OR b.reg_no ILIKE $${p.length} OR d.vehicle ILIKE $${p.length})`); }
  const rows = (await q(`SELECT b.*, d.deal_no, d.branch, d.customer, d.vehicle, d.net_price, d.margin, d.payout, d.sc_name,
      COALESCE((SELECT SUM(amount) FROM billing_payments x WHERE x.billing_id = b.id), 0) AS received
      FROM billings b JOIN deals d ON d.id = b.deal_id ${w.length ? 'WHERE ' + w.join(' AND ') : ''}
      ORDER BY COALESCE(b.invoice_date, b.created_at::date) DESC, b.id DESC LIMIT 500`, p)).rows
    .map((b) => ({ ...b, bill_status: status(b), receivable: b.net_price, balance: b.net_price - b.received, pay_status: payState(b.net_price, b.received) }))
    .filter((b) => !pay || b.pay_status === pay);
  res.json(rows.map((b) => hideMoney(req.user, b)));
});

/* month x branch profitability – managers only */
r.get('/report', requireRole('manager', 'admin'), async (req, res) => {
  const month = /^\d{4}-\d{2}$/.test(req.query.month || '') ? req.query.month : new Date().toISOString().slice(0, 7);
  const rows = (await q(`SELECT b.id, b.invoice_no, b.invoice_date, to_char(b.invoice_date, 'YYYY-MM') AS ym, b.other_income, b.other_expense,
      d.deal_no, COALESCE(NULLIF(d.branch, ''), 'Unassigned') AS branch, d.customer, d.vehicle, d.net_price, d.margin, d.payout, d.sc_name,
      COALESCE((SELECT SUM(amount) FROM billing_payments x WHERE x.billing_id = b.id), 0) AS received
      FROM billings b JOIN deals d ON d.id = b.deal_id
      WHERE b.invoice_no IS NOT NULL AND b.invoice_no <> '' AND b.invoice_date IS NOT NULL
        AND b.invoice_date >= ($1::date - interval '11 months') AND b.invoice_date < ($1::date + interval '1 month')
      ORDER BY b.invoice_date, b.id`, [`${month}-01`])).rows
    .map((x) => ({ ...x, profit: x.margin + x.payout + x.other_income - x.other_expense }));
  const empty = () => ({ units: 0, revenue: 0, margin: 0, payout: 0, otherIncome: 0, otherExpense: 0, profit: 0, collected: 0, outstanding: 0 });
  const add = (t, x) => {
    t.units++; t.revenue += x.net_price; t.margin += x.margin; t.payout += x.payout; t.otherIncome += x.other_income; t.otherExpense += x.other_expense;
    t.profit += x.profit; t.collected += Math.min(x.received, x.net_price); t.outstanding += Math.max(0, x.net_price - x.received);
  };
  const cur = rows.filter((x) => x.ym === month);
  const names = [...new Set([...BRANCH_NAMES, ...rows.map((x) => x.branch)])];
  const branches = names.map((name) => { const t = { branch: name, ...empty() }; cur.filter((x) => x.branch === name).forEach((x) => add(t, x)); t.perCar = t.units ? t.profit / t.units : 0; t.marginPct = t.revenue ? t.profit / t.revenue : 0; return t; });
  const total = empty(); cur.forEach((x) => add(total, x)); total.perCar = total.units ? total.profit / total.units : 0; total.marginPct = total.revenue ? total.profit / total.revenue : 0;
  // last 12 months, profit per branch
  const months = []; const [y, m] = month.split('-').map(Number);
  for (let i = 11; i >= 0; i--) { const dt = new Date(Date.UTC(y, m - 1 - i, 1)); months.push(dt.toISOString().slice(0, 7)); }
  const trend = months.map((ym) => {
    const o = { month: ym, units: 0, profit: 0, byBranch: {} };
    rows.filter((x) => x.ym === ym).forEach((x) => { o.units++; o.profit += x.profit; o.byBranch[x.branch] = (o.byBranch[x.branch] || 0) + x.profit; });
    return o;
  });
  res.json({ month, branches: branches.filter((b) => b.units || BRANCH_NAMES.includes(b.branch)), total, trend, branchNames: names, rows: cur });
});

r.get('/modes', (req, res) => res.json(PAY_MODES));

/* one billing record with payments; works for a deal that has no record yet (returns empty form) */
r.get('/deal/:dealId', async (req, res) => {
  const d = await ownDeal(req.user, req.params.dealId);
  const b = (await q('SELECT * FROM billings WHERE deal_id=$1', [d.id])).rows[0] || null;
  const pays = b ? (await q('SELECT p.*, u.name AS by_name FROM billing_payments p LEFT JOIN users u ON u.id=p.created_by WHERE billing_id=$1 ORDER BY paid_on, id', [b.id])).rows : [];
  const received = pays.reduce((a, x) => a + x.amount, 0);
  const deal = { id: d.id, deal_no: d.deal_no, status: d.status, branch: d.branch, customer: d.customer, mobile: d.mobile, vehicle: d.vehicle, sc_name: d.sc_name,
    net_price: d.net_price, total: d.total, discount: d.discount, margin: d.margin, payout: d.payout, loan: d.inputs?.finAmt || 0 };
  res.json(hideMoney(req.user, { deal: isManager(req.user) ? deal : hideMoney(req.user, deal), billing: b && hideMoney(req.user, b), payments: pays, received,
    receivable: d.net_price, balance: d.net_price - received, bill_status: status(b), pay_status: payState(d.net_price, received) }));
});

/* create / update the billing record */
r.put('/deal/:dealId', async (req, res) => {
  const d = await ownDeal(req.user, req.params.dealId);
  if (!['Booked', 'Delivered'].includes(d.status)) throw bad('Only a Booked or Delivered deal can be billed');
  const body = req.body || {}, cols = {};
  for (const k of TEXT) if (body[k] !== undefined) cols[k] = String(body[k] ?? '').trim() || null;
  for (const k of DATES) if (body[k] !== undefined) {
    if (body[k] && !/^\d{4}-\d{2}-\d{2}$/.test(body[k])) throw bad(`${k.replace('_', ' ')} must be a date`);
    cols[k] = body[k] || null;
  }
  for (const k of MONEY) if (body[k] !== undefined) {
    const v = Number(body[k] || 0); if (!Number.isFinite(v) || v < 0) throw bad(`${k.replace('_', ' ')} must be 0 or more`); cols[k] = v;
  }
  if (!isManager(req.user)) for (const k of ['other_income', 'other_expense', 'adjustment_note']) delete cols[k];
  if (cols.invoice_no && !cols.invoice_date && !body.invoice_date) throw bad('Enter the invoice date with the invoice number');
  const keys = Object.keys(cols);
  const out = await tx(async (c) => {
    const old = (await c.query('SELECT id FROM billings WHERE deal_id=$1', [d.id])).rows[0];
    let id;
    if (!old) {
      const ins = ['deal_id', 'created_by', 'updated_by', ...keys], vals = [d.id, req.user.id, req.user.id, ...keys.map((k) => cols[k])];
      id = (await c.query(`INSERT INTO billings (${ins.join(',')}) VALUES (${ins.map((_, i) => '$' + (i + 1)).join(',')}) RETURNING id`, vals)).rows[0].id;
    } else {
      id = old.id;
      const sets = [...keys.map((k, i) => `${k}=$${i + 1}`), `updated_by=$${keys.length + 1}`, 'updated_at=now()'];
      await c.query(`UPDATE billings SET ${sets.join(',')} WHERE id=$${keys.length + 2}`, [...keys.map((k) => cols[k]), req.user.id, id]);
    }
    // delivery date means the car is delivered
    if (cols.delivery_date && d.status === 'Booked') await c.query(`UPDATE deals SET status='Delivered' WHERE id=$1`, [d.id]);
    return id;
  });
  try { await audit(req.user.id, 'billing_save', 'deal', d.id, { fields: keys }); } catch { /* audit is best effort */ }
  res.json({ ok: true, id: out });
});

r.post('/deal/:dealId/payments', async (req, res) => {
  const d = await ownDeal(req.user, req.params.dealId);
  const b = (await q('SELECT id FROM billings WHERE deal_id=$1', [d.id])).rows[0];
  if (!b) throw bad('Save the billing details first, then add payments');
  const { paid_on, mode, reference, remarks } = req.body || {}, amount = Number(req.body?.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw bad('Enter a payment amount');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(paid_on || '')) throw bad('Enter the payment date');
  if (!PAY_MODES.includes(mode)) throw bad('Pick a payment mode');
  const row = (await q('INSERT INTO billing_payments (billing_id, paid_on, amount, mode, reference, remarks, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id',
    [b.id, paid_on, amount, mode, String(reference || '').trim() || null, String(remarks || '').trim() || null, req.user.id])).rows[0];
  await audit(req.user.id, 'payment_add', 'deal', d.id, { amount, mode });
  res.status(201).json({ id: row.id });
});

r.delete('/payments/:id', requireRole('manager', 'admin'), async (req, res) => {
  const row = (await q('DELETE FROM billing_payments WHERE id=$1 RETURNING billing_id, amount', [req.params.id])).rows[0];
  if (!row) return res.status(404).json({ error: 'Payment not found' });
  await audit(req.user.id, 'payment_delete', 'billing', row.billing_id, { amount: row.amount });
  res.json({ ok: true });
});
export default r;
