import path from 'node:path';

const env = process.env;
const isProd = env.NODE_ENV === 'production';

const jwtSecret = env.FIGHT_FINDER_JWT_SECRET ?? '';
if (isProd && jwtSecret.length < 32) {
  throw new Error('FIGHT_FINDER_JWT_SECRET must be set (>= 32 chars) in production');
}

export const config = {
  isProd,
  port: Number(env.PORT ?? 8080),
  dbPath: env.FIGHT_FINDER_DB ?? path.resolve(process.cwd(), 'fight-finder.db'),
  jwtSecret: jwtSecret || 'dev-only-insecure-secret-do-not-use-in-prod',
  accessTokenTtl: env.FIGHT_FINDER_ACCESS_TTL ?? '15m',
  refreshTokenTtlSec: Number(env.FIGHT_FINDER_REFRESH_TTL_SEC ?? 60 * 60 * 24 * 30),
  rateWindowMs: Number(env.FIGHT_FINDER_RATE_WINDOW_MS ?? 60_000),
  rateMax: Number(env.FIGHT_FINDER_RATE_MAX ?? 150),
  /** Minimum age for contact-sport features (sparring, competition events). */
  minAgeYears: 18,
} as const;