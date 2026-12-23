import { describe, it, expect, afterEach } from 'vitest';
import request from 'supertest';
import { makeHarness, registerUser, loginUser, expectStatus, baseProfile, type TestHarness } from '../helpers.js';

describe('admin moderation', () => {
  const harnesses: TestHarness[] = [];
  const setup = () => {
    const h = makeHarness();
    harnesses.push(h);
    return h;
  };
  afterEach(() => {
    while (harnesses.length > 0) harnesses.pop()!.close();
  });

  it('lets admins list/resolve reports, suspends users, and blocks non-admins', async () => {
    const h = setup();
    const reporter = await registerUser(h.app, { email: 'rep@example.com' });
    const target = await registerUser(h.app, { email: 'tgt@example.com' });
    const admin = await registerUser(h.app, { email: 'admin@example.com' });
    h.db.prepare('UPDATE users SET is_admin = 1 WHERE id = ?').run(admin.user.id);

    const reportRes = await request(h.app)
      .post('/api/v1/moderation/reports')
      .set('Authorization', `Bearer ${reporter.token}`)
      .send({ targetKind: 'user', targetId: target.user.id, reason: 'spam', details: 'test report' });
    expectStatus(reportRes, 201);

    // Non-admin cannot access the admin queue.
    expectStatus(
      await request(h.app).get('/api/v1/admin/reports').set('Authorization', `Bearer ${reporter.token}`),
      403,
    );

    const adminToken = await loginUser(h.app, 'admin@example.com');
    const list = await request(h.app).get('/api/v1/admin/reports').set('Authorization', `Bearer ${adminToken}`);
    expectStatus(list, 200);
    expect(list.body.reports).toHaveLength(1);
    const reportId = list.body.reports[0].id as number;

    // Suspend the target.
    expectStatus(
      await request(h.app)
        .post(`/api/v1/admin/reports/${reportId}/resolve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'suspend', days: 7 }),
      200,
    );
    expectStatus(
      await request(h.app)
        .put('/api/v1/fighters/me/profile')
        .set('Authorization', `Bearer ${target.token}`)
        .send(baseProfile),
      403,
    );

    const list2 = await request(h.app).get('/api/v1/admin/reports').set('Authorization', `Bearer ${adminToken}`);
    expect(list2.body.reports.find((r: { id: number }) => r.id === reportId)?.status).toBe('resolved');

    // Non-admin cannot resolve reports.
    const report2 = await request(h.app)
      .post('/api/v1/moderation/reports')
      .set('Authorization', `Bearer ${reporter.token}`)
      .send({ targetKind: 'user', targetId: admin.user.id, reason: 'other' });
    expectStatus(report2, 201);
    const list3 = await request(h.app).get('/api/v1/admin/reports').set('Authorization', `Bearer ${adminToken}`);
    const openId = list3.body.reports.find(
      (r: { id: number; target_id: number; status: string }) => r.target_id === admin.user.id && r.status === 'open',
    ) as { id: number } | undefined;
    expect(openId).toBeDefined();
    expectStatus(
      await request(h.app)
        .post(`/api/v1/admin/reports/${openId.id}/resolve`)
        .set('Authorization', `Bearer ${reporter.token}`)
        .send({ action: 'dismiss' }),
      403,
    );
  });
});