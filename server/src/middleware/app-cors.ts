import type { RequestHandler } from 'express';

const APP_HOST = 'appassets.androidplatform.net';

/**
 * The Android app serves its UI from inside the APK, so its API calls are cross-origin.
 * Only that fixed in-app origin is allowed (plain http outside production, for emulators).
 * Auth uses bearer tokens, so credentials/cookies are deliberately not enabled.
 */
export function appCors(): RequestHandler {
  return (req, res, next) => {
    const origin = req.headers.origin;
    const allowed =
      origin === `https://${APP_HOST}` ||
      (process.env.NODE_ENV !== 'production' && origin === `http://${APP_HOST}`);
    res.vary('Origin');
    if (!allowed) return next();
    res.setHeader('Access-Control-Allow-Origin', origin);
    if (req.method !== 'OPTIONS') return next();
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Max-Age', '600');
    res.status(204).end();
  };
}
