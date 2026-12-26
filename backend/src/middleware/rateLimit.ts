/**
 * rateLimit.ts – a minimal in-memory limiter against brute-force attacks.
 *
 * Applied to /api/auth/login and /api/auth/register. Only FAILED attempts
 * (responses with status 400+) are counted, so normal users are never
 * blocked – but someone guessing a password is stopped after `max` failures
 * per `windowMs` for the same IP address + email, receiving HTTP 429.
 * Keying on IP + email means one person's typos never lock out everyone
 * else on the same network (office, university, home router).
 *
 * (With several servers you would keep these counters in Redis instead of
 * memory; for a single server this is enough.)
 */
import type { Request, Response, NextFunction } from 'express';
import { HttpError } from '../utils/httpError.js';

export function rateLimit({ windowMs, max }: { windowMs: number; max: number }) {
  const failures = new Map<string, { count: number; resetAt: number }>();

  // Clean expired entries every minute so the Map cannot grow forever.
  setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of failures) if (entry.resetAt <= now) failures.delete(key);
  }, 60_000).unref();

  return (req: Request, res: Response, next: NextFunction) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const key = `${req.ip ?? 'unknown'}|${email}`;
    const now = Date.now();
    const entry = failures.get(key);

    // 1. Already too many failures in the current window? Block.
    if (entry && entry.resetAt > now && entry.count >= max) {
      res.setHeader('Retry-After', Math.ceil((entry.resetAt - now) / 1000));
      return next(new HttpError(429, 'Too many failed attempts. Please wait a few minutes and try again.'));
    }

    // 2. Otherwise let the request through, and count it once we know it failed.
    res.on('finish', () => {
      if (res.statusCode < 400) return;
      const current = failures.get(key);
      if (!current || current.resetAt <= Date.now()) {
        failures.set(key, { count: 1, resetAt: Date.now() + windowMs });
      } else {
        current.count += 1;
      }
    });
    next();
  };
}
