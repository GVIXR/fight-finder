import { createHash, randomBytes } from 'node:crypto';
import type { DB } from '../db/client.js';

const TTL_MS = 60 * 60 * 1000; // 1 hour
const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

/** Creates a single-use reset token (stores only its SHA-256 hash). Returns the plaintext token. */
export function createResetToken(db: DB, userId: number): string {
  const token = randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)').run(
    userId,
    hashToken(token),
    Date.now() + TTL_MS,
  );
  return token;
}

/** Consumes a single-use token; revokes the user's refresh tokens (session reset). Returns userId or null. */
export function consumeResetToken(db: DB, token: string): number | null {
  const row = db.prepare('SELECT id, user_id, expires_at, used_at FROM password_reset_tokens WHERE token_hash = ?').get(
    hashToken(token),
  ) as { id: number; user_id: number; expires_at: number; used_at: number | null } | undefined;
  if (!row || row.used_at !== null || row.expires_at < Date.now()) return null;
  db.prepare('UPDATE password_reset_tokens SET used_at = ? WHERE id = ?').run(Date.now(), row.id);
  db.prepare('DELETE FROM refresh_tokens WHERE user_id = ?').run(row.user_id);
  return row.user_id;
}