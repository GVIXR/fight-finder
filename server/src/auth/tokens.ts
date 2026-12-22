import { createHash, randomBytes } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import type { DB } from '../db/client.js';

/**
 * Auth token layer.
 * - Access tokens: short-lived HS256 JWTs (stateless).
 * - Refresh tokens: opaque 256-bit secrets, stored hashed (SHA-256), rotated on use.
 */

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

function secretKey(secret: string): Uint8Array {
  return new TextEncoder().encode(secret);
}

export async function issueAccessToken(userId: number, email: string, jwtSecret: string, ttl: string): Promise<string> {
  return new SignJWT({ email, typ: 'access' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(String(userId))
    .setIssuedAt()
    .setExpirationTime(ttl)
    .sign(secretKey(jwtSecret));
}

export async function verifyAccessToken(token: string, jwtSecret: string): Promise<{ sub: string; email?: string }> {
  const { payload } = await jwtVerify(token, secretKey(jwtSecret));
  if (payload.typ !== 'access' || typeof payload.sub !== 'string') {
    throw new Error('invalid token');
  }
  return { sub: payload.sub, email: payload.email as string | undefined };
}

export async function issueRefreshToken(db: DB, userId: number, ttlSec: number): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const expiresAt = new Date(Date.now() + ttlSec * 1000).toISOString();
  db.prepare('INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)').run(
    userId,
    tokenHash,
    expiresAt,
  );
  return token;
}

/** Rotates a refresh token: revokes the old one and returns a fresh pair. Throws if invalid/expired/revoked. */
export async function rotateRefreshToken(
  db: DB,
  token: string,
  userId: number,
  email: string,
  jwtSecret: string,
  accessTtl: string,
  refreshTtlSec: number,
): Promise<TokenPair> {
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const row = db
    .prepare('SELECT id, user_id, expires_at, revoked FROM refresh_tokens WHERE token_hash = ?')
    .get(tokenHash) as { id: number; user_id: number; expires_at: string; revoked: number } | undefined;
  if (!row || row.revoked === 1 || row.user_id !== userId) throw new Error('invalid refresh token');
  if (new Date(row.expires_at).getTime() < Date.now()) throw new Error('refresh token expired');
  db.prepare('UPDATE refresh_tokens SET revoked = 1 WHERE id = ?').run(row.id);
  const accessToken = await issueAccessToken(userId, email, jwtSecret, accessTtl);
  const refreshToken = await issueRefreshToken(db, userId, refreshTtlSec);
  return { accessToken, refreshToken };
}

export function revokeAllRefreshTokens(db: DB, userId: number): void {
  db.prepare('UPDATE refresh_tokens SET revoked = 1 WHERE user_id = ?').run(userId);
}