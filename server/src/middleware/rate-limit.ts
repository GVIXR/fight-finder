import type { NextFunction, Request, RequestHandler, Response } from 'express';

/**
 * Simple fixed-window rate limiter, keyed per IP + bucket.
 * Intentionally in-memory for the MVP; production deployments should front this
 * with a reverse proxy limiter or swap the store for Redis (see docs/deployment.md).
 */

interface Bucket {
  count: number;
  resetAt: number;
}

const store = new Map<string, Bucket>();

export function rateLimit(opts: { name: string; windowMs: number; max: number }): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${opts.name}:${req.ip ?? 'unknown'}`;
    const now = Date.now();
    const bucket = store.get(key);
    if (!bucket || bucket.resetAt <= now) {
      store.set(key, { count: 1, resetAt: now + opts.windowMs });
      return next();
    }
    bucket.count++;
    if (bucket.count > opts.max) {
      res.setHeader('Retry-After', Math.ceil((bucket.resetAt - now) / 1000));
      res.status(429).json({ error: 'rate_limited', message: 'Too many requests, slow down.' });
      return;
    }
    next();
  };
}

/** Test helper: clears limiter state between test runs. */
export function resetRateLimits(): void {
  store.clear();
}