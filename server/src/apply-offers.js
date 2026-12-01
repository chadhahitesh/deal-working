/* Applies the offers in seed/seed.json (schemes + scheme_cfg + variant mapping) to the database in DATABASE_URL, without touching anything else.
   Use when the Admin upload is not reachable:  node src/apply-offers.js */
import { readFileSync } from 'node:fs';
import 'dotenv/config';
import { pool } from './db.js';
import { planMapping } from './lib/schemes.js';

const S = JSON.parse(readFileSync(new URL('../seed/seed.json', import.meta.url), 'utf8'));
const cols = ['key', 'model', 'trim', 'gst', 'cash', 'diw', 'exch', 'scrap', 'upg', 'govt', 'corp', 'rur', 'sort', 'models', 'fuels', 'has_any', 'has_not'];
const txt = ['key', 'model', 'trim', 'models', 'fuels', 'has_any', 'has_not'];
const vars = (await pool.query('SELECT id, model, fuel, variant, scheme_key FROM variants ORDER BY sort, id')).rows;
const plan = planMapping(S.schemes, vars);
const c = await pool.connect();
try {
  await c.query('BEGIN');
  await c.query('DELETE FROM schemes');
  for (const s of S.schemes) await c.query(`INSERT INTO schemes (${cols.join(',')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(',')})`, cols.map((k) => (txt.includes(k) ? (s[k] ?? '') : Number(s[k]) || 0)));
  for (const [id, key] of plan.map) await c.query('UPDATE variants SET scheme_key=$1, updated_at=now() WHERE id=$2 AND scheme_key IS DISTINCT FROM $1', [key, id]);
  const cur = (await c.query("SELECT value FROM settings WHERE key='scheme_cfg'")).rows[0]?.value || {};
  await c.query("UPDATE settings SET value=$1, updated_at=now() WHERE key='scheme_cfg'", [JSON.stringify({ ...cur, ...S.schemeCfg })]);
  await c.query('COMMIT');
  console.log(`applied ${S.schemes.length} offer rows; ${plan.changed.length} variants re-mapped; ${plan.unmatched.length} without a row`);
} catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); await pool.end(); }
