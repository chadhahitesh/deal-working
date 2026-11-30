import jwt from 'jsonwebtoken';
const SECRET = process.env.JWT_SECRET || 'dev-only-secret-change-me';
export const sign = (u) => jwt.sign({ id: u.id, role: u.role, name: u.name, branch: u.branch }, SECRET, { expiresIn: '12h' });
export function requireAuth(req, res, next) {
  const h = req.headers.authorization || '';
  const t = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!t) return res.status(401).json({ error: 'Not signed in' });
  try { req.user = jwt.verify(t, SECRET); next(); } catch { res.status(401).json({ error: 'Session expired – sign in again' }); }
}
export const requireRole = (...roles) => (req, res, next) =>
  roles.includes(req.user?.role) ? next() : res.status(403).json({ error: 'Not allowed for your role' });
export const isManager = (u) => u.role === 'manager' || u.role === 'admin';
