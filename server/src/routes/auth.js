import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { q, audit } from '../db.js';
import { sign, requireAuth } from '../auth.js';
const r = Router();
r.post('/login', async (req, res) => {
  const { username, password } = req.body || {};
  const u = (await q('SELECT * FROM users WHERE lower(username)=lower($1) AND active', [username || ''])).rows[0];
  if (!u || !bcrypt.compareSync(password || '', u.password_hash)) return res.status(401).json({ error: 'Wrong username or password' });
  await audit(u.id, 'login', 'user', u.id);
  res.json({ token: sign(u), user: { id: u.id, name: u.name, role: u.role, branch: u.branch, username: u.username } });
});
r.get('/me', requireAuth, (req, res) => res.json({ user: req.user }));
r.post('/password', requireAuth, async (req, res) => {
  const { current, next } = req.body || {};
  const u = (await q('SELECT * FROM users WHERE id=$1', [req.user.id])).rows[0];
  if (!u || !bcrypt.compareSync(current || '', u.password_hash)) return res.status(400).json({ error: 'Current password is wrong' });
  if (!next || next.length < 8) return res.status(400).json({ error: 'New password must be at least 8 characters' });
  await q('UPDATE users SET password_hash=$1 WHERE id=$2', [bcrypt.hashSync(next, 10), u.id]);
  await audit(u.id, 'password_change', 'user', u.id);
  res.json({ ok: true });
});
export default r;
