/* Maps price-list variants onto Hyundai offer rows.  Each offer row carries a rule (models / fuels / has_any / has_not);
   rows are tried in sheet order and the first match wins, so put the specific trims above the "rest of the trims" row. */
const n = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9+()]/g, '');
const list = (s) => String(s ?? '').split(/[,|;]/).map(n).filter(Boolean);

export const hasRule = (s) => list(s.models).length > 0;
export function matches(s, v) {
  const models = list(s.models);
  if (!models.length || !models.includes(n(v.model))) return false;
  const fuels = list(s.fuels); if (fuels.length && !fuels.includes(n(v.fuel))) return false;
  const name = n(v.variant);
  const any = list(s.has_any ?? s.hasAny); if (any.length && !any.some((x) => name.includes(x))) return false;
  const not = list(s.has_not ?? s.hasNot); if (not.length && not.some((x) => name.includes(x))) return false;
  return true;
}
/* -> { map: Map(variantId -> key), unmatched: [variants], changed: [{id, vehicle, from, to}], counts: {key: n} } */
export function planMapping(schemes, variants) {
  const ruled = schemes.filter(hasRule);
  const map = new Map(), unmatched = [], changed = [], counts = {};
  if (!ruled.length) return { map, unmatched, changed, counts, ruled: 0 };
  const fallback = schemes.find((s) => s.key === 'NONE') ? 'NONE' : null;
  for (const v of variants) {
    const hit = ruled.find((s) => matches(s, v));
    const to = hit ? hit.key : fallback;
    if (!hit) unmatched.push({ id: v.id, vehicle: `${v.model} ${v.variant}`, fuel: v.fuel });
    map.set(v.id, to); counts[to ?? '(none)'] = (counts[to ?? '(none)'] || 0) + 1;
    const from = v.scheme_key ?? v.schemeKey ?? null;
    if (from !== to) changed.push({ id: v.id, vehicle: `${v.model} ${v.variant}`, from, to });
  }
  return { map, unmatched, changed, counts, ruled: ruled.length };
}
