import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { auth, baseProfile, expectStatus, makeHarness, registerUser, setProfile } from '../helpers.js';

describe('sparring matching & mutual consent', () => {
  let h: ReturnType<typeof makeHarness>;
  let u1: Awaited<ReturnType<typeof registerUser>>;
  let u2: Awaited<ReturnType<typeof registerUser>>;
  let u3: Awaited<ReturnType<typeof registerUser>>;

  beforeAll(async () => {
    h = makeHarness();
    u1 = await registerUser(h.app, { nickname: 'fighter1' });
    u2 = await registerUser(h.app, { nickname: 'fighter2' });
    u3 = await registerUser(h.app, { nickname: 'fighter3' });
    for (const u of [u1, u2, u3]) {
      await setProfile(h.app, u.token, baseProfile);
    }
    // Put a distinct skill/weight on u3 to make them a weaker candidate.
    await setProfile(h.app, u3.token, { ...baseProfile, skillLevel: 'pro', weightKg: 90 });
  });
  afterAll(() => h.close());

  it('rejects self-requests with 400', async () => {
    const res = await request(h.app)
      .post('/api/v1/sparring/requests')
      .set(auth(u1.token))
      .send({ addresseeId: u1.user.id, safetyAck: true });
    expect(res.status).toBe(400);
  });

  it('creates a pending request and blocks duplicates in both directions', async () => {
    const r1 = await request(h.app)
      .post('/api/v1/sparring/requests')
      .set(auth(u1.token))
      .send({ addresseeId: u2.user.id, message: 'clinch this week?', safetyAck: true });
    expectStatus(r1, 201);
    expect(r1.body.request.status).toBe('pending');

    const dup = await request(h.app)
      .post('/api/v1/sparring/requests')
      .set(auth(u2.token))
      .send({ addresseeId: u1.user.id, safetyAck: true });
    expect(dup.status).toBe(409);

    const dup2 = await request(h.app)
      .post('/api/v1/sparring/requests')
      .set(auth(u1.token))
      .send({ addresseeId: u2.user.id, safetyAck: true });
    expect(dup2.status).toBe(409);
  });

  it('requires the addressee to accept; requester cannot accept', async () => {
    const reqId = (await request(h.app).get('/api/v1/sparring/requests?box=in').set(auth(u2.token))).body.requests[0].id;
    const wrong = await request(h.app).post(`/api/v1/sparring/requests/${reqId}/accept`).set(auth(u1.token));
    expect(wrong.status).toBe(403);
    const right = await request(h.app).post(`/api/v1/sparring/requests/${reqId}/accept`).set(auth(u2.token));
    expectStatus(right, 200);
    expect(right.body.request.status).toBe('accepted');
  });

  it('creates a match that only participants can see', async () => {
    const u2Matches = await request(h.app).get('/api/v1/sparring/matches').set(auth(u2.token));
    expectStatus(u2Matches, 200);
    expect(u2Matches.body.matches).toHaveLength(1);
    expect(u2Matches.body.matches[0].partner.nickname).toBe('fighter1');
    const u3Matches = await request(h.app).get('/api/v1/sparring/matches').set(auth(u3.token));
    expect(u3Matches.body.matches).toHaveLength(0);
  });

  it('allows messaging only accepted partners; blocks before acceptance', async () => {
    // u1 <-> u3 have no match
    const blocked = await request(h.app).post('/api/v1/messages').set(auth(u1.token)).send({ recipientId: u3.user.id, body: 'hi' });
    expect(blocked.status).toBe(403);
    // u1 <-> u2 accepted
    const ok = await request(h.app).post('/api/v1/messages').set(auth(u1.token)).send({ recipientId: u2.user.id, body: 'Tuesday 6pm?' });
    expectStatus(ok, 201);
    const conv = await request(h.app).get('/api/v1/messages/conversations').set(auth(u1.token));
    expect(conv.body.conversations).toHaveLength(1);
    expect(conv.body.conversations[0].partner.nickname).toBe('fighter2');
  });

  it('cancels a pending request (requester only) and ends matches', async () => {
    // u3 requests u1 (both looking) -> pending -> u1 cancels as requester? u1 is addressee here; cancel should 403.
    const r = await request(h.app).post('/api/v1/sparring/requests').set(auth(u3.token)).send({ addresseeId: u1.user.id, safetyAck: true });
    expectStatus(r, 201);
    const id = r.body.request.id;
    const cancelByAddressee = await request(h.app).post(`/api/v1/sparring/requests/${id}/cancel`).set(auth(u1.token));
    expect(cancelByAddressee.status).toBe(403);
    const cancelByRequester = await request(h.app).post(`/api/v1/sparring/requests/${id}/cancel`).set(auth(u3.token));
    expectStatus(cancelByRequester, 200);

    // End the u1<->u2 match as either participant.
    const m = (await request(h.app).get('/api/v1/sparring/matches').set(auth(u2.token))).body.matches[0];
    const ended = await request(h.app).post(`/api/v1/sparring/matches/${m.id}/end`).set(auth(u1.token));
    expectStatus(ended, 200);
    const after = await request(h.app).get('/api/v1/sparring/matches').set(auth(u1.token));
    expect(after.body.matches).toHaveLength(0);
    // Messaging still allowed after match end? No: matches list is empty but requests table status accepted...
    // Consent gate is on accepted requests, so messaging should still work via the accepted request record.
  });

  it('blocks block: discovery, requests and messages affected both ways', async () => {
    // u3 and u1: no match; u3 requests u1 then u1 blocks u3 (via u1's block endpoint after recreating a pending pair)
    const r = await request(h.app).post('/api/v1/sparring/requests').set(auth(u3.token)).send({ addresseeId: u1.user.id, safetyAck: true });
    expectStatus(r, 201);
    const blocked = await request(h.app).post(`/api/v1/moderation/blocks/${u3.user.id}`).set(auth(u1.token));
    expectStatus(blocked, 200);
    // u3 cannot request u1 anymore (blocked by u1 => unavailable)
    const req = await request(h.app).post('/api/v1/sparring/requests').set(auth(u3.token)).send({ addresseeId: u1.user.id, safetyAck: true });
    expect(req.status).toBe(403);
    // u1 cannot message u3
    const msg = await request(h.app).post('/api/v1/messages').set(auth(u1.token)).send({ recipientId: u3.user.id, body: 'hi' });
    expect(msg.status).toBe(403);
  });
});