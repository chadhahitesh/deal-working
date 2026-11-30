import pg from 'pg';
import 'dotenv/config';
pg.types.setTypeParser(1700, (v) => (v === null ? null : parseFloat(v))); // NUMERIC -> number
export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL || 'postgres://khg:khg@localhost:5432/khg_dealdesk', max: Number(process.env.PG_POOL_MAX) || (process.env.VERCEL ? 3 : 10) });
export const q = (text, params) => pool.query(text, params);
export async function tx(fn) {
  const c = await pool.connect();
  try { await c.query('BEGIN'); const r = await fn(c); await c.query('COMMIT'); return r; }
  catch (e) { await c.query('ROLLBACK'); throw e; }
  finally { c.release(); }
}
export async function audit(userId, action, entity, entityId, detail) {
  await q('INSERT INTO audit_log (user_id, action, entity, entity_id, detail) VALUES ($1,$2,$3,$4,$5)', [userId, action, entity, entityId == null ? null : String(entityId), detail ? JSON.stringify(detail) : null]);
}
