import { Router } from 'express';
import type { RequestHandler } from 'express';
import { z } from 'zod';
import { HttpError, parse } from '../lib/http.js';
import { requireUser } from '../lib/users.js';
import { wrap, type Ctx } from './context.js';

const resolveSchema = z.object({
  action: z.enum(['dismiss', 'suspend']),
  days: z.number().int().min(1).max(365).optional(),
});

export function adminRoutes(ctx: Ctx): Router {
  const r = Router();

  const adminOnly: RequestHandler = (req, _res, next) => {
    try {
      const row = ctx.db.prepare('SELECT is_admin FROM users WHERE id = ?').get(req.user!.id) as
        | { is_admin: number }
        | undefined;
      if (!row?.is_admin) throw new HttpError(403, 'Admin only.');
      next();
    } catch (err) {
      next(err as Error);
    }
  };

  r.get('/reports', adminOnly, wrap(async (_req, res) => {
    const rows = ctx.db
      .prepare(
        `SELECT r.id, r.reporter_id, r.target_kind, r.target_id, r.reason, r.details, r.status, r.created_at,
                rn.nickname AS reporter_nickname,
                tn.nickname AS target_nickname
         FROM reports r
         LEFT JOIN users rn ON rn.id = r.reporter_id
         LEFT JOIN users tn ON tn.id = CASE WHEN r.target_kind = 'user' THEN r.target_id END
         ORDER BY r.id DESC
         LIMIT 200`,
      )
      .all() as Array<{
      id: number;
      reporter_id: number;
      target_kind: string;
      target_id: number;
      reason: string;
      details: string;
      status: string;
      created_at: string;
      reporter_nickname: string;
      target_nickname: string | null;
    }>;
    res.json({ reports: rows });
  }));

  r.post('/reports/:id/resolve', adminOnly, wrap(async (req, res) => {
    const me = requireUser(ctx.db, req.user!.id);
    const id = Number(req.params.id);
    const body = parse(resolveSchema, req.body ?? {});
    const report = ctx.db.prepare('SELECT id, target_kind, target_id, status FROM reports WHERE id = ?').get(id) as
      | { id: number; target_kind: string; target_id: number; status: string }
      | undefined;
    if (!report) throw new HttpError(404, 'Report not found.');
    if (report.status !== 'open') throw new HttpError(409, 'Report already resolved.');

    if (body.action === 'suspend') {
      if (report.target_kind !== 'user') throw new HttpError(400, 'Can only suspend users.');
      const days = body.days ?? 7;
      const until = new Date(Date.now() + days * 86_400_000).toISOString();
      ctx.db.prepare('UPDATE users SET suspended_until = ? WHERE id = ?').run(until, report.target_id);
    }

    ctx.db
      .prepare("UPDATE reports SET status = 'resolved', resolved_by = ?, resolved_at = datetime('now') WHERE id = ?")
      .run(me.id, id);
    res.json({ ok: true });
  }));

  return r;
}