/* KHG sales branches and the initials used in deal numbers: KHG-<initials>-<YYMM>-<running no.> */
export const BRANCHES = [
  { name: 'Chinchwad', code: 'CHW' },
  { name: 'Chakan-Chimbli', code: 'CKN' },
  { name: 'Bavdhan', code: 'BVD' },
  { name: 'Pimple Saudagar', code: 'PSD' },
];
export const BRANCH_NAMES = BRANCHES.map((b) => b.name);
export const branchCode = (name) => BRANCHES.find((b) => b.name === name)?.code || 'HO';
/* prefix for a deal number, e.g. KHG-CHW-2611- */
export function dealPrefix(branch, date = new Date()) {
  const yymm = `${String(date.getFullYear()).slice(2)}${String(date.getMonth() + 1).padStart(2, '0')}`;
  return `KHG-${branchCode(branch)}-${yymm}-`;
}
export const dealNumber = (prefix, n) => `${prefix}${String(n).padStart(4, '0')}`;
