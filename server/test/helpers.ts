import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { resetRateLimits } from '../src/middleware/rate-limit.js';

export interface TestHarness {
  app: ReturnType<typeof createApp>['app'];
  db: ReturnType<typeof createApp>['db'];
  close(): void;
}

export function makeHarness(): TestHarness {
  resetRateLimits(); // per-test isolation for the in-memory limiters
  const dir = mkdtempSync(path.join(tmpdir(), 'ff-test-'));
  const dbPath = path.join(dir, 'test.db');
  const handle = createApp({
    dbPath,
    jwtSecret: 'test-jwt-secret-at-least-32-chars-xxxxxxxxx',
    accessTtl: '15m',
    refreshTtlSec: 3600,
    minAgeYears: 18,
  });
  (handle.app as unknown as { __db?: ReturnType<typeof createApp>['db'] }).__db = handle.db;
  return { app: handle.app, db: handle.db, close: () => handle.close() };
}

const PASSWORD = 'password123';

export interface UserFixture {
  token: string;
  refreshToken: string;
  user: { id: number; nickname: string };
}

export async function registerUser(
  app: TestHarness['app'],
  opts: { nickname?: string; email?: string; birthDate?: string } = {},
): Promise<UserFixture> {
  const nickname = opts.nickname ?? `f${Math.random().toString(36).slice(2, 8)}`;
  const email = opts.email ?? `${nickname}@example.com`;
  const res = await request(app)
    .post('/api/v1/auth/register')
    .send({ email, password: PASSWORD, nickname, birthDate: opts.birthDate ?? '1995-01-01' });
  expectStatus(res, 201);
  const db = (app as unknown as { __db?: ReturnType<typeof createApp>['db'] }).__db;
  db?.prepare("UPDATE users SET email_verified_at = datetime('now') WHERE id = ?").run(res.body.user.id);
  return { token: res.body.accessToken, refreshToken: res.body.refreshToken, user: res.body.user };
}

export async function loginUser(app: TestHarness['app'], email: string, password = PASSWORD): Promise<string> {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password });
  expectStatus(res, 200);
  return res.body.accessToken;
}

export function expectStatus(res: request.Response, status: number): void {
  if (res.status !== status) {
    throw new Error(`Expected status ${status}, got ${res.status}: ${JSON.stringify(res.body)}`);
  }
}

/** Create a full profile for a user (needed before matching/discovery). */
export async function setProfile(
  app: TestHarness['app'],
  token: string,
  profile: Record<string, unknown>,
): Promise<void> {
  const res = await request(app).put('/api/v1/fighters/me/profile').set('Authorization', `Bearer ${token}`).send(profile);
  expectStatus(res, 200);
}

export const baseProfile = {
  primaryDiscipline: 'Boxing',
  disciplines: ['Boxing', 'Muay Thai'],
  skillLevel: 'intermediate',
  experienceYears: 3,
  weightKg: 70,
  heightCm: 175,
  preferredStyles: ['out-boxer'],
  trainingTypes: ['sparring', 'padwork'],
  availability: [
    { day: 1, from: '18:00', to: '21:00' },
    { day: 4, from: '19:00', to: '22:00' },
  ],
  lookingForSparring: true,
  aboutSafety: 'headgear, mouthguard, stop on tap',
};

export const auth = (token: string) => ({ Authorization: `Bearer ${token}` });