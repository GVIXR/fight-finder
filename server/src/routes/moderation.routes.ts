import { Router } from 'express';
import { parse } from '../lib/http.js';
import { requireUser } from '../lib/users.js';
import { wrap, type Ctx } from './context.js';
import { reportSchema } from './schemas.js';

/**
 * Safety tooling: block/report. Blocks are symmetric-opaque (the blocked user
 * is never told) and apply across discovery, matching, sparring and messaging.
 */
export function moderationRoutes(ctx: Ctx): Router {
  const r = Router();

  r.get(
    '/blocks',
    wrap(async (req, res) => {
      const me = requireUser(ctx.db, req.user!.id);
      const rows = ctx.db
        .prepare(
          `SELECT blocked_id, u.nickname FROM blocks b JOIN users u ON u.id = b.blocked_id WHERE b.blocker_id = ?`,
        )
        .all(me.id) as { blocked_id: number; nickname: string }[];
      res.json({ blocked: rows.map((row) => ({ id: row.blocked_id, nickname: row.nickname })) });
    }),
  );

  r.post(
    '/blocks/:userId',
    wrap(async (req, res) => {
      const me = requireUser(ctx.db, req.user!.id);
      const targetId = Number(req.params.userId);
      if (!Number.isInteger(targetId) || targetId <= 0 || targetId === me.id) {
        res.status(400).json({ error: 'invalid target' });
        return;
      }
      const exists = ctx.db.prepare('SELECT 1 AS x FROM users WHERE id = ?').get(targetId);
      if (!exists) {
        res.status(404).json({ error: 'not_found' });
        return;
      }
      ctx.db
        .prepare(
          `INSERT INTO blocks (blocker_id, blocked_id) VALUES (?, ?)
           ON CONFLICT(blocker_id, blocked_id) DO NOTHING`,
        )
        .run(me.id, targetId);
      // Ending active matches with the blocked user is the safe default.
      ctx.db
        .prepare(
          `UPDATE sparring_matches SET status = 'ended'
           WHERE status = 'active' AND ((a_id = ? AND b_id = ?) OR (a_id = ? AND b_id = ?))`,
        )
        .run(me.id, targetId, targetId, me.id);
      res.json({ ok: true });
    }),
  );

  r.post(
    '/blocks/:userId/unblock',
    wrap(async (req, res) => {
      const me = requireUser(ctx.db, req.user!.id);
      ctx.db
        .prepare('DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?')
        .run(me.id, Number(req.params.userId));
      res.json({ ok: true });
    }),
  );

  /** File a report (content stays available to moderators; stored, not auto-actioned in MVP). */
  r.post(
    '/reports',
    wrap(async (req, res) => {
      const me = requireUser(ctx.db, req.user!.id);
      const body = parse(reportSchema, req.body);
      ctx.db
        .prepare(
          'INSERT INTO reports (reporter_id, target_kind, target_id, reason, details) VALUES (?, ?, ?, ?, ?)',
        )
        .run(me.id, body.targetKind, body.targetId, body.reason, body.details);
      res.status(201).json({ ok: true, message: 'Report received. Our moderators will review it.' });
    }),
  );

  return r;
}