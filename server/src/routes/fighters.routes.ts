import { Router } from 'express';
import { parse } from '../lib/http.js';
import { haversineKm } from '../lib/geo.js';
import { getUser, isBlocked, publicFighter, requireUser } from '../lib/users.js';
import { wrap, type Ctx } from './context.js';
import { discoveryQuerySchema, profileSchema, userPatchSchema } from './schemas.js';

export function fightersRoutes(ctx: Ctx): Router {
  const r = Router();

  /** Discovery: filter and browse fighters. Requires auth (privacy by default). */
  r.get(
    '/',
    wrap(async (req, res) => {
      const q = parse(discoveryQuerySchema, req.query);
      const viewer = requireUser(ctx.db, req.user!.id);

      const clauses: string[] = ["u.id != ?", "u.is_organizer >= 0", "p.primary_discipline != ''"];
      const params: (string | number)[] = [viewer.id];
      if (q.q) {
        clauses.push('(u.nickname LIKE ? OR u.city LIKE ?)');
        params.push(`%${q.q}%`, `%${q.q}%`);
      }
      if (q.discipline) {
        clauses.push('(p.primary_discipline = ? OR p.disciplines LIKE ?)');
        params.push(q.discipline, `%"${q.discipline}"%`);
      }
      if (q.skillLevel) {
        clauses.push('p.skill_level = ?');
        params.push(q.skillLevel);
      }
      if (q.weightMin != null) {
        clauses.push('p.weight_kg >= ?');
        params.push(q.weightMin);
      }
      if (q.weightMax != null) {
        clauses.push('p.weight_kg <= ?');
        params.push(q.weightMax);
      }

      const rows = ctx.db
        .prepare(
          `SELECT u.id AS id FROM users u
           JOIN fighter_profiles p ON p.user_id = u.id
           WHERE ${clauses.join(' AND ')}
           LIMIT 300`,
        )
        .all(...params) as { id: number }[];

      let cards = rows
        .map((row) => ({ row, fighter: publicFighter(ctx.db, row.id) }))
        .filter(({ row }) => !isBlocked(ctx.db, viewer.id, row.id))
        .filter(({ fighter }) => q.discipline == null || fighter.fighter != null)
        .map(({ fighter }) => fighter);

      // Location filtering & distance bands. NEVER expose raw coordinates or km.
      if (q.lat != null && q.lng != null) {
              const lat = q.lat;
              const lng = q.lng;
              const withDistance = cards.map((c) => {
                const u = getUser(ctx.db, c.id)!;
                const km =
                  u.lat != null && u.lng != null ? haversineKm(lat, lng, u.lat, u.lng) : undefined;
                return { c, km };
              });
        const pickBand = (km: number): string => {
          if (km < 1) return '<1 km';
          if (km < 5) return '1–5 km';
          if (km < 10) return '5–10 km';
          if (km < 25) return '10–25 km';
          if (km < 50) return '25–50 km';
          if (km < 100) return '50–100 km';
          return '>100 km';
        };
        cards = withDistance
          .filter((x) => x.km != null && (q.radiusKm == null || x.km <= q.radiusKm))
          .sort((a, b) => (a.km ?? 0) - (b.km ?? 0))
          .map((x) => ({ ...x.c, distanceBand: pickBand(x.km!) }));
      }

      res.json({ total: cards.length, fighters: cards.slice(q.offset, q.offset + q.limit) });
    }),
  );

  /** Public fighter profile. No email, birth date or exact coordinates. */
  r.get(
    '/:id',
    wrap(async (req, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'invalid id' });
        return;
      }
      const viewer = req.user ? requireUser(ctx.db, req.user.id) : null;
      if (viewer && isBlocked(ctx.db, viewer.id, id)) {
        res.status(404).json({ error: 'not_found', message: 'Fighter not found.' });
        return;
      }
      const card = publicFighter(ctx.db, id);
      res.json({ fighter: card });
    }),
  );

  /** Update my fighter profile (upsert). */
  r.put(
    '/me/profile',
    wrap(async (req, res) => {
      const user = requireUser(ctx.db, req.user!.id);
      const body = parse(profileSchema, req.body);
      ctx.db
        .prepare(
          `INSERT INTO fighter_profiles (
             user_id, primary_discipline, disciplines, skill_level, experience_years,
             weight_kg, height_cm, preferred_styles, training_types, availability,
             looking_for_sparring, about_safety, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
           ON CONFLICT(user_id) DO UPDATE SET
             primary_discipline = excluded.primary_discipline,
             disciplines = excluded.disciplines,
             skill_level = excluded.skill_level,
             experience_years = excluded.experience_years,
             weight_kg = excluded.weight_kg,
             height_cm = excluded.height_cm,
             preferred_styles = excluded.preferred_styles,
             training_types = excluded.training_types,
             availability = excluded.availability,
             looking_for_sparring = excluded.looking_for_sparring,
             about_safety = excluded.about_safety,
             updated_at = excluded.updated_at`,
        )
        .run(
          user.id,
          body.primaryDiscipline,
          JSON.stringify(body.disciplines),
          body.skillLevel,
          body.experienceYears,
          body.weightKg ?? null,
          body.heightCm ?? null,
          JSON.stringify(body.preferredStyles),
          JSON.stringify(body.trainingTypes),
          JSON.stringify(body.availability),
          body.lookingForSparring ? 1 : 0,
          body.aboutSafety,
        );
      res.json({ fighter: publicFighter(ctx.db, user.id) });
    }),
  );

  /** Update my public account fields. Coordinates are rounded to ~1km precision. */
  r.patch(
    '/me',
    wrap(async (req, res) => {
      const user = requireUser(ctx.db, req.user!.id);
      const body = parse(userPatchSchema, req.body);
      if (body.nickname && body.nickname !== user.nickname) {
        const taken = ctx.db.prepare('SELECT 1 AS x FROM users WHERE nickname = ?').get(body.nickname);
        if (taken) {
          res.status(409).json({ error: 'nickname_taken', message: 'This nickname is already in use.' });
          return;
        }
      }
      ctx.db
        .prepare(
          `UPDATE users SET
             nickname = COALESCE(?, nickname),
             bio = COALESCE(?, bio),
             city = COALESCE(?, city),
             region = COALESCE(?, region),
             country = COALESCE(?, country),
             lat = COALESCE(?, lat),
             lng = COALESCE(?, lng),
             updated_at = datetime('now')
           WHERE id = ?`,
        )
        .run(
          body.nickname ?? null,
          body.bio ?? null,
          body.city ?? null,
          body.region ?? null,
          body.country ?? null,
          body.lat != null ? Math.round(body.lat * 100) / 100 : null,
          body.lng != null ? Math.round(body.lng * 100) / 100 : null,
          user.id,
        );
      res.json({ fighter: publicFighter(ctx.db, user.id) });
    }),
  );

  return r;
}

