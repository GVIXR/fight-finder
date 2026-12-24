import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { makeHarness } from '../helpers.js';

const HOST = 'appassets.androidplatform.net';

describe('Android app CORS', () => {
  let h: ReturnType<typeof makeHarness>;
  beforeAll(() => {
    h = makeHarness();
  });
  afterEach(() => vi.unstubAllEnvs());
  afterAll(() => h.close());

  const preflight = (origin: string) =>
    request(h.app).options('/api/v1/auth/me').set('Origin', origin).set('Access-Control-Request-Method', 'GET');

  it('answers preflight for the in-app origin', async () => {
    const res = await preflight(`https://${HOST}`);
    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe(`https://${HOST}`);
    expect(res.headers['access-control-allow-credentials']).toBeUndefined();
  });

  it('does not allow other origins', async () => {
    const res = await preflight('https://evil.example');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('allows the http in-app origin only outside production', async () => {
    expect((await preflight(`http://${HOST}`)).headers['access-control-allow-origin']).toBe(`http://${HOST}`);
    vi.stubEnv('NODE_ENV', 'production');
    expect((await preflight(`http://${HOST}`)).headers['access-control-allow-origin']).toBeUndefined();
  });
});
