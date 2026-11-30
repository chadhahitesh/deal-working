import { readFileSync } from 'node:fs';
import { pool } from './db.js';
export async function migrate() {
  await pool.query(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
}
if (import.meta.url === `file://${process.argv[1]}`) {
  migrate().then(() => { console.log('schema ready'); return pool.end(); }).catch((e) => { console.error(e); process.exit(1); });
}
