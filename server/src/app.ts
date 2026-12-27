import express, { type Express } from 'express';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { openDb, migrate, type DB } from './db/client.js';
import { appCors } from './middleware/app-cors.js';
import { errorHandler } from './middleware/error-handler.js';
import { rateLimit } from './middleware/rate-limit.js';
import { requireAuth } from './middleware/require-auth.js';
import { authRoutes } from './routes/auth.routes.js';
import { passwordResetRoutes } from './routes/password-reset.routes.js';
import { adminRoutes } from './routes/admin.routes.js';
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
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'geolocation=(self), microphone=(), camera=()');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' data: blob: https://*.supabase.co; font-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self' https://*.supabase.co; manifest-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    );
    if (process.env.NODE_ENV === 'production') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });
  if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);
  app.use(rateLimit({ name: 'global', windowMs: 60_000, max: 300 }));

  app.use('/api/v1', appCors());

  app.get('/healthz', (_req, res) => {
    res.json({ ok: true });
  });

  const auth = requireAuth(ctx.jwtSecret);
  app.use('/api/v1/auth', authRoutes(ctx));
  app.use('/api/v1/auth', passwordResetRoutes(ctx));
  app.use('/api/v1/admin', requireAuth(ctx.jwtSecret), adminRoutes(ctx));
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