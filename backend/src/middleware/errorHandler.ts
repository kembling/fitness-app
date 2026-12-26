/**
 * errorHandler.ts – the LAST middleware in the chain.
 *
 * Any error thrown in a route (Express 5 also catches rejected promises
 * from async handlers automatically) ends up here and is converted into
 * a consistent JSON response:   { "error": "message", "details": {...} }
 */
import type { Request, Response, NextFunction } from 'express';
import { HttpError } from '../utils/httpError.js';

/** 404 for unknown /api/... URLs. */
export function notFound(req: Request, _res: Response, next: NextFunction) {
  next(new HttpError(404, `No API route for ${req.method} ${req.originalUrl}`));
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  // 1. Our own, expected errors (validation, not found, unauthorised …)
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message, details: err.details });
    return;
  }

  // 2. Malformed JSON body sent by the client
  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({ error: 'Request body is not valid JSON' });
    return;
  }

  // 3. PostgreSQL constraint errors that slipped past validation
  const pgCode = (err as { code?: string })?.code;
  if (pgCode === '23505') {                       // unique_violation
    res.status(409).json({ error: 'That record already exists' });
    return;
  }
  if (pgCode === '23514' || pgCode === '22P02') { // check_violation / invalid text representation
    res.status(400).json({ error: 'Some of the values you sent are not allowed' });
    return;
  }
  if (pgCode === '23503') {                       // foreign_key_violation
    res.status(400).json({ error: 'A referenced item does not exist' });
    return;
  }

  // 4. Anything else is a bug: log it, but never leak internals to the client.
  console.error('[unhandled error]', err);
  res.status(500).json({ error: 'Something went wrong on our side. Please try again.' });
}
