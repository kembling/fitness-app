/**
 * auth.ts – everything about "who is making this request?".
 *
 * HOW LOGIN WORKS
 * 1. On register/login the server creates a JWT (JSON Web Token) that
 *    contains the user's id and is signed with JWT_SECRET.
 * 2. The token is stored in an **httpOnly cookie** named `token`.
 *    httpOnly means browser JavaScript can NOT read it, so an XSS bug
 *    could not steal the session.
 * 3. The browser sends the cookie automatically with every request.
 * 4. `requireAuth` verifies the signature; if valid, it puts the user id
 *    on `req.userId`, otherwise it answers 401 Unauthorized.
 */
import type { Request, Response, NextFunction, CookieOptions } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { HttpError } from '../utils/httpError.js';

export const COOKIE_NAME = 'token';

const cookieOptions: CookieOptions = {
  httpOnly: true,                 // not readable from JS
  sameSite: 'lax',                // not sent on cross-site POSTs (CSRF protection)
  secure: env.isProduction,       // HTTPS-only in production
  path: '/',
  maxAge: env.sessionDays * 24 * 60 * 60 * 1000,
};

/** Create a signed token for a user and attach it to the response as a cookie. */
export function startSession(res: Response, userId: number): void {
  const token = jwt.sign({ sub: String(userId) }, env.jwtSecret, {
    expiresIn: `${env.sessionDays}d`,
  });
  res.cookie(COOKIE_NAME, token, cookieOptions);
}

/** Log out: tell the browser to delete the cookie. */
export function endSession(res: Response): void {
  const { maxAge: _ignored, ...clearOptions } = cookieOptions;
  res.clearCookie(COOKIE_NAME, clearOptions);
}

/** Return the user id inside a valid token, or null. */
export function readUserId(req: Request): number | null {
  // Cookie first; also accept "Authorization: Bearer <token>" for API tools like Postman.
  const header = req.headers.authorization;
  const token: string | undefined =
    req.cookies?.[COOKIE_NAME] ?? (header?.startsWith('Bearer ') ? header.slice(7) : undefined);
  if (!token) return null;
  try {
    const payload = jwt.verify(token, env.jwtSecret) as jwt.JwtPayload;
    const id = Number(payload.sub);
    return Number.isInteger(id) && id > 0 ? id : null;
  } catch {
    return null; // expired, tampered with, or signed with another secret
  }
}

/** Middleware: only lets the request through if the user is logged in. */
export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  const userId = readUserId(req);
  if (!userId) {
    next(new HttpError(401, 'Please log in to continue'));
    return;
  }
  req.userId = userId;
  next();
}

/** Small helper for route handlers: the logged-in user's id (always set after requireAuth). */
export function currentUserId(req: Request): number {
  if (!req.userId) throw new HttpError(401, 'Please log in to continue');
  return req.userId;
}
