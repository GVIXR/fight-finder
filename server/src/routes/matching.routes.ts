import { Router } from 'express';
import { rankCandidates } from '../lib/matching.js';
import { getProfile, getUser, isBlocked, profileToMatchInput, publicFighter, requireUser } from '../lib/users.js';
import { wrap, type Ctx } from './context.js';

/** Matching candidates for the viewer, ranked by the matching engine. */
export function matchingRoutes(ctx: Ctx): Router {
  const r = Router();

  r.get(
    '/candidates',
    wrap(async (req, res) => {
      const viewer = requireUser(ctx.db, req.user!.id);
      const viewerProfile = getProfile(ctx.db, viewer.id);
      if (!viewerProfile || viewerProfile.primary_discipline === '') {
        res.json({ total: 0, candidates: [], needsProfile: true });
        return;
      }
      const limit = Math.min(Math.trunc(Number(req.query.limit ?? 20)) || 20, 50);
      const rows = ctx.db
        .prepare(
          `SELECT u.id AS id FROM users u
           JOIN fighter_profiles p ON p.user_id = u.id
           WHERE u.id != ? AND p.looking_for_sparring = 1 AND p.primary_discipline != ''`,
        )
        .all(viewer.id) as { id: number }[];

      const viewerInput = { ...profileToMatchInput(viewerProfile), lat: viewer.lat, lng: viewer.lng };
      const others = rows
        .map(({ id }) => {
          const u = getUser(ctx.db, id);
          const p = getProfile(ctx.db, id);
          return u && p && !isBlocked(ctx.db, viewer.id, id)
            ? { ...profileToMatchInput(p), lat: u.lat, lng: u.lng }
            : null;
        })
        .filter((x): x is NonNullable<typeof x> => x != null);

      const ranked = rankCandidates(viewerInput, others).slice(0, limit);
      res.json({
        total: ranked.length,
        candidates: ranked.map(({ profile, score }) => ({
          fighter: publicFighter(ctx.db, (profile as { userId: number }).userId),
          // Distance band only — raw km never leaves the server (privacy rule).
          score: { total: score.total, breakdown: score.breakdown, flags: score.flags },
        })),
      });
    }),
  );

  return r;
}