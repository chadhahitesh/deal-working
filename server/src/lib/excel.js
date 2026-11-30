import ExcelJS from 'exceljs';
const RS = '#,##,##0;(#,##,##0);-';
const NAVY = 'FF002C5F';

export async function pricelistWorkbook(list, user) {
  const wb = new ExcelJS.Workbook(); wb.creator = 'KHG Deal Desk';
  const internal = user.role !== 'sc';
  const cols = [['Model', 'model', 24], ['Variant', 'variant', 30], ['Fuel', 'fuelName', 9], ['Trans.', 'trans', 7], ['Ex-Showroom', 'ex', 13, RS], ['TCS', 'tcs', 9, RS],
    ['Insurance', 'ins', 11, RS], ['Insurer', 'insurer', 18], ['RTO Individual', 'rtoi', 12, RS], ['RTO Corporate', 'rtoc', 12, RS], ['EW', 'ew', 10, RS],
    ['SOT', 'sot', 10, RS], ['RMK', 'rmk', 9, RS], ['Taxi fitment', 'fit', 10, RS], ['ON-ROAD INDIVIDUAL', 'onroadInd', 14, RS], ['ON-ROAD CORPORATE', 'onroadCorp', 14, RS], ['Taxi insurance', 'taxiIns', 11, RS], ['ON-ROAD TAXI', 'onroadTaxi', 14, RS],
    ['Hyundai offer (all customers)', 'cashoff', 12, RS]];
  if (internal) cols.push(['DM (pre-GST)', 'dmv', 11, RS], ['Insurance payout', 'icomm', 11, RS], ['Max discount at zero margin', 'maxdis', 13, RS]);
  const models = [...new Set(list.map((x) => x.model))];
  const all = wb.addWorksheet('All models');
  const sheet = (ws, rows, title) => {
    ws.addRow([title]).font = { bold: true, size: 14, color: { argb: NAVY } };
    ws.addRow([`Generated ${new Date().toLocaleString('en-IN')} · insurance = highest of all insurers, same 7-cover pack · RTO on Hyundai stated ex-showroom`]).font = { italic: true, size: 9 };
    const h = ws.addRow(cols.map((c) => c[0]));
    h.eachCell((c) => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } }; c.alignment = { wrapText: true, vertical: 'middle' }; });
    h.height = 32;
    rows.forEach((p) => ws.addRow(cols.map((c) => p[c[1]] ?? '')));
    cols.forEach((c, i) => { ws.getColumn(i + 1).width = c[2]; if (c[3]) ws.getColumn(i + 1).numFmt = c[3]; });
    ws.views = [{ state: 'frozen', ySplit: 3, xSplit: 2 }];
    ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3, column: cols.length } };
  };
  sheet(all, list, 'Kundan Hyundai – On-road Price List');
  models.forEach((m) => sheet(wb.addWorksheet(m.slice(0, 30).replace(/[\\/*?:[\]]/g, '')), list.filter((x) => x.model === m), `Kundan Hyundai – ${m}`));
  return wb;
}

async function readFirstSheet(buf) {
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf);
  const ws = wb.worksheets[0];
  const rows = [];
  ws.eachRow({ includeEmpty: false }, (row) => rows.push(Array.from(row.values).slice(1).map((v) => (v && typeof v === 'object' ? (v.result ?? v.text ?? v.richText?.map((t) => t.text).join('') ?? '') : v))));
  return rows;
}
const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
function findHeader(rows, needles) {
  for (let i = 0; i < Math.min(rows.length, 30); i++) {
    const r = rows[i].map(norm);
    if (needles.every((n) => r.some((c) => c.includes(n)))) return i;
  }
  return -1;
}
const col = (hdr, ...names) => { const h = hdr.map(norm); for (const n of names) { const i = h.findIndex((c) => c === n || c.includes(n)); if (i >= 0) return i; } return -1; };

/* Hyundai Field Price Structure: Spec Code, Dealer Purchase Cost, Total Dealer Margin, Ex S/R Price */
export async function parseHyundaiPriceList(buf) {
  const rows = await readFirstSheet(buf);
  const hi = findHeader(rows, ['speccode', 'exsr']);
  if (hi < 0) throw Object.assign(new Error('Could not find the header row (needs "Spec Code" and "Ex S/R Price" columns)'), { status: 400 });
  const h = rows[hi];
  const ci = { code: col(h, 'speccode'), dpc: col(h, 'dealerpurchasecost'), dm: col(h, 'totaldealermargin'), ex: col(h, 'exsrprice'), name: col(h, 'variantname'), model: col(h, 'model'), variant: col(h, 'variant') };
  if (ci.dpc < 0 || ci.dm < 0) throw Object.assign(new Error('Need "Dealer Purchase Cost" and "Total Dealer Margin" columns'), { status: 400 });
  return rows.slice(hi + 1).filter((r) => r[ci.code] && typeof r[ci.ex] === 'number').map((r) => ({
    code: String(r[ci.code]).trim(), dpc: Number(r[ci.dpc]), dm: Number(r[ci.dm]), ex: Math.round(Number(r[ci.ex])), name: r[ci.name] ?? '', model: r[ci.model] ?? '', variant: r[ci.variant] ?? '' }));
}

export async function parseSchemes(buf) {
  const rows = await readFirstSheet(buf);
  const hi = findHeader(rows, ['schemekey', 'cash']);
  if (hi < 0) throw Object.assign(new Error('Header row must have "Scheme key" and "Cash" columns – download the current schemes to use as template'), { status: 400 });
  const h = rows[hi];
  const ci = { key: col(h, 'schemekey'), model: col(h, 'model'), trim: col(h, 'trim'), gst: col(h, 'gst'), cash: col(h, 'cash'), diw: col(h, 'diwali', 'festival'),
    exch: col(h, 'exchange'), scrap: col(h, 'scrappage'), upg: col(h, 'upgrade'), govt: col(h, 'government', 'govt'), corp: col(h, 'corporate'), rur: col(h, 'rural') };
  const n = (r, k) => (ci[k] >= 0 ? Number(r[ci[k]]) || 0 : 0);
  return rows.slice(hi + 1).filter((r) => r[ci.key]).map((r) => ({ key: String(r[ci.key]).trim(), model: r[ci.model] ?? '', trim: r[ci.trim] ?? '',
    gst: n(r, 'gst') > 1 ? n(r, 'gst') / 100 : n(r, 'gst'), cash: n(r, 'cash'), diw: n(r, 'diw'), exch: n(r, 'exch'), scrap: n(r, 'scrap'), upg: n(r, 'upg'), govt: n(r, 'govt'), corp: n(r, 'corp'), rur: n(r, 'rur') }));
}

export async function parseAccessories(buf) {
  const rows = await readFirstSheet(buf);
  const hi = findHeader(rows, ['model', 'partno']);
  if (hi < 0) throw Object.assign(new Error('Header row must have "Model" and "Part No" columns'), { status: 400 });
  const h = rows[hi];
  const ci = { model: col(h, 'model'), cat: col(h, 'category'), part: col(h, 'partno'), name: col(h, 'partname', 'name', 'description'), app: col(h, 'applicable'),
    ndp: col(h, 'ndp'), mrp: col(h, 'mrp'), khg: col(h, 'khgprice', 'sellingprice') };
  return rows.slice(hi + 1).filter((r) => r[ci.model] && r[ci.part]).map((r) => {
    const ndp = Number(r[ci.ndp]) || 0, mrp = Number(r[ci.mrp]) || 0, khg = ci.khg >= 0 ? Number(r[ci.khg]) || 0 : 0;
    const price = Math.round(khg || mrp);
    return { model: String(r[ci.model]).trim(), category: r[ci.cat] || 'Other', partNo: String(r[ci.part]).trim(), name: String(r[ci.name] ?? '').trim(),
      applicable: r[ci.app] || 'All', ndp, mrp, khg, price, margin: Math.round(price / 1.18 - ndp) };
  });
}

export async function schemesWorkbook(rows) {
  const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('Hyundai Schemes');
  ws.addRow(['Scheme key', 'Model', 'Trim group', 'GST rate', 'Cash Discount', 'Festival / Diwali bonus', 'Exchange', 'Scrappage', 'Upgrade', 'Government', 'Corporate', 'Rural'])
    .eachCell((c) => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } }; });
  rows.forEach((s) => ws.addRow([s.key, s.model, s.trim, s.gst, s.cash, s.diw, s.exch, s.scrap, s.upg, s.govt, s.corp, s.rur]));
  ws.columns.forEach((c, i) => { c.width = [16, 24, 32][i] || 12; });
  return wb;
}
