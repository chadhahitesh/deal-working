import { Router } from 'express';
import multer from 'multer';
import bcrypt from 'bcryptjs';
import { q, tx, audit } from '../db.js';
import { requireAuth, requireRole } from '../auth.js';
import { invalidate, engineData } from '../data.js';
import { parseHyundaiPriceList, parseSchemes, parseSchemeSettings, parseAccessories, schemesWorkbook } from '../lib/excel.js';
import { planMapping } from '../lib/schemes.js';
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });
const r = Router();
r.use(requireAuth, requireRole('admin', 'manager'));
const adminOnly = requireRole('admin');

/* ---------- settings (rates, scheme_cfg) ---------- */
r.get('/settings/:key', async (req, res) => {
  const row = (await q('SELECT value, updated_at FROM settings WHERE key=$1', [req.params.key])).rows[0];
  if (!row) return res.status(404).json({ error: 'Unknown setting' });
  res.json(row);
});
r.put('/settings/:key', adminOnly, async (req, res) => {
  if (!['rates', 'scheme_cfg', 'ew_prices'].includes(req.params.key)) return res.status(400).json({ error: 'Unknown setting' });
  const v = req.body?.value;
  if (!v || typeof v !== 'object') return res.status(400).json({ error: 'value must be an object' });
  if (req.params.key === 'rates') {
    for (const k of ['dep', 'gstIns', 'fix', 'tcsTh', 'tcsR', 's1', 's2', 'cess', 'taxiReg', 'rto', 'slabs', 'covers', 'addon', 'maxDisc', 'perModel', 'categories', 'insurers'])
      if (v[k] === undefined) return res.status(400).json({ error: `rates.${k} is missing` });
  }
  const old = (await q('SELECT value FROM settings WHERE key=$1', [req.params.key])).rows[0]?.value;
  await q('INSERT INTO settings (key, value, updated_by, updated_at) VALUES ($1,$2,$3,now()) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_by=EXCLUDED.updated_by, updated_at=now()',
    [req.params.key, JSON.stringify(v), req.user.id]);
  invalidate();
  await audit(req.user.id, 'settings_update', 'settings', req.params.key, { changed: diffKeys(old, v) });
  res.json({ ok: true });
});
function diffKeys(a = {}, b = {}) {
  return [...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])].filter((k) => JSON.stringify(a?.[k]) !== JSON.stringify(b?.[k]));
}

