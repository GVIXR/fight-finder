import { Router } from 'express';
import { HttpError, parse } from '../lib/http.js';
import { isBlocked, publicFighter, requireUser } from '../lib/users.js';
import { notify, wrap, type Ctx } from './context.js';
import { messageSchema } from './schemas.js';

/**
 * Messaging is deliberately restricted: two users can only exchange messages
 * after a sparring request between them was ACCEPTED (mutual consent), and
 * never if either side has blocked the other. This prevents cold outreach
 * abuse — you talk to people you have already agreed to train with.
 */
function assertCanMessage(ctx: Ctx, meId: number, otherId: number): void {
  if (otherId === meId) throw new HttpError(400, 'You cannot message yourself.');
  if (isBlocked(ctx.db, meId, otherId)) throw new HttpError(403, 'You cannot message this user.');
  const accepted = ctx.db
    .prepare(
      `SELECT 1 AS x FROM sparring_requests
       WHERE status = 'accepted'
         AND ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?))`,
    )
    .get(meId, otherId, otherId, meId);
  if (!accepted) {
    throw new HttpError(
      403,
      'Messaging is only available between accepted sparring partners. Send a sparring request first.',
    );
  }
}

export function messagesRoutes(ctx: Ctx): Router {
  const r = Router();

  /** Conversation partners (from accepted matches). */
  r.get(
    '/conversations',
    wrap(async (req, res) => {
      const me = requireUser(ctx.db, req.user!.id);
      const rows = ctx.db
        .prepare(
          `SELECT DISTINCT CASE WHEN a_id = ? THEN b_id ELSE a_id END AS partner_id
           FROM sparring_matches WHERE (a_id = ? OR b_id = ?) AND status = 'active'`,
        )
        .all(me.id, me.id, me.id) as { partner_id: number }[];
      const conversations = rows
        .filter(({ partner_id }) => !isBlocked(ctx.db, me.id, partner_id))
        .map(({ partner_id }) => {
          const last = ctx.db
            .prepare(
              `SELECT body, created_at, sender_id FROM messages
               WHERE (sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?)
               ORDER BY id DESC LIMIT 1`,
            )
            .get(me.id, partner_id, partner_id, me.id) as
            | { body: string; created_at: string; sender_id: number }
            | undefined;
          const unread = ctx.db
            .prepare(
              `SELECT COUNT(*) AS n FROM messages WHERE sender_id = ? AND recipient_id = ? AND read_at IS NULL`,
            )
            .get(partner_id, me.id) as { n: number };
          return {
            partner: publicFighter(ctx.db, partner_id),
            lastMessage: last ? { body: last.body, createdAt: last.created_at, fromMe: last.sender_id === me.id } : null,
            unread: unread.n,
          };
        });
      res.json({ conversations });
    }),
  );

  /** Fetch a conversation; marks incoming messages as read. */
  r.get(
    '/conversations/:partnerId',
    wrap(async (req, res) => {
      const me = requireUser(ctx.db, req.user!.id);
      const partnerId = Number(req.params.partnerId);
      assertCanMessage(ctx, me.id, partnerId);
      ctx.db
        .prepare(`UPDATE messages SET read_at = datetime('now') WHERE sender_id = ? AND recipient_id = ? AND read_at IS NULL`)
        .run(partnerId, me.id);
      const messages = ctx.db
        .prepare(
          `SELECT id, sender_id, body, created_at FROM messages
           WHERE (sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?)
           ORDER BY id ASC LIMIT 200`,
        )
        .all(me.id, partnerId, partnerId, me.id);
      res.json({ partner: publicFighter(ctx.db, partnerId), messages });
    }),
  );

  /** Send a message (consent-gated). */
  r.post(
    '/',
    wrap(async (req, res) => {
      const me = requireUser(ctx.db, req.user!.id);
      const body = parse(messageSchema, req.body);
      assertCanMessage(ctx, me.id, body.recipientId);
      const info = ctx.db
        .prepare('INSERT INTO messages (sender_id, recipient_id, body) VALUES (?, ?, ?)')
        .run(me.id, body.recipientId, body.body) as { lastInsertRowid: number | bigint };
      notify(ctx.db, body.recipientId, 'message', { from: me.nickname });
      res.status(201).json({ message: { id: Number(info.lastInsertRowid), body: body.body } });
    }),
  );

  return r;
}