import { Router } from 'express';
import { q } from '../db.js';
import { requireAuth, isManager } from '../auth.js';
import { engineData, pricedList, forRole } from '../data.js';
import { pricelistWorkbook } from '../lib/excel.js';
import { BRANCHES, BRANCH_NAMES } from '../../../shared/branches.js';
import { dealCalc } from '../../../shared/engine.js';
import ExcelJS from 'exceljs';
const r = Router();
r.use(requireAuth);
/* vehicle picker + offers + settings needed by the deal screen */
r.get('/catalog', async (req, res) => {
  const d = await engineData();
  const list = await pricedList();
  res.json({
    variants: list.map((p) => forRole({ id: p.id, model: p.model, fuel: p.fuel, fuelName: p.fuelName, trans: p.trans, variant: p.variant, usage: p.usage,
      ex: p.ex, gstr: p.gstr, tcs: p.tcs, ins: p.ins, rtoi: p.rtoi, rtoc: p.rtoc, bh: p.bh, ew: p.ew, ewPlan: p.ewPlan, sot: p.sot, rmk: p.rmk, kit: p.kit, fit: p.fit,
      icat: p.icat, insurer: p.insurer, pdisc: p.pdisc, dmv: p.dmv, scheme: p.scheme, taxiAllowed: p.taxiAllowed, taxiIns: p.taxiIns, taxiRto: p.taxiRto, taxiFit: p.taxiFit, taxiPdisc: p.taxiPdisc, onroadTaxi: p.onroadTaxi }, req.user)),
    schemeCfg: d.schemeCfg,
    branches: BRANCH_NAMES, branchCodes: BRANCHES,
  });
});
r.get('/accessories', async (req, res) => {
  const rows = (await q('SELECT id, model, category, part_no, name, applicable, price' + (isManager(req.user) ? ', ndp, margin' : '') +
    ' FROM accessories WHERE model=$1 ORDER BY category, name', [req.query.model || ''])).rows;
  res.json(rows);
});
r.get('/pricelist', async (req, res) => {
  const list = (await pricedList()).map((p) => forRole(p, req.user));
  if (req.query.format === 'xlsx') {
    const wb = await pricelistWorkbook(list, req.user);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="KHG_Price_List_${new Date().toISOString().slice(0, 10)}.xlsx"`);
    await wb.xlsx.write(res); return res.end();
  }
  res.json(list);
});

const KITTY_COLS = [['Model', 'model', 24], ['Variant', 'variant', 30], ['Fuel', 'fuelName', 9], ['Trans.', 'trans', 7], ['Ex-showroom', 'ex', 13], ['GST rate', 'gstr', 9], ['DM (pre-GST)', 'dm', 12], ['GST on DM', 'dmGst', 11],
  ['Insurance diff vs price list', 'insDiff', 14], ['Less: dealer share of offers (incl. GST)', 'dealerShare', 14], ['Cash discount (HMIL)', 'cash', 13], ['Festival discount', 'festival', 12],
  ['Other offers', 'otherOffers', 11], ['MAX KITTY', 'kitty', 14], ['Insurance payout', 'payout', 13], ['TOTAL incl. insurance payout', 'totalWithPayout', 16]];
const thisMonth = () => new Date().toISOString().slice(0, 7);
async function kittyRows(festival) {
  const d = await engineData(), list = await pricedList();
  return list.map((p) => {
    const out = dealCalc(p, { reg: 'I', insInHouse: true, offers: { cash: true, diw: festival }, ew: true, sot: true, rmk: true, discount: 0, accessories: [] }, d);
    const k = out.kittySheet;
    return { id: p.id, model: p.model, variant: p.variant, fuelName: p.fuelName, trans: p.trans, ex: p.ex, gstr: p.gstr, dm: k.dmFull, dmGst: k.dmFullGst, dealerShare: k.dealerShareGst, insDiff: k.insDiff,
      cash: k.cash, festival: k.festival, otherOffers: k.otherOffers, kitty: k.total, payout: out.insurancePayout, totalWithPayout: k.total + out.insurancePayout };
  });
}
async function saveSnapshot(month, userId) {
  const rows = { base: await kittyRows(false), festival: await kittyRows(true) };
  await q(`INSERT INTO kitty_snapshots (month, rows, saved_by) VALUES ($1,$2,$3)
    ON CONFLICT (month) DO UPDATE SET rows=EXCLUDED.rows, saved_by=EXCLUDED.saved_by, saved_at=now()`, [month, JSON.stringify(rows), userId]);
  return rows;
}
const mgr = (req, res, next) => (isManager(req.user) ? next() : res.status(403).json({ error: 'Not allowed for your role' }));
/* months that can be viewed: every saved month, plus the current one (live) */
r.get('/kitty-report/months', mgr, async (req, res) => {
  const saved = (await q('SELECT month, saved_at FROM kitty_snapshots ORDER BY month DESC')).rows;
  const months = [...new Set([thisMonth(), ...saved.map((x) => x.month)])].sort().reverse();
  res.json({ current: thisMonth(), months: months.map((m) => ({ month: m, savedAt: saved.find((x) => x.month === m)?.saved_at || null })) });
});
/* keep this month's figures as they stand now (also done automatically whenever the current month is opened) */
r.post('/kitty-report/snapshot', mgr, async (req, res) => {
  await saveSnapshot(thisMonth(), req.user.id); res.json({ ok: true, month: thisMonth() });
});
/* Max kitty for every variant: EW + SOT + RMK on, Hyundai cash scheme on, no accessories/finance, policy at practice OD discount.
   ?month=YYYY-MM (default current = live, and saved as that month's snapshot) · ?festival=1 adds the festival bonus · ?format=xlsx */
r.get('/kitty-report', mgr, async (req, res) => {
  const month = /^\d{4}-\d{2}$/.test(req.query.month || '') ? req.query.month : thisMonth(), fest = req.query.festival === '1';
  let rows, savedAt = null;
  if (month === thisMonth()) { const all = await saveSnapshot(month, req.user.id); rows = fest ? all.festival : all.base; savedAt = new Date(); }
  else {
    const snap = (await q('SELECT rows, saved_at FROM kitty_snapshots WHERE month=$1', [month])).rows[0];
    if (!snap) return res.status(404).json({ error: `No kitty figures were saved for ${month}` });
    rows = fest ? snap.rows.festival : snap.rows.base; savedAt = snap.saved_at;
  }
  if (req.query.format === 'xlsx') {
    const wb = new ExcelJS.Workbook(); wb.creator = 'KHG Deal Desk';
    const ws = wb.addWorksheet('Max kitty');
    ws.addRow([`Kundan Hyundai – Max kitty, all models · ${month}`]).font = { bold: true, size: 14, color: { argb: 'FF002C5F' } };
    ws.addRow([`Figures as at ${new Date(savedAt).toLocaleString('en-IN')} · EW + SOT + RMK on, Hyundai cash scheme${fest ? ' + festival bonus' : ''}, no accessories / finance · max kitty excludes the insurance payout; the last column adds it`]).font = { italic: true, size: 9 };
    const h = ws.addRow(KITTY_COLS.map((c) => c[0]));
    h.eachCell((c) => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF002C5F' } }; c.alignment = { wrapText: true, vertical: 'middle' }; }); h.height = 42; h.getCell(14).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFBF8F00' } }; h.getCell(16).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF548235' } };
    rows.forEach((x) => { const row = ws.addRow(KITTY_COLS.map((c) => (c[1] === 'totalWithPayout' ? x.totalWithPayout ?? x.kitty + x.payout : x[c[1]] ?? '')));
      [14, 16].forEach((i) => { const c = row.getCell(i); c.font = { bold: true }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: i === 14 ? 'FFFFF2CC' : 'FFE2EFDA' } }; }); });
    KITTY_COLS.forEach((c, i) => { ws.getColumn(i + 1).width = c[2]; if (i > 3) ws.getColumn(i + 1).numFmt = c[1] === 'gstr' ? '0%' : '#,##,##0;(#,##,##0);-'; });
    ws.views = [{ state: 'frozen', ySplit: 3, xSplit: 2 }]; ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3, column: KITTY_COLS.length } };
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="KHG_Max_Kitty_${month}.xlsx"`);
    await wb.xlsx.write(res); return res.end();
  }
  res.json({ month, savedAt, live: month === thisMonth(), rows });
});
export default r;