/* ---------- schemes ---------- */
r.get('/schemes', async (req, res) => {
  const rows = (await q('SELECT * FROM schemes ORDER BY sort, key')).rows;
  if (req.query.format === 'xlsx') {
    const cfg = (await q("SELECT value FROM settings WHERE key='scheme_cfg'")).rows[0]?.value || {};
    const wb = await schemesWorkbook(rows, cfg);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="KHG_Hyundai_Offers_Template.xlsx"');
    await wb.xlsx.write(res); return res.end();
  }
  res.json(rows);
});
const SCOLS_DB = ['key', 'model', 'trim', 'gst', 'cash', 'diw', 'exch', 'scrap', 'upg', 'govt', 'corp', 'rur', 'sort', 'models', 'fuels', 'has_any', 'has_not'];
const TEXT_COLS = ['key', 'model', 'trim', 'models', 'fuels', 'has_any', 'has_not'];
const mapPreview = async (rows) => {
  const vars = (await q('SELECT id, model, fuel, variant, scheme_key FROM variants WHERE active ORDER BY sort, id')).rows;
  const plan = planMapping(rows, vars);
  return { rules: plan.ruled, counts: plan.counts, unmatched: plan.unmatched, changed: plan.changed.length, changes: plan.changed.slice(0, 400) };
};
async function replaceSchemes(rows, userId, how, settings) {
  rows = rows.map((s, i) => ({ ...s, sort: s.sort ?? i + 1 }));
  const vars = (await q('SELECT id, model, fuel, variant, scheme_key FROM variants ORDER BY sort, id')).rows;
  const plan = planMapping(rows, vars);
  await tx(async (c) => {
    await c.query('TRUNCATE schemes');
    for (const s of rows)
      await c.query(`INSERT INTO schemes (${SCOLS_DB.join(',')}) VALUES (${SCOLS_DB.map((_, i) => `$${i + 1}`).join(',')})`,
        SCOLS_DB.map((k) => (TEXT_COLS.includes(k) ? (s[k] ?? '') : Number(s[k]) || 0)));
    for (const [id, key] of plan.map) await c.query('UPDATE variants SET scheme_key=$1, updated_at=now() WHERE id=$2 AND scheme_key IS DISTINCT FROM $1', [key, id]);
    if (settings && Object.keys(settings).length) {
      const cur = (await c.query("SELECT value FROM settings WHERE key='scheme_cfg'")).rows[0]?.value || {};
      await c.query("INSERT INTO settings (key, value) VALUES ('scheme_cfg',$1) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now()", [JSON.stringify({ ...cur, ...settings })]);
    }
  });
  invalidate(); await audit(userId, 'schemes_replace', 'schemes', null, { how, rows: rows.length, remapped: plan.changed.length, unmatched: plan.unmatched.length });
  return { remapped: plan.changed.length, unmatched: plan.unmatched };
}
r.post('/schemes/preview', adminOnly, async (req, res) => {
  const rows = req.body?.rows; if (!Array.isArray(rows)) return res.status(400).json({ error: 'rows[] required' });
  res.json(await mapPreview(rows));
});
r.put('/schemes', adminOnly, async (req, res) => {
  const rows = req.body?.rows;
  if (!Array.isArray(rows) || rows.some((s) => !s.key)) return res.status(400).json({ error: 'rows[] with key required' });
  if (new Set(rows.map((s) => s.key)).size !== rows.length) return res.status(400).json({ error: 'Scheme keys must be unique' });
  res.json({ ok: true, rows: rows.length, ...(await replaceSchemes(rows, req.user.id, 'edit')) });
});
r.post('/schemes/upload', adminOnly, upload.single('file'), async (req, res, next) => {
  try {
    const rows = await parseSchemes(req.file.buffer);
    if (!rows.length) return res.status(400).json({ error: 'No scheme rows found' });
    if (new Set(rows.map((s) => s.key)).size !== rows.length) return res.status(400).json({ error: 'Scheme keys must be unique – duplicate keys in the file' });
    const settings = await parseSchemeSettings(req.file.buffer);
    if (req.query.dryRun === '1') return res.json({ rows, settings, mapping: await mapPreview(rows) });
    res.json({ ok: true, rows: rows.length, ...(await replaceSchemes(rows, req.user.id, 'upload', settings)) });
  } catch (e) { next(e); }
});

/* ---------- Hyundai price list upload (match by spec code) ---------- */
r.post('/hyundai-pricelist', adminOnly, upload.single('file'), async (req, res, next) => {
  try {
    const rows = await parseHyundaiPriceList(req.file.buffer);
    const vars = (await q('SELECT id, model, variant, code, ex, dpc, dm FROM variants')).rows;
    const byCode = new Map(rows.map((x) => [x.code.replace(/\s/g, ''), x]));
    const changes = [], notInFile = [];
    for (const v of vars) {
      const x = byCode.get(String(v.code || '').replace(/\s/g, ''));
      if (!x) { notInFile.push(`${v.model} ${v.variant}`); continue; }
      byCode.delete(String(v.code).replace(/\s/g, ''));
      if (Math.abs(x.ex - v.ex) > 0.5 || Math.abs(x.dpc - v.dpc) > 0.5 || Math.abs(x.dm - v.dm) > 0.5)
        changes.push({ id: v.id, vehicle: `${v.model} ${v.variant}`, oldEx: v.ex, newEx: x.ex, dpc: x.dpc, dm: x.dm });
    }
    const newInFile = [...byCode.values()].map((x) => ({ code: x.code, name: x.name, ex: x.ex }));
    if (req.query.dryRun !== '1') {
      await tx(async (c) => { for (const ch of changes) await c.query('UPDATE variants SET ex=$1, dpc=$2, dm=$3, updated_at=now() WHERE id=$4', [ch.newEx, ch.dpc, ch.dm, ch.id]); });
      invalidate(); await audit(req.user.id, 'hyundai_pricelist_upload', 'variants', null, { updated: changes.length, file: req.file.originalname });
    }
    res.json({ inFile: rows.length, updated: changes.length, changes: changes.slice(0, 500), newInFile, notInFile, dryRun: req.query.dryRun === '1' });
  } catch (e) { next(e); }
});

