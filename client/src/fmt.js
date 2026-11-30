export const inr = (n) => (n === null || n === undefined || n === '' || Number.isNaN(n) ? '–' : (Math.round(n) < 0 ? '− ' : '') + '₹' + Math.abs(Math.round(n)).toLocaleString('en-IN'));
export const inrP = (n) => (n === null || n === undefined || n === '' ? '-' : (Math.round(n) < 0 ? '- ' : '') + 'Rs. ' + Math.abs(Math.round(n)).toLocaleString('en-IN'));
export const pct = (n, d = 1) => (n === null || n === undefined ? '–' : `${Math.round(n * 100 * 10 ** d) / 10 ** d}%`);
export const date = (d) => new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
export const dateTime = (d) => new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
export const parseNum = (s) => { const v = parseFloat(String(s ?? '').replace(/[^0-9.\-]/g, '')); return Number.isFinite(v) ? v : 0; };
export const FUEL = { P: 'Petrol', D: 'Diesel', C: 'CNG', E: 'Electric' };
