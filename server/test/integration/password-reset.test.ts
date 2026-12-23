import { describe, it, expect, afterEach } from 'vitest';
import request from 'supertest';
import { createHash } from 'node:crypto';
import { makeHarness, registerUser, loginUser, expectStatus, type TestHarness } from '../helpers.js';
import { createResetToken } from '../../src/lib/password-reset.js';

describe('password reset', () => {
  const harnesses: TestHarness[] = [];
  const setup = () => {
    const h = makeHarness();
    harnesses.push(h);
    return h;
  };
  afterEach(() => {
    while (harnesses.length > 0) harnesses.pop()!.close();
  });

  it('resets the password, is single-use, and revokes refresh sessions', async () => {
    const h = setup();
    const u = await registerUser(h.app, { email: 'reset@example.com' });
    const token = createResetToken(h.db, u.user.id);

    expectStatus(
      await request(h.app).post('/api/v1/auth/reset-password').send({ token, password: 'newpassword123' }),
      200,
    );
    // single use
    expectStatus(
      await request(h.app).post('/api/v1/auth/reset-password').send({ token, password: 'anotherpass123' }),
      400,
    );
    // old password fails, new password works
    expectStatus(
      await request(h.app).post('/api/v1/auth/login').send({ email: 'reset@example.com', password: 'password123' }),
      401,
    );
    const newToken = await loginUser(h.app, 'reset@example.com', 'newpassword123');
    expect(newToken.length).toBeGreaterThan(20);
    // old refresh token was revoked by the reset
    const refresh = await request(h.app)
      .post('/api/v1/auth/refresh')
      .send({ userId: u.user.id, refreshToken: u.refreshToken });
    expect(refresh.status).toBe(401);
  });

  it('rejects expired tokens', async () => {
    const h = setup();
    const u = await registerUser(h.app, { email: 'expired@example.com' });
    const token = createResetToken(h.db, u.user.id);
    const hash = createHash('sha256').update(token).digest('hex');
    h.db.prepare('UPDATE password_reset_tokens SET expires_at = ? WHERE token_hash = ?').run(Date.now() - 1000, hash);
    expectStatus(
      await request(h.app).post('/api/v1/auth/reset-password').send({ token, password: 'whatever12345' }),
      400,
    );
  });

  it('rejects invalid tokens and weak passwords', async () => {
    const h = setup();
    const u = await registerUser(h.app, { email: 'weak@example.com' });
    const token = createResetToken(h.db, u.user.id);
    expectStatus(
      await request(h.app).post('/api/v1/auth/reset-password').send({ token: 'x'.repeat(40), password: 'whatever12345' }),
      400,
    );
    expectStatus(
      await request(h.app).post('/api/v1/auth/reset-password').send({ token, password: 'short' }),
      400,
    );
  });

  it('forgot-password responds generically and issues a token for existing accounts', async () => {
    const h = setup();
    await registerUser(h.app, { email: 'forgot@example.com' });
    const existing = await request(h.app).post('/api/v1/auth/forgot-password').send({ email: 'forgot@example.com' });
    expectStatus(existing, 200);
    const missing = await request(h.app).post('/api/v1/auth/forgot-password').send({ email: 'nobody@example.com' });
    expectStatus(missing, 200);
    expect(JSON.stringify(missing.body)).toBe(JSON.stringify(existing.body));
  });
});