/* ---------- variants ---------- */
const VCOLS = ['model', 'fuel', 'cc', 'trans', 'variant', 'code', 'dpc', 'dm', 'ex', 'sot', 'rmk', 'kit', 'usage', 'seats', 'ew_group', 'ew_ft', 'scheme_key', 'active'];
r.get('/variants', async (req, res) => res.json((await q('SELECT * FROM variants ORDER BY sort, id')).rows));
r.put('/variants/:id', adminOnly, async (req, res) => {
  const b = req.body || {}; const sets = [], p = [];
  for (const k of VCOLS) if (b[k] !== undefined) { p.push(b[k]); sets.push(`${k}=$${p.length}`); }
  if (!sets.length) return res.status(400).json({ error: 'nothing to update' });
  p.push(req.params.id);
  await q(`UPDATE variants SET ${sets.join(', ')}, updated_at=now() WHERE id=$${p.length}`, p);
  invalidate(); await audit(req.user.id, 'variant_update', 'variant', req.params.id, b); res.json({ ok: true });
});
r.post('/variants', adminOnly, async (req, res) => {
  const b = req.body || {};
  if (!b.model || !b.variant || !b.fuel) return res.status(400).json({ error: 'model, variant and fuel are required' });
  const cols = VCOLS.filter((k) => b[k] !== undefined);
  const row = (await q(`INSERT INTO variants (${cols.join(',')}, sort) VALUES (${cols.map((_, i) => `$${i + 1}`).join(',')}, (SELECT COALESCE(max(sort),0)+1 FROM variants)) RETURNING id`, cols.map((k) => b[k]))).rows[0];
  invalidate(); await audit(req.user.id, 'variant_create', 'variant', row.id, b); res.status(201).json(row);
});

/* ---------- accessories ---------- */
r.post('/accessories/upload', adminOnly, upload.single('file'), async (req, res, next) => {
  try {
    const rows = await parseAccessories(req.file.buffer);
    if (!rows.length) return res.status(400).json({ error: 'No accessory rows found' });
    const models = [...new Set(rows.map((x) => x.model))];
    if (req.query.dryRun === '1') return res.json({ rows: rows.length, models });
    await tx(async (c) => {
      await c.query('DELETE FROM accessories WHERE model = ANY($1)', [models]);
      for (const a of rows) await c.query('INSERT INTO accessories (model,category,part_no,name,applicable,ndp,mrp,khg,price,margin) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
        [a.model, a.category, a.partNo, a.name, a.applicable, a.ndp, a.mrp, a.khg, a.price, a.margin]);
    });
    await audit(req.user.id, 'accessories_upload', 'accessories', null, { rows: rows.length, models });
    res.json({ ok: true, rows: rows.length, models });
  } catch (e) { next(e); }
});
r.get('/models', async (req, res) => res.json((await engineData()).variants.map((v) => v.model).filter((m, i, a) => a.indexOf(m) === i)));

/* ---------- users ---------- */
r.get('/users', adminOnly, async (req, res) => res.json((await q('SELECT id, name, username, role, branch, active, created_at FROM users ORDER BY name')).rows));
r.post('/users', adminOnly, async (req, res) => {
  const { name, username, password, role, branch } = req.body || {};
  if (!name || !username || !password || !['admin', 'manager', 'sc'].includes(role)) return res.status(400).json({ error: 'name, username, password and role are required' });
  if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
  try {
    const row = (await q('INSERT INTO users (name, username, password_hash, role, branch) VALUES ($1,$2,$3,$4,$5) RETURNING id', [name, username, bcrypt.hashSync(password, 10), role, branch || null])).rows[0];
    await audit(req.user.id, 'user_create', 'user', row.id, { username, role }); res.status(201).json(row);
  } catch (e) { if (e.code === '23505') return res.status(400).json({ error: 'Username already exists' }); throw e; }
});
r.put('/users/:id', adminOnly, async (req, res) => {
  const { name, role, branch, active, password } = req.body || {};
  const sets = [], p = [];
  const add = (k, v) => { p.push(v); sets.push(`${k}=$${p.length}`); };
  if (name !== undefined) add('name', name);
  if (role !== undefined) { if (!['admin', 'manager', 'sc'].includes(role)) return res.status(400).json({ error: 'bad role' }); add('role', role); }
  if (branch !== undefined) add('branch', branch);
  if (active !== undefined) add('active', !!active);
  if (password) { if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' }); add('password_hash', bcrypt.hashSync(password, 10)); }
  if (!sets.length) return res.status(400).json({ error: 'nothing to update' });
  p.push(req.params.id);
  await q(`UPDATE users SET ${sets.join(', ')} WHERE id=$${p.length}`, p);
  await audit(req.user.id, 'user_update', 'user', req.params.id, { name, role, branch, active, passwordReset: !!password }); res.json({ ok: true });
});
r.get('/audit', adminOnly, async (req, res) => res.json((await q('SELECT a.*, u.name FROM audit_log a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.at DESC LIMIT 300')).rows));
export default r;
