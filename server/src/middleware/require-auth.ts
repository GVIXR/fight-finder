import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { verifyAccessToken } from '../auth/tokens.js';
import { HttpError } from '../lib/http.js';

/** Requires a valid Bearer access token; populates req.user. */
export const requireAuth =
  (jwtSecret: string): RequestHandler =>
  async (req: Request, _res: Response, next: NextFunction) => {
    const header = req.headers.authorization ?? '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) {
      next(new HttpError(401, 'Authentication required.'));
      return;
    }
    try {
      const payload = await verifyAccessToken(token, jwtSecret);
      const id = Number(payload.sub);
      if (!Number.isInteger(id) || id <= 0) throw new Error('bad sub');
      req.user = { id, email: payload.email ?? '' };
      next();
    } catch {
      next(new HttpError(401, 'Invalid or expired token.'));
    }
  };