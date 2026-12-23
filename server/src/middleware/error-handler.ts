import type { ErrorRequestHandler } from 'express';
import { HttpError } from '../lib/http.js';

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof HttpError) {
    // Include both a stable `error` value (existing clients/tests) and a human `message`.
    res.status(err.status).json({ error: err.message, message: err.message });
    return;
  }
  // SQLite unique/constaint violations -> conflict
  if (typeof err === 'object' && err !== null && 'code' in err && String(err.code).startsWith('SQLITE_CONSTRAINT')) {
    res.status(409).json({ error: 'conflict', message: 'Resource already exists.' });
    return;
  }
  console.error(err);
  res.status(500).json({ error: 'internal', message: 'Something went wrong.' });
};