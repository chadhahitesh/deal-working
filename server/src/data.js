/* Loads engine data from the DB (cached; cleared whenever Admin changes anything). */
import { q } from './db.js';
import { priceVariant } from '../../shared/engine.js';
let cache = null;
export const invalidate = () => { cache = null; };
const camel = (v) => ({ id: v.id, model: v.model, fuel: v.fuel, cc: v.cc, trans: v.trans, variant: v.variant, code: v.code, dpc: v.dpc, dm: v.dm, ex: v.ex,
  sot: v.sot, rmk: v.rmk, kit: v.kit, usage: v.usage, seats: v.seats, ewGroup: v.ew_group, ewFt: v.ew_ft, schemeKey: v.scheme_key, active: v.active });
export async function engineData() {
  if (cache) return cache;
  const s = Object.fromEntries((await q('SELECT key, value FROM settings')).rows.map((r) => [r.key, r.value]));
  const schemes = (await q('SELECT * FROM schemes ORDER BY sort, key')).rows;
  const variants = (await q('SELECT * FROM variants ORDER BY sort, id')).rows.map(camel);
  cache = { rates: s.rates, schemeCfg: s.scheme_cfg, ewPrices: s.ew_prices, ewPlans: s.ew_plans, schemes, variants };
  return cache;
}
export async function pricedList({ activeOnly = true } = {}) {
  const d = await engineData();
  return d.variants.filter((v) => !activeOnly || v.active).map((v) => withTaxi(priceVariant(v, d), v, d));
}
/* models that can also be registered as taxi (Aura) get the taxi price alongside */
export function withTaxi(p, v, d) {
  if (p.taxi || !p.taxiAllowed) return p;
  const t = priceVariant(v, d, { usage: 'Taxi' });
  return { ...p, taxiIns: t.ins, taxiRto: t.rtoi, taxiFit: t.fit, taxiPdisc: t.pdisc, onroadTaxi: t.onroadInd };
}
/* fields a sales consultant must not see */
const INTERNAL = ['dpc', 'dm', 'dmv', 'tmar', 'icomm', 'comm', 'pdisc', 'pod', 'pins', 'ihead', 'hsup', 'maxdis', 'ewc', 'sotc', 'gstAmt', 'maxd'];
export const forRole = (row, user) => {
  if (user.role !== 'sc') return row;
  const r = { ...row }; INTERNAL.forEach((k) => delete r[k]); return r;
};
