import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { auth, baseProfile, expectStatus, makeHarness, registerUser, setProfile } from '../helpers.js';

describe('events & communities', () => {
  let h: ReturnType<typeof makeHarness>;
  let u1: Awaited<ReturnType<typeof registerUser>>;
  let u2: Awaited<ReturnType<typeof registerUser>>;
  let u3: Awaited<ReturnType<typeof registerUser>>;

  beforeAll(async () => {
    h = makeHarness();
    u1 = await registerUser(h.app, { nickname: 'org1' });
    u2 = await registerUser(h.app, { nickname: 'reg1' });
    u3 = await registerUser(h.app, { nickname: 'reg2' });
    for (const u of [u1, u2, u3]) await setProfile(h.app, u.token, baseProfile);
  });
  afterAll(() => h.close());

  const future = () => new Date(Date.now() + 86400_000).toISOString();

  it('requires auth on events and communities', async () => {
    expect((await request(h.app).get('/api/v1/events')).status).toBe(401);
    expect((await request(h.app).get('/api/v1/communities')).status).toBe(401);
  });

  it('creates events with capacity; enforces capacity and waitlist', async () => {
    const created = await request(h.app).post('/api/v1/events').set(auth(u1.token)).send({
      title: 'Test Smoker',
      discipline: 'Boxing',
      format: 'smoker',
      ruleset: 'light-contact',
      city: 'Jakarta',
      startsAt: future(),
      capacity: 1,
      safetyRequirements: ['headgear'],
    });
    expectStatus(created, 201);
    expect(created.body.event.organizer.nickname).toBe('org1');

    const id = created.body.event.id;
    const r2 = await request(h.app).post(`/api/v1/events/${id}/register`).set(auth(u2.token)).send({ weightKg: 70 });
    expectStatus(r2, 201);
    expect(r2.body.registration.status).toBe('registered');

    const r3 = await request(h.app).post(`/api/v1/events/${id}/register`).set(auth(u3.token)).send({});
    expectStatus(r3, 201);
    expect(r3.body.registration.status).toBe('waitlist');

    const detail = await request(h.app).get(`/api/v1/events/${id}`).set(auth(u1.token));
    expect(detail.body.event.yourRegistration).toBeNull();
    const regs = await request(h.app).get(`/api/v1/events/${id}/registrations`).set(auth(u1.token));
    expectStatus(regs, 200);
    expect(regs.body.registrations).toHaveLength(2);
  });

  it('enforces capacity atomically under concurrent registrations', async () => {
    const created = await request(h.app).post('/api/v1/events').set(auth(u1.token)).send({
      title: 'Atomic capacity event',
      discipline: 'Boxing',
      format: 'smoker',
      city: 'Jakarta',
      startsAt: future(),
      capacity: 1,
    });
    expectStatus(created, 201);
    const id = created.body.event.id;
    // Two concurrent registrations against capacity 1: exactly one must be 'registered'.
    const [r1, r2] = await Promise.all([
      request(h.app).post(`/api/v1/events/${id}/register`).set(auth(u2.token)).send({}),
      request(h.app).post(`/api/v1/events/${id}/register`).set(auth(u3.token)).send({}),
    ]);
    expect(r1.status).toBe(201);
    expect(r2.status).toBe(201);
    const statuses = [r1.body.registration.status, r2.body.registration.status].sort();
    expect(statuses).toEqual(['registered', 'waitlist']);
    const regs = await request(h.app).get(`/api/v1/events/${id}/registrations`).set(auth(u1.token));
    expectStatus(regs, 200);
    const registered = regs.body.registrations.filter((x: { status: string }) => x.status === 'registered');
    expect(registered).toHaveLength(1);
  });

  it('non-organizers cannot view registrations (403), and unregister works', async () => {
    const created = await request(h.app).post('/api/v1/events').set(auth(u1.token)).send({
      title: 'Test Open Mat',
      discipline: 'BJJ',
      format: 'open-mat',
      city: 'Bandung',
      startsAt: future(),
      capacity: 50,
    });
    const id = created.body.event.id;
    const forbidden = await request(h.app).get(`/api/v1/events/${id}/registrations`).set(auth(u2.token));
    expect(forbidden.status).toBe(403);

    // u2 registers, then cancels.
    const reg = await request(h.app).post(`/api/v1/events/${id}/register`).set(auth(u2.token)).send({});
    expectStatus(reg, 201);
    const ok = await request(h.app).post(`/api/v1/events/${id}/unregister`).set(auth(u2.token));
    expectStatus(ok, 200);
    const again = await request(h.app).post(`/api/v1/events/${id}/register`).set(auth(u2.token)).send({});
    expectStatus(again, 201);
  });

  it('creates communities, join/leave, and gates thread/posts to members', async () => {
    const c = await request(h.app).post('/api/v1/communities').set(auth(u1.token)).send({
      name: 'Test Crew',
      city: 'Jakarta',
      disciplines: ['Boxing'],
    });
    expectStatus(c, 201);
    const slug = c.body.community.slug;

    const joined = await request(h.app).post(`/api/v1/communities/${slug}/join`).set(auth(u2.token));
    expectStatus(joined, 200);
    expect(joined.body.community.yourRole).toBe('member');

    const nonMemberThread = await request(h.app).post(`/api/v1/communities/${slug}/threads`).set(auth(u3.token)).send({ title: 'hello there', body: 'y' });
    expect(nonMemberThread.status).toBe(403);

    const thread = await request(h.app).post(`/api/v1/communities/${slug}/threads`).set(auth(u2.token)).send({ title: 'Open mat?', body: 'Sunday' });
    expectStatus(thread, 201);
    const threadId = thread.body.thread.id;

    const replyByNonMember = await request(h.app).post(`/api/v1/communities/threads/${threadId}/posts`).set(auth(u3.token)).send({ body: 'hello there' });
    expect(replyByNonMember.status).toBe(403);

    const reply = await request(h.app).post(`/api/v1/communities/threads/${threadId}/posts`).set(auth(u2.token)).send({ body: 'Count me in' });
    expectStatus(reply, 201);

    // Only the author or a moderator can delete posts.
    const deleteByOther = await request(h.app).delete(`/api/v1/communities/posts/${reply.body.post.id}`).set(auth(u3.token));
    expect(deleteByOther.status).toBe(403);
    const deleteByAuthor = await request(h.app).delete(`/api/v1/communities/posts/${reply.body.post.id}`).set(auth(u2.token));
    expectStatus(deleteByAuthor, 200);
  });
});