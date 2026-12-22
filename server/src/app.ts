import express, { type Express } from 'express';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { openDb, migrate, type DB } from './db/client.js';
import { errorHandler } from './middleware/error-handler.js';
import { rateLimit } from './middleware/rate-limit.js';
import { requireAuth } from './middleware/require-auth.js';
import { authRoutes } from './routes/auth.routes.js';
import { communitiesRoutes } from './routes/communities.routes.js';
import { eventsRoutes } from './routes/events.routes.js';
import { fightersRoutes } from './routes/fighters.routes.js';
import { matchingRoutes } from './routes/matching.routes.js';
import { messagesRoutes } from './routes/messages.routes.js';
import { moderationRoutes } from './routes/moderation.routes.js';
import { notificationsRoutes } from './routes/notifications.routes.js';
import { sparringRoutes } from './routes/sparring.routes.js';
import type { Ctx } from './routes/context.js';

export interface AppHandle {
  app: Express;
  db: DB;
  close(): void;
}

export function createApp(opts: {
  dbPath: string;
  jwtSecret: string;
  accessTtl: string;
  refreshTtlSec: number;
  minAgeYears?: number;
  webDist?: string;
}): AppHandle {
  const db = openDb(opts.dbPath);
  migrate(db);

  const ctx: Ctx = {
    db,
    jwtSecret: opts.jwtSecret,
    accessTtl: opts.accessTtl,
    refreshTtlSec: opts.refreshTtlSec,
    minAgeYears: opts.minAgeYears ?? 18,
  };

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '128kb' }));
  if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);
  app.use(rateLimit({ name: 'global', windowMs: 60_000, max: 300 }));

  app.get('/healthz', (_req, res) => {
    res.json({ ok: true });
  });

  const auth = requireAuth(ctx.jwtSecret);
  app.use('/api/v1/auth', authRoutes(ctx));
  // All data routes require auth: privacy-first MVP (no public scraping of fighters).
  app.use('/api/v1/fighters', auth, fightersRoutes(ctx));
  app.use('/api/v1/matching', auth, matchingRoutes(ctx));
  app.use('/api/v1/sparring', auth, sparringRoutes(ctx));
  app.use('/api/v1/messages', auth, messagesRoutes(ctx));
  app.use('/api/v1/notifications', auth, notificationsRoutes(ctx));
  app.use('/api/v1/moderation', auth, moderationRoutes(ctx));
  app.use('/api/v1/communities', auth, communitiesRoutes(ctx));
  app.use('/api/v1/events', auth, eventsRoutes(ctx));

  // Static frontend (production single-origin deployment).
  const webDist = opts.webDist ?? path.resolve(import.meta.dirname, '../../web/dist');
  if (existsSync(webDist)) {
    app.use(express.static(webDist));
    app.get(/^\/(?!api\/).*/, (_req, res) => {
      res.sendFile(path.join(webDist, 'index.html'));
    });
  }

  app.use(errorHandler);

  return {
    app,
    db,
    close() {
      db.close();
    },
  };
}