import { Router } from 'express';
import { HttpError, parse } from '../lib/http.js';
import { assertAdult, requireUser } from '../lib/users.js';
import { notify, wrap, type Ctx } from './context.js';
import { eventSchema, registrationSchema } from './schemas.js';

/**
 * Fight events: tournaments, smokers, open mats, seminars.
 * Registration is 18+; every event carries a ruleset + safety requirements.
 */
export function eventsRoutes(ctx: Ctx): Router {
  const r = Router();

  r.get(
    '/',
    wrap(async (req, res) => {
      const city = String(req.query.city ?? '').trim();
      const discipline = String(req.query.discipline ?? '').trim();
      const clauses = ['(e.registration_status != ?)'];
      const params: (string | number)[] = ['deleted'];
      if (city) {
        clauses.push('e.city LIKE ?');
        params.push(`%${city}%`);
      }
      if (discipline) {
        clauses.push('e.discipline = ?');
        params.push(discipline);
      }
      const rows = ctx.db
        .prepare(
          `SELECT e.id AS id FROM events e WHERE ${clauses.join(' AND ')}
           ORDER BY e.starts_at ASC LIMIT 100`,
        )
        .all(...params) as { id: number }[];
      const events = rows
        .map(({ id }) => getEvent(ctx, id))
        .filter((e) => new Date(e.startsAt).getTime() > Date.now() - 24 * 60 * 60 * 1000);
      res.json({ total: events.length, events });
    }),
  );

  /** Create an event (adults only; the organizer is recorded and shown). */
  r.post(
    '/',
    wrap(async (req, res) => {
      const me = requireUser(ctx.db, req.user!.id);
      assertAdult(me, ctx.minAgeYears);
      const body = parse(eventSchema, req.body);
      if (body.endsAt && new Date(body.endsAt).getTime() <= new Date(body.startsAt).getTime()) {
        throw new HttpError(400, 'endsAt must be after startsAt.');
      }
      const info = ctx.db
        .prepare(
          `INSERT INTO events (
             organizer_id, community_id, title, description, discipline, format, ruleset,
             venue_name, city, region, country, starts_at, ends_at, capacity,
             safety_requirements, registration_status
           ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open')`,
        )
        .run(
          me.id,
          body.title,
          body.description,
          body.discipline,
          body.format,
          body.ruleset,
          body.venueName,
          body.city,
          body.region,
          body.country,
          body.startsAt,
          body.endsAt ?? null,
          body.capacity,
          JSON.stringify(body.safetyRequirements),
        ) as { lastInsertRowid: number | bigint };
      const id = Number(info.lastInsertRowid);
      // Track organizers so their profile shows a verified-organizer badge.
      ctx.db.prepare('UPDATE users SET is_organizer = 1 WHERE id = ?').run(me.id);
      res.status(201).json({ event: getEvent(ctx, id) });
    }),
  );

  r.get(
    '/:id',
    wrap(async (req, res) => {
      const id = Number(req.params.id);
      const event = getEventOrNull(ctx, id);
      if (!event) {
        res.status(404).json({ error: 'not_found', message: 'Event not found.' });
        return;
      }
      if (req.user) {
        const me = requireUser(ctx.db, req.user.id);
        const reg = ctx.db
          .prepare('SELECT status, weight_kg FROM event_registrations WHERE event_id = ? AND user_id = ?')
          .get(id, me.id) as { status: string; weight_kg: number | null } | undefined;
        res.json({ event: { ...event, yourRegistration: reg ?? null } });
        return;
      }
      res.json({ event });
    }),
  );

  /** Register for an event (18+, capacity enforced, waitlist beyond capacity). */
  r.post(
    '/:id/register',
    wrap(async (req, res) => {
      const me = requireUser(ctx.db, req.user!.id);
      const verified = ctx.db
        .prepare('SELECT email_verified_at FROM users WHERE id = ?')
        .get(me.id) as { email_verified_at: string | null } | undefined;
      if (!verified?.email_verified_at) {
        res.status(403).json({ error: 'verify_email', message: 'Verify your email to register for events.' });
        return;
      }
      assertAdult(me, ctx.minAgeYears);
      const id = Number(req.params.id);
      const event = getEventOrNull(ctx, id);
      if (!event) {
        res.status(404).json({ error: 'not_found' });
        return;
      }
      const body = parse(registrationSchema, req.body);
      const raw = ctx.db
        .prepare('SELECT registration_status, capacity FROM events WHERE id = ?')
        .get(id) as { registration_status: string; capacity: number };
      if (raw.registration_status !== 'open') {
        throw new HttpError(409, 'Registration is closed for this event.');
      }
      const existing = ctx.db
        .prepare('SELECT 1 AS x FROM event_registrations WHERE event_id = ? AND user_id = ?')
        .get(id, me.id);
      if (existing) {
        throw new HttpError(409, 'You are already registered for this event.');
      }
      // Atomic capacity decision + insert in ONE statement (no check-then-insert race:
      // concurrent registrations can't both see "capacity available" and both register).
      const inserted = ctx.db
        .prepare(
          `INSERT INTO event_registrations (event_id, user_id, weight_kg, status)
           SELECT ?, ?, ?, CASE
             WHEN (SELECT COUNT(*) FROM event_registrations WHERE event_id = ? AND status = 'registered') < ?
               THEN 'registered'
             ELSE 'waitlist'
           END
           RETURNING status`,
        )
        .get(id, me.id, body.weightKg ?? null, id, raw.capacity) as { status: 'registered' | 'waitlist' };
      const status = inserted.status;
      notify(ctx.db, event.organizer.id, 'event_registration', { eventId: id, who: me.nickname });
      res.status(201).json({ registration: { status, weightKg: body.weightKg ?? null }, event: getEvent(ctx, id) });
    }),
  );

  /** Cancel my registration. */
  r.post(
    '/:id/unregister',
    wrap(async (req, res) => {
      const me = requireUser(ctx.db, req.user!.id);
      const id = Number(req.params.id);
      const event = getEventOrNull(ctx, id);
      if (!event) {
        res.status(404).json({ error: 'not_found' });
        return;
      }
      const result = ctx.db
        .prepare('DELETE FROM event_registrations WHERE event_id = ? AND user_id = ?')
        .run(id, me.id);
      if (result.changes === 0) throw new HttpError(404, 'You are not registered for this event.');
      res.json({ ok: true });
    }),
  );

  /** Participant list — organizer only, nicknames only (privacy). */
  r.get(
    '/:id/registrations',
    wrap(async (req, res) => {
      const me = requireUser(ctx.db, req.user!.id);
      const id = Number(req.params.id);
      const event = getEventOrNull(ctx, id);
      if (!event || event.organizer.id !== me.id) {
        throw new HttpError(403, 'Only the event organizer can view registrations.');
      }
      const rows = ctx.db
        .prepare(
          `SELECT r.status, r.weight_kg, u.nickname
           FROM event_registrations r JOIN users u ON u.id = r.user_id
           WHERE r.event_id = ? ORDER BY r.created_at ASC`,
        )
        .all(id);
      res.json({ registrations: rows });
    }),
  );

  return r;
}

