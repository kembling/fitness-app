/**
 * routes/auth.ts – registration, login, logout and "who am I?".
 *
 *   POST /api/auth/register   { name, email, password, goal?, fitness_level? }  -> 201 { user }
 *   POST /api/auth/login      { email, password }        -> 200 { user }
 *   POST /api/auth/logout                                -> 200 { ok: true }
 *   GET  /api/auth/me         (needs login)              -> 200 { user }
 */
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { query } from '../config/db.js';
import { HttpError } from '../utils/httpError.js';
import * as v from '../utils/validate.js';
import { startSession, endSession, requireAuth, currentUserId } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { USER_COLUMNS, type PublicUser } from './users.js';

export const authRouter = Router();

/** bcrypt "cost": 2^12 hashing rounds – slow on purpose so stolen hashes are hard to crack. */
const BCRYPT_ROUNDS = 12;

/** Max 10 FAILED login/register attempts per IP every 15 minutes. */
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10 });

// ---------------------------------------------------------------- register
authRouter.post('/register', authLimiter, async (req, res) => {
  const name = v.str(req.body, 'name', { min: 2, max: 80 });
  const email = v.email(req.body);
  const password = v.password(req.body);
  // Optional onboarding answers (fall back to sensible defaults)
  const goal = v.oneOf(req.body, 'goal', v.GOALS, true) ?? 'general_fitness';
  const level = v.oneOf(req.body, 'fitness_level', v.LEVELS, true) ?? 'beginner';

  // Friendly message if the email is already used (the UNIQUE constraint is the real guard).
  const exists = await query('SELECT 1 FROM users WHERE email = $1', [email]);
  if (exists.rowCount) {
    throw new HttpError(409, 'An account with this email already exists', { email: 'Email already registered' });
  }

  const hash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const { rows } = await query<PublicUser>(
    `INSERT INTO users (name, email, password_hash, goal, fitness_level)
     VALUES ($1, $2, $3, $4, $5) RETURNING ${USER_COLUMNS}`,
    [name, email, hash, goal, level],
  );

  startSession(res, rows[0].id); // logged in immediately after sign-up
  res.status(201).json({ user: rows[0] });
});

// ------------------------------------------------------------------- login
authRouter.post('/login', authLimiter, async (req, res) => {
  const email = v.email(req.body);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  const { rows } = await query<{ id: number; password_hash: string }>(
    'SELECT id, password_hash FROM users WHERE email = $1',
    [email],
  );

  // Same message whether the email or the password is wrong, so attackers
  // cannot discover which emails are registered.
  const ok = rows.length > 0 && (await bcrypt.compare(password, rows[0].password_hash));
  if (!ok) throw new HttpError(401, 'Incorrect email or password');

  startSession(res, rows[0].id);
  const user = await query<PublicUser>(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [rows[0].id]);
  res.json({ user: user.rows[0] });
});

// ------------------------------------------------------------------ logout
authRouter.post('/logout', (_req, res) => {
  endSession(res);
  res.json({ ok: true });
});

// ---------------------------------------------------------------------- me
authRouter.get('/me', requireAuth, async (req, res) => {
  const { rows } = await query<PublicUser>(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [currentUserId(req)]);
  if (!rows.length) {
    endSession(res); // account was deleted – clear the stale cookie
    throw new HttpError(401, 'Please log in to continue');
  }
  res.json({ user: rows[0] });
});
