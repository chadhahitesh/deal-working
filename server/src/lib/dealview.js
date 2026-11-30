/* Role filtering for deal results */
export function dealForRole(result, user) {
  if (user.role !== 'sc') return result;
  const r = structuredClone(result);
  delete r.kittyLines; delete r.kittySheet; delete r.margin; delete r.insurancePayout; delete r.totalEarning; delete r.hsup; delete r.dShare;
  delete r.exShowroomDiscountPreGst;
  if (r.insurance) { delete r.insurance.payout; delete r.insurance.payoutPct; }
  r.decision = r.decision === 'APPROVE' ? 'Within limit' : r.decision === 'FIX' ? 'Fix: discount below Hyundai offers' : 'Needs manager approval';
  r.flags = (r.flags || []).filter((f) => !/MD approval/.test(f));
  return r;
}
export function dealRowForRole(d, user) {
  if (user.role !== 'sc') return d;
  const x = { ...d }; delete x.margin; delete x.payout; delete x.snapshot;
  if (x.result) x.result = dealForRole(x.result, user);
  return x;
}
