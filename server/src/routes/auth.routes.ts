import { Router } from 'express';
import { parse } from '../lib/http.js';
import { hashPassword, verifyPassword } from '../auth/passwords.js';
import { issueAccessToken, issueRefreshToken, rotateRefreshToken } from '../auth/tokens.js';
import { rateLimit } from '../middleware/rate-limit.js';
import { requireAuth } from '../middleware/require-auth.js';
import { ageFrom, getProfile, publicFighter, requireUser } from '../lib/users.js';
import { parseJson } from '../db/client.js';
import { wrap, type Ctx } from './context.js';
import { loginSchema, refreshSchema, registerSchema } from './schemas.js';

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
        user: publicFighter(ctx.db, user.id),
        // Private to the account owner only:
        email: user.email,
        age: ageFrom(user.birth_date),
        location: { lat: user.lat, lng: user.lng },
        availability: profile ? parseJson(profile.availability, []) : [],
      });
    }),
  );

  return r;
}