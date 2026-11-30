import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { inrP } from './fmt.js';
import { HOSTED, saveFile } from './api.js';
/* Customer deal sheet PDF in the KHG Particulars / Discount / Net Price format */
export function dealPdf({ r, info, dealNo, internal }) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const W = doc.internal.pageSize.getWidth(), M = 40;
  doc.setFillColor(0, 44, 95); doc.rect(0, 0, W, 70, 'F');
  doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.text('Kundan Hyundai', M, 32);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.text('Kundan Cars Pvt Ltd  |  Deal Sheet', M, 50);
  if (dealNo) { doc.setFontSize(9); doc.text(`Deal No: ${dealNo}`, W - M, 50, { align: 'right' }); }
  doc.setTextColor(23, 32, 43);
  const half = Math.ceil(info.length / 2), rows = [];
  for (let i = 0; i < half; i++) rows.push([info[i][0], info[i][1], info[i + half]?.[0] || '', info[i + half]?.[1] || '']);
  autoTable(doc, { startY: 86, body: rows, theme: 'plain', margin: { left: M, right: M }, styles: { fontSize: 9.5, cellPadding: 3 },
    columnStyles: { 0: { textColor: [90, 102, 118], cellWidth: 95 }, 2: { textColor: [90, 102, 118], cellWidth: 95 }, 1: { fontStyle: 'bold' }, 3: { fontStyle: 'bold' } } });
  const G = [28, 122, 75], v = (x) => (x ? inrP(x) : '-');
  const body = [];
  r.PART.forEach(([l, x]) => body.push([l, v(x)]));
  if (r.actInsurance != null) body.push([{ content: 'Act Insurance (policy premium)', styles: { textColor: [90, 102, 118], fontStyle: 'italic' } }, { content: inrP(r.actInsurance), styles: { textColor: [90, 102, 118] } }]);
  body.push([{ content: 'Total', styles: { fontStyle: 'bold', fillColor: [233, 237, 242] } }, { content: inrP(r.total), styles: { fontStyle: 'bold', fillColor: [233, 237, 242] } }]);
  body.push([{ content: 'Discount', colSpan: 2, styles: { fontStyle: 'bold', textColor: [255, 255, 255], fillColor: [0, 44, 95] } }]);
  r.DISC.forEach(([l, x]) => body.push([l, { content: v(x), styles: { textColor: G } }]));
  body.push([{ content: 'Total Discount', styles: { fontStyle: 'bold', textColor: G } }, { content: inrP(r.totalDiscount), styles: { fontStyle: 'bold', textColor: G } }]);
  body.push([{ content: 'Net Price to Customer', styles: { fontStyle: 'bold', fillColor: [23, 32, 43], textColor: [255, 255, 255], fontSize: 12 } },
    { content: inrP(r.net), styles: { fontStyle: 'bold', fillColor: [23, 32, 43], textColor: [255, 255, 255], fontSize: 12 } }]);
  autoTable(doc, { startY: doc.lastAutoTable.finalY + 12, head: [['Particulars', 'Amount']], body, theme: 'grid', margin: { left: M, right: M },
    headStyles: { fillColor: [0, 44, 95], textColor: 255 }, styles: { fontSize: 10, cellPadding: 5, lineColor: [216, 222, 230] }, columnStyles: { 1: { halign: 'right', cellWidth: 150 } } });
  if (internal && r.margin !== undefined) {
    autoTable(doc, { startY: doc.lastAutoTable.finalY + 14, head: [[{ content: 'For office use (not for customer)', colSpan: 2 }]], theme: 'grid', margin: { left: M, right: M },
      headStyles: { fillColor: [233, 237, 242], textColor: [23, 32, 43] }, styles: { fontSize: 9.5, cellPadding: 4 }, columnStyles: { 1: { halign: 'right', cellWidth: 150 } },
      body: [['Discount kitty available', inrP(r.kitty)], ['Kitty balance', inrP(r.balance)], ['Net deal margin (excl. payout)', inrP(r.margin)],
        ['+ Insurance payout', inrP(r.insurancePayout)], ['Total earning incl. payout', inrP(r.totalEarning)], ['Decision', r.decision]] });
  }
  if (internal && r.kittySheet) {
    const k = r.kittySheet, R = { halign: 'right' }, B = { fontStyle: 'bold', fillColor: [233, 237, 242] };
    const body = [['DM (dealer margin)', inrP(k.dm)], ['GST on DM', inrP(k.dmGst)]];
    body.push([`Difference in insurance vs price list (list ${inrP(k.insListPremium)} - policy ${inrP(k.insPolicyPremium)})`, inrP(k.insDiff)]);
    if (k.uncovered > 0) body.push(['Less: dealer share of offers not covered', '- ' + inrP(k.uncovered)]);
    body.push(['Cash discount (Hyundai HMIL scheme)', inrP(k.cash)], ['Festival discount', inrP(k.festival)]);
    if (k.otherOffers > 0) body.push(['Other Hyundai offers', inrP(k.otherOffers)]);
    body.push([{ content: 'Total kitty', styles: B }, { content: inrP(k.total), styles: B }]);
    body.push(['Discount given', inrP(r.given)], ['Kitty balance', inrP(k.total - r.given)]);
    body.push([{ content: 'Insurance payout (not part of kitty)', styles: B }, { content: inrP(r.insurancePayout), styles: B }]);
    autoTable(doc, { startY: doc.lastAutoTable.finalY + 14, head: [[{ content: 'Kitty sheet (office use)', colSpan: 2 }]], body, theme: 'grid', margin: { left: M, right: M },
      headStyles: { fillColor: [0, 44, 95], textColor: 255 }, styles: { fontSize: 9.5, cellPadding: 4 }, columnStyles: { 1: { ...R, cellWidth: 150 } } });
  }
  let y = doc.lastAutoTable.finalY + 26;
  if (y > doc.internal.pageSize.getHeight() - 100) { doc.addPage(); y = 60; }
  doc.setFontSize(8.5); doc.setTextColor(90, 102, 118);
  doc.text('Prices as per KHG price list and Hyundai consumer offers in force. RTO on Hyundai stated ex-showroom. Subject to RTO, insurer and HMIL confirmation.', M, y, { maxWidth: W - 2 * M });
  y += 60; doc.setTextColor(23, 32, 43); doc.setFontSize(9.5);
  const cw = (W - 2 * M) / 4;
  ['Customer', 'Sales Consultant', 'Team Leader', 'Sales Manager'].forEach((t, i) => { const x = M + i * cw; doc.line(x, y, x + cw - 24, y); doc.text(t, x, y + 14); });
  const name = (info.find((x) => x[0] === 'Customer')?.[1] || 'Customer').replace(/[^A-Za-z0-9]+/g, '_');
  const fn = `KHG_Deal_${dealNo || name}.pdf`;
  if (HOSTED) saveFile(fn, doc.output('arraybuffer'), 'application/pdf'); else doc.save(fn);
}
