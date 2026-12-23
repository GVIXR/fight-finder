import { createHash, randomBytes } from 'node:crypto';
import type { DB } from '../db/client.js';

const TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

/** Creates a single-use email verification token (stores only its SHA-256 hash). */
export function createEmailVerificationToken(db: DB, userId: number): string {
  const token = randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO email_verification_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)').run(
    userId,
    hashToken(token),
    Date.now() + TTL_MS,
  );
  return token;
}

/** Consumes a verification token and marks the account verified. Returns userId or null. */
export function consumeEmailVerificationToken(db: DB, token: string): number | null {
  const row = db.prepare('SELECT id, user_id, expires_at, used_at FROM email_verification_tokens WHERE token_hash = ?').get(
    hashToken(token),
  ) as { id: number; user_id: number; expires_at: number; used_at: number | null } | undefined;
  if (!row || row.used_at !== null || row.expires_at < Date.now()) return null;
  db.prepare('UPDATE email_verification_tokens SET used_at = ? WHERE id = ?').run(Date.now(), row.id);
  db.prepare("UPDATE users SET email_verified_at = datetime('now') WHERE id = ?").run(row.user_id);
  return row.user_id;
}