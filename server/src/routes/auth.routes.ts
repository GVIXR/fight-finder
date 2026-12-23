import { Router } from 'express';
import { HttpError } from '../lib/http.js';
import { parse } from '../lib/http.js';
import { hashPassword, verifyPassword } from '../auth/passwords.js';
import { createHash } from 'node:crypto';
import { issueAccessToken, issueRefreshToken, revokeAllRefreshTokens, rotateRefreshToken } from '../auth/tokens.js';
import { rateLimit } from '../middleware/rate-limit.js';
import { requireAuth } from '../middleware/require-auth.js';
import { ageFrom, getProfile, publicFighter, requireUser } from '../lib/users.js';
import { parseJson } from '../db/client.js';
import { wrap, type Ctx } from './context.js';
import { deleteAccountSchema, loginSchema, refreshSchema, registerSchema } from './schemas.js';

export function authRoutes(ctx: Ctx): Router {
  const r = Router();

  r.post(
    '/register',
    rateLimit({ name: 'auth-register', windowMs: 60_000, max: 10 }),
    wrap(async (req, res) => {
      const body = parse(registerSchema, req.body);
      const age = ageFrom(body.birthDate);
      if (age < ctx.minAgeYears) {
        res.status(403).json({
          error: 'age_restricted',
          message: 'Fight Finder is for adults (18+) only. Contact-sport matching cannot be offered to minors.',
        });
        return;
      }
      if (age > 120) {
        res.status(400).json({ error: 'invalid birth date' });
        return;
      }
      const emailTaken = ctx.db.prepare('SELECT 1 AS x FROM users WHERE email = ?').get(body.email);
      if (emailTaken) {
        res.status(409).json({ error: 'email_taken', message: 'An account with this email already exists.' });
        return;
      }
      const nickTaken = ctx.db.prepare('SELECT 1 AS x FROM users WHERE nickname = ?').get(body.nickname);
      if (nickTaken) {
        res.status(409).json({ error: 'nickname_taken', message: 'This nickname is already in use.' });
        return;
      }
      const passwordHash = hashPassword(body.password);
      const info = ctx.db
        .prepare(
          'INSERT INTO users (email, password_hash, nickname, birth_date) VALUES (?, ?, ?, ?)',
        )
        .run(body.email, passwordHash, body.nickname, body.birthDate) as { lastInsertRowid: number | bigint };
      const userId = Number(info.lastInsertRowid);
      ctx.db
        .prepare(
          `INSERT INTO fighter_profiles (user_id, primary_discipline, skill_level) VALUES (?, '', 'beginner')`,
        )
        .run(userId);
      const user = requireUser(ctx.db, userId);
      const accessToken = await issueAccessToken(userId, user.email, ctx.jwtSecret, ctx.accessTtl);
      const refreshToken = await issueRefreshToken(ctx.db, userId, ctx.refreshTtlSec);
      res.status(201).json({ user: publicFighter(ctx.db, userId), accessToken, refreshToken });
    }),
  );

  r.post(
    '/login',
    rateLimit({ name: 'auth-login', windowMs: 60_000, max: 10 }),
    wrap(async (req, res) => {
      const body = parse(loginSchema, req.body);
      const row = ctx.db.prepare('SELECT * FROM users WHERE email = ?').get(body.email) as
        | { id: number; email: string; password_hash: string }
        | undefined;
      // Constant-ish response to avoid user enumeration.
      if (!row || !verifyPassword(body.password, row.password_hash)) {
        res.status(401).json({ error: 'invalid_credentials', message: 'Invalid email or password.' });
        return;
      }
      const accessToken = await issueAccessToken(row.id, row.email, ctx.jwtSecret, ctx.accessTtl);
      const refreshToken = await issueRefreshToken(ctx.db, row.id, ctx.refreshTtlSec);
      res.json({ user: publicFighter(ctx.db, row.id), accessToken, refreshToken });
    }),
  );

  r.post(
    '/refresh',
    wrap(async (req, res) => {
      const body = parse(refreshSchema, req.body);
      const user = ctx.db
        .prepare('SELECT id, email FROM users WHERE id = ?')
        .get(body.userId) as { id: number; email: string } | undefined;
      if (!user) {
        res.status(401).json({ error: 'invalid_refresh', message: 'Invalid refresh token.' });
        return;
      }
      const tokenHash = createHash('sha256').update(body.refreshToken).digest('hex');
      const stored = ctx.db
        .prepare('SELECT user_id, revoked, expires_at FROM refresh_tokens WHERE token_hash = ?')
        .get(tokenHash) as { user_id: number; revoked: number; expires_at: string } | undefined;
      if (!stored || stored.user_id !== user.id || new Date(stored.expires_at).getTime() < Date.now()) {
        res.status(401).json({ error: 'invalid_refresh', message: 'Invalid or expired refresh token.' });
        return;
      }
      if (stored.revoked === 1) {
        // Reuse of a rotated token: assume theft, kill every session for the user.
        revokeAllRefreshTokens(ctx.db, user.id);
        res.status(401).json({ error: 'refresh_reuse', message: 'Refresh token reuse detected. Please log in again.' });
        return;
      }
      try {
        const pair = await rotateRefreshToken(
          ctx.db,
          body.refreshToken,
          user.id,
          user.email,
          ctx.jwtSecret,
          ctx.accessTtl,
          ctx.refreshTtlSec,
        );
        res.json({ ...pair, user: publicFighter(ctx.db, user.id) });
      } catch {
        res.status(401).json({ error: 'invalid_refresh', message: 'Invalid or expired refresh token.' });
      }
    }),
  );

  r.get(
    '/me',
    requireAuth(ctx.jwtSecret),
    wrap(async (req, res) => {
      const user = requireUser(ctx.db, req.user!.id);
      const profile = getProfile(ctx.db, user.id);
      res.json({
        user: { ...publicFighter(ctx.db, user.id), isAdmin: Boolean((ctx.db.prepare('SELECT is_admin FROM users WHERE id = ?').get(user.id) as { is_admin: number } | undefined)?.is_admin), emailVerified: Boolean((ctx.db.prepare('SELECT email_verified_at FROM users WHERE id = ?').get(user.id) as { email_verified_at: string | null } | undefined)?.email_verified_at) },
        // Private to the account owner only:
        email: user.email,
        age: ageFrom(user.birth_date),
        location: { lat: user.lat, lng: user.lng },
        availability: profile ? parseJson(profile.availability, []) : [],
      });
    }),
  );

  /**
   * Delete the signed-in account (password re-confirmation required).
   * Cascades tokens/requests/matches/messages/reports/memberships/posts/organized events.
   * Owned communities are handed to the oldest member, or removed if there is none.
   */
  r.delete(
    '/account',
    requireAuth(ctx.jwtSecret),
    wrap(async (req, res) => {
      const me = requireUser(ctx.db, req.user!.id);
      const body = parse(deleteAccountSchema, req.body ?? {});
      if (!verifyPassword(body.password, me.password_hash)) {
        throw new HttpError(401, 'Invalid password.');
      }
      const owned = ctx.db.prepare('SELECT id FROM communities WHERE owner_id = ?').all(me.id) as { id: number }[];
      const heirFor = ctx.db.prepare(
        'SELECT user_id FROM community_members WHERE community_id = ? AND user_id != ? ORDER BY rowid LIMIT 1',
      );
      const setOwner = ctx.db.prepare('UPDATE communities SET owner_id = ? WHERE id = ?');
      const dropCommunity = ctx.db.prepare('DELETE FROM communities WHERE id = ?');
      for (const c of owned) {
        const heir = heirFor.get(c.id, me.id) as { user_id: number } | undefined;
        if (heir && heir.user_id !== me.id) {
          setOwner.run(heir.user_id, c.id);
        } else {
          dropCommunity.run(c.id); // cascades threads/posts/members
        }
      }
      ctx.db.prepare('DELETE FROM users WHERE id = ?').run(me.id); // cascades everything else
      res.json({ deleted: true });
    }),
  );

  return r;
}