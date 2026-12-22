import type { DatabaseSync } from 'node:sqlite';
import type { NextFunction, Request, Response } from 'express';

export interface Ctx {
  db: DatabaseSync;
  jwtSecret: string;
  accessTtl: string;
  refreshTtlSec: number;
  minAgeYears: number;
}

/** Wraps async route handlers so rejections reach the error handler. */
export const wrap =
  (fn: (req: Request, res: Response) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => {
    fn(req, res).catch(next);
  };

/** Insert an in-app notification (best-effort). */
export function notify(db: DatabaseSync, userId: number, type: string, payload: Record<string, unknown>): void {
  db.prepare('INSERT INTO notifications (user_id, type, payload) VALUES (?, ?, ?)').run(
    userId,
    type,
    JSON.stringify(payload),
  );
}