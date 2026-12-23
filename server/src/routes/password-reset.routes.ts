import { Router } from 'express';
import { z } from 'zod';
import { HttpError, parse } from '../lib/http.js';
import { hashPassword } from '../auth/passwords.js';
import { rateLimit } from '../middleware/rate-limit.js';
import { requireAuth } from '../middleware/require-auth.js';
import { wrap, type Ctx } from './context.js';
import { forgotPasswordSchema, resetPasswordSchema } from './schemas.js';
import { createResetToken, consumeResetToken } from '../lib/password-reset.js';
import { createEmailVerificationToken, consumeEmailVerificationToken } from '../lib/email-verification.js';
import { sendPasswordResetEmail, sendEmailVerificationEmail } from '../lib/mailer.js';

const verifyEmailSchema = z.object({ token: z.string().min(20) });

export function passwordResetRoutes(ctx: Ctx): Router {
  const r = Router();

  r.post(
    '/forgot-password',
    rateLimit({ name: 'auth-forgot-password', windowMs: 60_000, max: 10 }),
    wrap(async (req, res) => {
      const body = parse(forgotPasswordSchema, req.body ?? {});
      const user = ctx.db.prepare('SELECT id FROM users WHERE email = ?').get(body.email) as
        | { id: number }
        | undefined;
      if (user) {
        const token = createResetToken(ctx.db, user.id);
        const base = process.env.PUBLIC_APP_URL ?? `${req.protocol}://${req.get('host')}`;
        sendPasswordResetEmail(body.email, `${base}/reset-password?token=${token}`);
      }
      // Generic response: never reveal whether the email exists.
      res.json({ ok: true });
    }),
  );

  r.post(
    '/reset-password',
    wrap(async (req, res) => {
      const body = parse(resetPasswordSchema, req.body ?? {});
      const userId = consumeResetToken(ctx.db, body.token);
      if (!userId) throw new HttpError(400, 'Invalid or expired reset token.');
      ctx.db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(body.password), userId);
      res.json({ ok: true });
    }),
  );

  r.post(
    '/verify-email',
    wrap(async (req, res) => {
      const body = parse(verifyEmailSchema, req.body ?? {});
      if (!consumeEmailVerificationToken(ctx.db, body.token)) {
        throw new HttpError(400, 'Invalid or expired verification token.');
      }
      res.json({ ok: true });
    }),
  );

  r.post(
    '/resend-verification',
    requireAuth(ctx.jwtSecret),
    wrap(async (req, res) => {
      const user = ctx.db
        .prepare('SELECT id, email, email_verified_at FROM users WHERE id = ?')
        .get(req.user!.id) as { id: number; email: string; email_verified_at: string | null } | undefined;
      if (user && !user.email_verified_at) {
        const token = createEmailVerificationToken(ctx.db, user.id);
        const base = process.env.PUBLIC_APP_URL ?? `${req.protocol}://${req.get('host')}`;
        sendEmailVerificationEmail(user.email, `${base}/login?verify=${token}`);
      }
      // Generic: never reveal whether the account is verified.
      res.json({ ok: true });
    }),
  );

  return r;
}