import { Router } from 'express';
import { HttpError, parse } from '../lib/http.js';
import { assertAdult, getUser, isBlocked, publicFighter, requireUser } from '../lib/users.js';
import { notify, wrap, type Ctx } from './context.js';
import { sparringRequestSchema } from './schemas.js';

const REQUEST_TTL_DAYS = 7;

/**
 * Sparring partner matching — built around mutual consent.
 * A request only becomes a match when the ADDRESSEE explicitly accepts it.
 * Either side can end it at any time.
 */
export function sparringRoutes(ctx: Ctx): Router {
  const r = Router();

  /** Send a sparring request. */
  r.post(
    '/requests',
    wrap(async (req, res) => {
      const me = requireUser(ctx.db, req.user!.id);
      const verified = ctx.db
        .prepare('SELECT email_verified_at FROM users WHERE id = ?')
        .get(me.id) as { email_verified_at: string | null } | undefined;
      if (!verified?.email_verified_at) {
        res.status(403).json({ error: 'verify_email', message: 'Verify your email before sending sparring requests.' });
        return;
      }
      const body = parse(sparringRequestSchema, req.body);
      if (body.addresseeId === me.id) {
        res.status(400).json({ error: 'self_request', message: 'You cannot invite yourself.' });
        return;
      }
      const addressee = getUser(ctx.db, body.addresseeId);
      if (!addressee) {
        res.status(404).json({ error: 'not_found', message: 'Fighter not found.' });
        return;
      }
      // Contact-sport consent: both sides must be adults.
      assertAdult(me, ctx.minAgeYears);
      assertAdult(addressee, ctx.minAgeYears);
      if (isBlocked(ctx.db, me.id, addressee.id)) {
        res.status(403).json({ error: 'blocked', message: 'You cannot invite this fighter.' });
        return;
      }
      if (isBlocked(ctx.db, addressee.id, me.id)) {
        // The addressee blocked the requester: pretend they are unavailable.
        res.status(403).json({ error: 'unavailable', message: 'This fighter is not accepting requests.' });
        return;
      }
      const pending = ctx.db
        .prepare(
          `SELECT 1 AS x FROM sparring_requests
           WHERE status = 'pending'
             AND ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?))`,
        )
        .get(me.id, addressee.id, addressee.id, me.id);
      if (pending) {
        res.status(409).json({ error: 'duplicate', message: 'There is already a pending sparring request between you.' });
        return;
      }
      const info = ctx.db
        .prepare(
          `INSERT INTO sparring_requests (
             requester_id, addressee_id, message, ruleset, venue_type, gear_required,
             safety_ack, expires_at
           ) VALUES (?, ?, ?, ?, ?, ?, 1, datetime('now', '+${REQUEST_TTL_DAYS} days'))`,
        )
        .run(
          me.id,
          addressee.id,
          body.message,
          body.ruleset,
          body.venueType,
          JSON.stringify(body.gearRequired),
        ) as { lastInsertRowid: number | bigint };
      const requestId = Number(info.lastInsertRowid);
      notify(ctx.db, addressee.id, 'sparring_request', { requestId, from: me.nickname });
      res.status(201).json({ request: getRequest(ctx, requestId, me.id) });
    }),
  );

  /** Inbox / outbox of requests. */
  r.get(
    '/requests',
    wrap(async (req, res) => {
      const me = requireUser(ctx.db, req.user!.id);
      const box = req.query.box === 'out' ? 'out' : 'in';
      const rows = ctx.db
        .prepare(
          box === 'in'
            ? `SELECT id FROM sparring_requests WHERE addressee_id = ? ORDER BY created_at DESC LIMIT 100`
            : `SELECT id FROM sparring_requests WHERE requester_id = ? ORDER BY created_at DESC LIMIT 100`,
        )
        .all(me.id) as { id: number }[];
      res.json({ requests: rows.map(({ id }) => getRequest(ctx, id, me.id)) });
    }),
  );

  /** Accept — addressee only. Creates the match (mutual consent recorded). */
  r.post(
    '/requests/:id/accept',
    wrap(async (req, res) => {
      const me = requireUser(ctx.db, req.user!.id);
      const request = loadRequest(ctx, Number(req.params.id));
      if (request.addressee_id !== me.id) {
        res.status(403).json({ error: 'forbidden', message: 'Only the invited fighter can accept.' });
        return;
      }
      if (request.status !== 'pending') {
        res.status(409).json({ error: 'not_pending', message: 'This request is no longer pending.' });
        return;
      }
      assertAdult(me, ctx.minAgeYears);
      assertAdult(requireUser(ctx.db, request.requester_id), ctx.minAgeYears);
      if (new Date(request.expires_at).getTime() < Date.now()) {
        ctx.db.prepare(`UPDATE sparring_requests SET status = 'expired' WHERE id = ?`).run(request.id);
        res.status(410).json({ error: 'expired', message: 'This request has expired.' });
        return;
      }
      ctx.db
        .prepare(`UPDATE sparring_requests SET status = 'accepted', responded_at = datetime('now') WHERE id = ?`)
        .run(request.id);
      ctx.db
        .prepare('INSERT INTO sparring_matches (request_id, a_id, b_id) VALUES (?, ?, ?)')
        .run(request.id, request.requester_id, request.addressee_id);
      notify(ctx.db, request.requester_id, 'sparring_accepted', { requestId: request.id, by: me.nickname });
      res.json({ request: getRequest(ctx, request.id, me.id) });
    }),
  );

  /** Decline — addressee only. No explanation required. */
  r.post(
    '/requests/:id/decline',
    wrap(async (req, res) => {
      const me = requireUser(ctx.db, req.user!.id);
      const request = loadRequest(ctx, Number(req.params.id));
      if (request.addressee_id !== me.id) {
        res.status(403).json({ error: 'forbidden', message: 'Only the invited fighter can decline.' });
        return;
      }
      if (request.status !== 'pending') {
        res.status(409).json({ error: 'not_pending', message: 'This request is no longer pending.' });
        return;
      }
      ctx.db
        .prepare(`UPDATE sparring_requests SET status = 'declined', responded_at = datetime('now') WHERE id = ?`)
        .run(request.id);
      res.json({ request: getRequest(ctx, request.id, me.id) });
    }),
  );

  /** Cancel — requester only, pending only. Accepted matches are ended via /matches/:id. */
  r.post(
    '/requests/:id/cancel',
    wrap(async (req, res) => {
      const me = requireUser(ctx.db, req.user!.id);
      const request = loadRequest(ctx, Number(req.params.id));
      if (request.requester_id !== me.id) {
        res.status(403).json({ error: 'forbidden', message: 'Only the requester can cancel.' });
        return;
      }
      if (request.status !== 'pending') {
        res.status(409).json({ error: 'not_pending', message: 'Only pending requests can be cancelled.' });
        return;
      }
      ctx.db
        .prepare(`UPDATE sparring_requests SET status = 'cancelled', responded_at = datetime('now') WHERE id = ?`)
        .run(request.id);
      notify(ctx.db, request.addressee_id, 'sparring_cancelled', { requestId: request.id });
      res.json({ request: getRequest(ctx, request.id, me.id) });
    }),
  );

  /** My active sparring matches. */
  r.get(
    '/matches',
    wrap(async (req, res) => {
      const me = requireUser(ctx.db, req.user!.id);
      const rows = ctx.db
        .prepare(
          `SELECT m.id AS id FROM sparring_matches m
           WHERE (m.a_id = ? OR m.b_id = ?) AND m.status = 'active'
           ORDER BY m.created_at DESC LIMIT 100`,
        )
        .all(me.id, me.id) as { id: number }[];
      const matches = rows.map(({ id }) => {
        const m = ctx.db
          .prepare('SELECT * FROM sparring_matches WHERE id = ?')
          .get(id) as unknown as { id: number; a_id: number; b_id: number };
        const partnerId = m.a_id === me.id ? m.b_id : m.a_id;
        return {
          id: m.id,
          partner: publicFighter(ctx.db, partnerId),
          createdAt: '',
          request: getRequestByMatch(ctx, m.id, me.id),
        };
      });
      res.json({ matches });
    }),
  );

  /** End a match — either party, at any time, no questions asked. */
  r.post(
    '/matches/:id/end',
    wrap(async (req, res) => {
      const me = requireUser(ctx.db, req.user!.id);
      const m = ctx.db
        .prepare('SELECT * FROM sparring_matches WHERE id = ?')
        .get(Number(req.params.id)) as unknown as { id: number; a_id: number; b_id: number } | undefined;
      if (!m) {
        res.status(404).json({ error: 'not_found' });
        return;
      }
      if (m.a_id !== me.id && m.b_id !== me.id) {
        res.status(403).json({ error: 'forbidden' });
        return;
      }
      ctx.db.prepare(`UPDATE sparring_matches SET status = 'ended' WHERE id = ?`).run(m.id);
      // Closing the match also closes messaging for this pair: the sparring
      // relationship is over, so the accepted request no longer gates chat.
      ctx.db
        .prepare(
          `UPDATE sparring_requests SET status = 'ended'
           WHERE id = (SELECT request_id FROM sparring_matches WHERE id = ?) AND status = 'accepted'`,
        )
        .run(m.id);
      const partnerId = m.a_id === me.id ? m.b_id : m.a_id;
      notify(ctx.db, partnerId, 'match_ended', { matchId: m.id });
      res.json({ ok: true });
    }),
  );

  return r;
}

