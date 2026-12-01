/* Loads the KHG price list, rates, schemes, EW prices and accessories from seed/seed.json
   and creates the first admin user.  Safe to re-run: use --force to overwrite existing data. */
import { readFileSync } from 'node:fs';
import bcrypt from 'bcryptjs';
import { pool, tx } from './db.js';
import { migrate } from './migrate.js';

export async function seed({ force = false } = {}) {
  await migrate();
  const S = JSON.parse(readFileSync(new URL('../seed/seed.json', import.meta.url), 'utf8'));
  const { rows } = await pool.query('SELECT count(*)::int n FROM variants');
  if (rows[0].n > 0 && !force) { console.log('data already present – use --force to reload'); }
  else await tx(async (c) => {
    await c.query('TRUNCATE variants, schemes, accessories RESTART IDENTITY CASCADE');
    for (const [k, v] of Object.entries({ rates: S.rates, scheme_cfg: S.schemeCfg, ew_prices: S.ewPrices, ew_plans: S.ewPlans })) {
      await c.query('INSERT INTO settings (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()', [k, JSON.stringify(v)]);
    }
    let i = 0;
    for (const v of S.variants) {
      await c.query(`INSERT INTO variants (model,fuel,cc,trans,variant,code,dpc,dm,ex,sot,rmk,kit,usage,seats,ew_group,ew_ft,scheme_key,sort)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
      [v.model, v.fuel, v.cc, v.trans, v.variant, v.code, v.dpc, v.dm, v.ex, v.sot, v.rmk, v.kit, v.usage, v.seats || 5, v.ewGroup, v.ewFt, v.schemeKey, i++]);
    }
    for (const s of S.schemes) {
      await c.query('INSERT INTO schemes (key,model,trim,gst,cash,diw,exch,scrap,upg,govt,corp,rur,sort,models,fuels,has_any,has_not) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)',
        [s.key, s.model, s.trim, s.gst, s.cash, s.diw, s.exch, s.scrap, s.upg, s.govt, s.corp, s.rur, s.sort || 0, s.models || '', s.fuels || '', s.has_any || '', s.has_not || '']);
    }
    for (const a of S.accessories) {
      await c.query('INSERT INTO accessories (model,category,part_no,name,applicable,ndp,mrp,khg,price,margin) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
        [a.model, a.category, a.partNo, a.name, a.applicable, a.ndp, a.mrp, a.khg, a.price, a.margin]);
    }
    console.log(`loaded ${S.variants.length} variants, ${S.schemes.length} schemes, ${S.accessories.length} accessories`);
  });
  const u = await pool.query('SELECT count(*)::int n FROM users');
  if (u.rows[0].n === 0) {
    const pw = process.env.ADMIN_PASSWORD || 'ChangeMe@123';
    await pool.query('INSERT INTO users (name, username, password_hash, role) VALUES ($1,$2,$3,$4)', ['Administrator', 'admin', bcrypt.hashSync(pw, 10), 'admin']);
    console.log(`created user admin / ${pw}  (change it after first login)`);
  }
}
if (import.meta.url === `file://${process.argv[1]}`) {
  seed({ force: process.argv.includes('--force') }).then(() => pool.end()).catch((e) => { console.error(e); process.exit(1); });
}
