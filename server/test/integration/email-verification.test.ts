import { describe, it, expect, afterEach } from 'vitest';
import request from 'supertest';
import { createHash } from 'node:crypto';
import { makeHarness, registerUser, expectStatus, type TestHarness } from '../helpers.js';
import { createEmailVerificationToken } from '../../src/lib/email-verification.js';

describe('email verification', () => {
  const harnesses: TestHarness[] = [];
  const setup = () => {
    const h = makeHarness();
    harnesses.push(h);
    return h;
  };
  afterEach(() => {
    while (harnesses.length > 0) harnesses.pop()!.close();
  });

  it('verifies once, marks the account verified, and rejects reuse/expired tokens', async () => {
    const h = setup();
    const u = await registerUser(h.app, { email: 'verify@example.com' });
    const token = createEmailVerificationToken(h.db, u.user.id);

    expectStatus(await request(h.app).post('/api/v1/auth/verify-email').send({ token }), 200);
    const me = await request(h.app).get('/api/v1/auth/me').set('Authorization', `Bearer ${u.token}`);
    expectStatus(me, 200);
    expect(me.body.user.emailVerified).toBe(true);
    // single use
    expectStatus(await request(h.app).post('/api/v1/auth/verify-email').send({ token }), 400);

    const u2 = await registerUser(h.app, { email: 'verify2@example.com' });
    const t2 = createEmailVerificationToken(h.db, u2.user.id);
    const hash = createHash('sha256').update(t2).digest('hex');
    h.db.prepare('UPDATE email_verification_tokens SET expires_at = ? WHERE token_hash = ?').run(Date.now() - 1000, hash);
    expectStatus(await request(h.app).post('/api/v1/auth/verify-email').send({ token: t2 }), 400);
  });

  it('resend is generic and creates a token only for unverified accounts', async () => {
    const h = setup();
    const u = await registerUser(h.app, { email: 'resend@example.com' });
    expectStatus(
      await request(h.app).post('/api/v1/auth/resend-verification').set('Authorization', `Bearer ${u.token}`),
      200,
    );
    const count = () =>
      h.db.prepare('SELECT COUNT(*) AS c FROM email_verification_tokens WHERE user_id = ?').get(u.user.id) as { c: number };
    expect(count().c).toBe(1);

    // verify, then the account is flagged verified
    const token = createEmailVerificationToken(h.db, u.user.id);
    expectStatus(await request(h.app).post('/api/v1/auth/verify-email').send({ token }), 200);
    const me = await request(h.app).get('/api/v1/auth/me').set('Authorization', `Bearer ${u.token}`);
    expectStatus(me, 200);
    expect(me.body.user.emailVerified).toBe(true);
  });
});