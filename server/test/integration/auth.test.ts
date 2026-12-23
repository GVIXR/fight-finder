import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { auth, baseProfile, expectStatus, makeHarness, registerUser } from '../helpers.js';

describe('auth', () => {
  let h: ReturnType<typeof makeHarness>;
  beforeAll(() => {
    h = makeHarness();
  });
  afterAll(() => h.close());

  it('registers an adult and returns tokens without leaking private fields', async () => {
    const res = await request(h.app)
      .post('/api/v1/auth/register')
      .send({ email: 'adult@example.com', password: 'password123', nickname: 'adult1', birthDate: '1990-05-05' });
    expectStatus(res, 201);
    expect(res.body.accessToken).toBeTruthy();
    expect(res.body.refreshToken).toBeTruthy();
    // Explicit privacy assertions:
    const json = JSON.stringify(res.body.user);
    expect(json).not.toContain('password_hash');
    expect(json).not.toContain('birth_date');
    expect(json).not.toContain('1990-05-05');
  });

  it('rejects under-18 registration with 403', async () => {
    const res = await request(h.app).post('/api/v1/auth/register').send({
      email: 'minor@example.com',
      password: 'password123',
      nickname: 'minor1',
      birthDate: '2010-01-01',
    });
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('age_restricted');
  });

  it('rejects weak passwords with 400', async () => {
    const res = await request(h.app)
      .post('/api/v1/auth/register')
      .send({ email: 'weak@example.com', password: 'short', nickname: 'weak1', birthDate: '1990-01-01' });
    expect(res.status).toBe(400);
  });

  it('rejects duplicate email with 409', async () => {
    await request(h.app).post('/api/v1/auth/register').send({
      email: 'dup@example.com', password: 'password123', nickname: 'dup1', birthDate: '1990-01-01',
    });
    const res = await request(h.app).post('/api/v1/auth/register').send({
      email: 'dup@example.com', password: 'password123', nickname: 'dup2', birthDate: '1990-01-01',
    });
    expect(res.status).toBe(409);
  });

  it('logs in and rejects wrong credentials', async () => {
    await request(h.app).post('/api/v1/auth/register').send({
      email: 'login@example.com', password: 'password123', nickname: 'login1', birthDate: '1990-01-01',
    });
    const ok = await request(h.app).post('/api/v1/auth/login').send({ email: 'login@example.com', password: 'password123' });
    expectStatus(ok, 200);
    const bad = await request(h.app).post('/api/v1/auth/login').send({ email: 'login@example.com', password: 'nope' });
    expect(bad.status).toBe(401);
  });

  it('requires auth on /auth/me and returns owner-only email there', async () => {
    const anon = await request(h.app).get('/api/v1/auth/me');
    expect(anon.status).toBe(401);
    const login = await request(h.app).post('/api/v1/auth/login').send({ email: 'login@example.com', password: 'password123' });
    const me = await request(h.app).get('/api/v1/auth/me').set('Authorization', `Bearer ${login.body.accessToken}`);
    expectStatus(me, 200);
    expect(me.body.email).toBe('login@example.com'); // owner-only endpoint
  });

  it('rotates refresh tokens and rejects reuse', async () => {
    const login = await request(h.app).post('/api/v1/auth/login').send({ email: 'login@example.com', password: 'password123' });
    const userId = (await request(h.app).get('/api/v1/auth/me').set('Authorization', `Bearer ${login.body.accessToken}`)).body.user.id;
    const r1 = await request(h.app).post('/api/v1/auth/refresh').send({ userId, refreshToken: login.body.refreshToken });
    expectStatus(r1, 200);
    const reused = await request(h.app).post('/api/v1/auth/refresh').send({ userId, refreshToken: login.body.refreshToken });
    expect(reused.status).toBe(401);
  });
});

