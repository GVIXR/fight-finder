import { Router } from 'express';
import { requireUser } from '../lib/users.js';
import { wrap, type Ctx } from './context.js';

export function notificationsRoutes(ctx: Ctx): Router {
  const r = Router();

  r.get(
    '/',
    wrap(async (req, res) => {
      const me = requireUser(ctx.db, req.user!.id);
      const rows = ctx.db
        .prepare(
          `SELECT id, type, payload, read_at, created_at FROM notifications
           WHERE user_id = ? ORDER BY id DESC LIMIT 50`,
        )
        .all(me.id) as { id: number; type: string; payload: string; read_at: string | null; created_at: string }[];
      const unread = rows.filter((n) => n.read_at == null).length;
      res.json({
        unread,
        notifications: rows.map((n) => ({
          id: n.id,
          type: n.type,
          payload: JSON.parse(n.payload || '{}') as Record<string, unknown>,
          read: n.read_at != null,
          createdAt: n.created_at,
        })),
      });
    }),
  );

  r.post(
    '/read-all',
    wrap(async (req, res) => {
      const me = requireUser(ctx.db, req.user!.id);
      ctx.db.prepare(`UPDATE notifications SET read_at = datetime('now') WHERE user_id = ? AND read_at IS NULL`).run(me.id);
      res.json({ ok: true });
    }),
  );

  return r;
}