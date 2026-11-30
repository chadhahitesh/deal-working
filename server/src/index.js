import express from 'express';
import 'express-async-errors';
import helmet from 'helmet';
import cors from 'cors';
import 'dotenv/config';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import authRoutes from './routes/auth.js';
import catalogRoutes from './routes/catalog.js';
import dealRoutes from './routes/deals.js';
import adminRoutes from './routes/admin.js';
import billingRoutes from './routes/billing.js';

export function createApp() {
  const app = express();
  app.use(helmet({ contentSecurityPolicy: false }));
  if (process.env.CORS_ORIGIN) app.use(cors({ origin: process.env.CORS_ORIGIN.split(',') }));
  app.use(express.json({ limit: '5mb' }));
  app.get('/api/health', (req, res) => res.json({ ok: true }));
  app.use('/api/auth', authRoutes);
  app.use('/api', catalogRoutes);
  app.use('/api/deals', dealRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/billing', billingRoutes);
  // serve the built React app
  const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../client/dist');
  if (existsSync(dist)) {
    app.use(express.static(dist));
    app.get(/^\/(?!api).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
  }
  app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    if (err.status && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error(err); res.status(500).json({ error: 'Something went wrong on the server' });
  });
  return app;
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const port = process.env.PORT || 4000;
  createApp().listen(port, () => console.log(`KHG Deal Desk on http://localhost:${port}`));
}