interface EventRow {
  id: number;
  title: string;
  description: string;
  discipline: string;
  format: string;
  ruleset: string;
  venue_name: string;
  city: string;
  region: string;
  country: string;
  starts_at: string;
  ends_at: string | null;
  capacity: number;
  registration_status: string;
  safety_requirements: string;
  organizer_id: number;
  organizer_nickname: string;
}

function getEventOrNull(ctx: Ctx, id: number) {
  if (!Number.isInteger(id) || id <= 0) return null;
  const row = ctx.db
    .prepare(
      `SELECT e.*, u.nickname AS organizer_nickname FROM events e
       JOIN users u ON u.id = e.organizer_id WHERE e.id = ?`,
    )
    .get(id) as unknown as EventRow | undefined;
  if (!row) return null;
  return getEvent(ctx, id);
}

function getEvent(ctx: Ctx, id: number) {
  const e = ctx.db
    .prepare(
      `SELECT e.*, u.nickname AS organizer_nickname FROM events e
       JOIN users u ON u.id = e.organizer_id WHERE e.id = ?`,
    )
    .get(id) as unknown as EventRow;
  const regCount = ctx.db
    .prepare(`SELECT COUNT(*) AS n FROM event_registrations WHERE event_id = ? AND status = 'registered'`)
    .get(id) as { n: number };
  return {
    id: e.id,
    title: e.title,
    description: e.description,
    discipline: e.discipline,
    format: e.format,
    ruleset: e.ruleset,
    venueName: e.venue_name,
    city: e.city,
    region: e.region,
    country: e.country,
    startsAt: e.starts_at,
    endsAt: e.ends_at,
    capacity: e.capacity,
    registrationStatus: e.registration_status,
    safetyRequirements: JSON.parse(e.safety_requirements || '[]') as string[],
    organizer: { id: e.organizer_id, nickname: e.organizer_nickname },
    registeredCount: regCount.n,
  };
}