describe('account deletion', () => {
  it('requires password confirmation and keeps the account on wrong password', async () => {
    const h = makeHarness();
    const u = await registerUser(h.app, { nickname: 'delete1' });
    const res = await request(h.app)
      .delete('/api/v1/auth/account')
      .set(auth(u.token))
      .send({ password: 'wrongpassword1' });
    expect(res.status).toBe(401);
    const me = await request(h.app).get('/api/v1/auth/me').set(auth(u.token));
    expectStatus(me, 200); // still alive
    h.close();
  });

  it('deletes account, revokes tokens, frees email, transfers owned communities', async () => {
    const h = makeHarness();
    const owner = await registerUser(h.app, { nickname: 'owner1' });
    const member = await registerUser(h.app, { nickname: 'member1' });
    const c = await request(h.app).post('/api/v1/communities').set(auth(owner.token)).send({ name: 'Delete Crew', city: 'Jakarta' });
    expectStatus(c, 201);
    const slug = c.body.community.slug;
    const join = await request(h.app).post(`/api/v1/communities/${slug}/join`).set(auth(member.token));
    expectStatus(join, 200);

    const del = await request(h.app).delete('/api/v1/auth/account').set(auth(owner.token)).send({ password: 'password123' });
    expectStatus(del, 200);
    expect(del.body.deleted).toBe(true);

    // access token revoked (401/404: JWT valid but the user row is gone)
    expect([401, 404]).toContain(
      (await request(h.app).get('/api/v1/auth/me').set(auth(owner.token))).status,
    );
    expect(
      (
        await request(h.app)
          .post('/api/v1/auth/refresh')
          .send({ userId: owner.user.id, refreshToken: owner.refreshToken })
      ).status,
    ).toBe(401);
    expect(
      (
        await request(h.app)
          .post('/api/v1/auth/login')
          .send({ email: 'owner1@example.com', password: 'password123' })
      ).status,
    ).toBe(401);
    const re = await request(h.app)
      .post('/api/v1/auth/register')
      .send({ email: 'owner1@example.com', password: 'password123', nickname: 'owner1b', birthDate: '1995-01-01' });
    expectStatus(re, 201);
    // profile gone
    expect((await request(h.app).get(`/api/v1/fighters/${owner.user.id}`).set(auth(member.token))).status).toBe(404);
    // community handed to the oldest member
    const detail = await request(h.app).get(`/api/v1/communities/${slug}`).set(auth(member.token));
    expectStatus(detail, 200);
    expect(detail.body.community.owner.nickname).toBe('member1');
    expect(detail.body.community.yourRole).toBe('member');
    h.close();
  });

  it('removes a community when the owner is its only member', async () => {
    const h = makeHarness();
    const solo = await registerUser(h.app, { nickname: 'solo1' });
    const other = await registerUser(h.app, { nickname: 'other1' });
    const c = await request(h.app).post('/api/v1/communities').set(auth(solo.token)).send({ name: 'Solo Crew', city: 'Bandung' });
    expectStatus(c, 201);
    const slug = c.body.community.slug;
    const del = await request(h.app).delete('/api/v1/auth/account').set(auth(solo.token)).send({ password: 'password123' });
    expectStatus(del, 200);
    expect((await request(h.app).get(`/api/v1/communities/${slug}`).set(auth(other.token))).status).toBe(404);
    h.close();
  });
});

describe('profile validation & discovery privacy', () => {
  it('rejects invalid profile data and accepts valid', async () => {
    const h2 = makeHarness();
    const u = await registerUser(h2.app, { nickname: 'player1' });
    const bad = await request(h2.app)
      .put('/api/v1/fighters/me/profile')
      .set(auth(u.token))
      .send({ ...baseProfile, weightKg: 400 }); // out of bounds
    expect(bad.status).toBe(400);

    const ok = await request(h2.app)
      .put('/api/v1/fighters/me/profile')
      .set(auth(u.token))
      .send(baseProfile);
    expectStatus(ok, 200);

    // Profile visible publicly, but never coordinates/email/birth date:
    const p = await request(h2.app).get('/api/v1/fighters/1').set(auth(u.token));
    expectStatus(p, 200);
    const json = JSON.stringify(p.body);
    expect(json).not.toContain('password_hash');
    expect(json).not.toContain('@example.com');
    h2.close();
  });
});