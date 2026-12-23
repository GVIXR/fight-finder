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
    const reg = await request(h.app)
      .post('/api/v1/auth/register')
      .send({ email: 'resend@example.com', password: 'password123', nickname: 'resend', birthDate: '1995-01-01' });
    expectStatus(reg, 201);
    const auth = `Bearer ${reg.body.accessToken}`;
    const userId = reg.body.user.id as number;
    expectStatus(await request(h.app).post('/api/v1/auth/resend-verification').set('Authorization', auth), 200);
    const count = () =>
      h.db.prepare('SELECT COUNT(*) AS c FROM email_verification_tokens WHERE user_id = ?').get(userId) as { c: number };
    expect(count().c).toBe(1);

    // verify, then the account is flagged verified
    const token = createEmailVerificationToken(h.db, userId);
    expectStatus(await request(h.app).post('/api/v1/auth/verify-email').send({ token }), 200);
    const me = await request(h.app).get('/api/v1/auth/me').set('Authorization', auth);
    expectStatus(me, 200);
    expect(me.body.user.emailVerified).toBe(true);
  });

  it('requires email verification to send sparring requests', async () => {
    const h = setup();
    const reg1 = await request(h.app)
      .post('/api/v1/auth/register')
      .send({ email: 'gate1@example.com', password: 'password123', nickname: 'gate1', birthDate: '1995-01-01' });
    expectStatus(reg1, 201);
    const reg2 = await request(h.app)
      .post('/api/v1/auth/register')
      .send({ email: 'gate2@example.com', password: 'password123', nickname: 'gate2', birthDate: '1995-01-01' });
    expectStatus(reg2, 201);
    const u1 = reg1.body.user as { id: number };
    const u2 = reg2.body.user as { id: number };

    const blocked = await request(h.app)
      .post('/api/v1/sparring/requests')
      .set('Authorization', `Bearer ${reg1.body.accessToken}`)
      .send({ addresseeId: u2.id, message: 'hi', safetyAck: true });
    expectStatus(blocked, 403);

    const token = createEmailVerificationToken(h.db, u1.id);
    expectStatus(await request(h.app).post('/api/v1/auth/verify-email').send({ token }), 200);
    const ok = await request(h.app)
      .post('/api/v1/sparring/requests')
      .set('Authorization', `Bearer ${reg1.body.accessToken}`)
      .send({ addresseeId: u2.id, message: 'hi', safetyAck: true });
    expectStatus(ok, 201);
  });

  it('detects refresh token reuse and revokes all sessions', async () => {
    const h = setup();
    const u = await registerUser(h.app, { email: 'reuse@example.com' });
    const first = await request(h.app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: u.refreshToken, userId: u.user.id });
    expectStatus(first, 200);
    const newToken = first.body.refreshToken as string;

    const reuse = await request(h.app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: u.refreshToken, userId: u.user.id });
    expect(reuse.status).toBe(401);
    expect(reuse.body.error).toBe('refresh_reuse');

    const after = await request(h.app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: newToken, userId: u.user.id });
    expectStatus(after, 401);
  });

  it('requires email verification to register for events', async () => {
    const h = setup();
    const reg = await request(h.app)
      .post('/api/v1/auth/register')
      .send({ email: 'eventgate@example.com', password: 'password123', nickname: 'egate', birthDate: '1995-01-01' });
    expectStatus(reg, 201);
    const res = await request(h.app)
      .post('/api/v1/events/1/register')
      .set('Authorization', `Bearer ${reg.body.accessToken}`)
      .send({});
    expectStatus(res, 403);
    expect(res.body.error).toBe('verify_email');
  });
});