interface RequestRow {
  id: number;
  requester_id: number;
  addressee_id: number;
  message: string;
  ruleset: string;
  venue_type: string;
  gear_required: string;
  safety_ack: number;
  status: string;
  created_at: string;
  responded_at: string | null;
  expires_at: string;
}

function loadRequest(ctx: Ctx, id: number): RequestRow {
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(404, 'Request not found.');
  const row = ctx.db.prepare('SELECT * FROM sparring_requests WHERE id = ?').get(id) as
    | RequestRow
    | undefined;
  if (!row) throw new HttpError(404, 'Request not found.');
  return row;
}

function getRequest(ctx: Ctx, id: number, viewerId: number) {
  const row = ctx.db.prepare('SELECT * FROM sparring_requests WHERE id = ?').get(id) as unknown as RequestRow;
  if (!row || row.id == null) throw new HttpError(404, 'Request not found.');
  const requester = publicFighter(ctx.db, row.requester_id);
  const addressee = publicFighter(ctx.db, row.addressee_id);
  return {
    id: row.id,
    status: row.status,
    message: row.message,
    ruleset: row.ruleset,
    venueType: row.venue_type,
    gearRequired: JSON.parse(row.gear_required || '[]') as string[],
    safetyAck: row.safety_ack === 1,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    requester,
    addressee,
    viewerRole: row.requester_id === viewerId ? 'requester' : 'addressee',
  };
}

function getRequestByMatch(ctx: Ctx, matchId: number, viewerId: number) {
  const row = ctx.db
    .prepare('SELECT request_id FROM sparring_matches WHERE id = ?')
    .get(matchId) as { request_id: number };
  return getRequest(ctx, row.request_id, viewerId);
}