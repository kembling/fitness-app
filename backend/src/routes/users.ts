/**
 * routes/users.ts – profile management for the logged-in user.
 *
 *   GET    /api/users/me            -> profile + lifetime stats
 *   PUT    /api/users/me            -> update profile fields
 *   PUT    /api/users/me/password   -> change password
 *   DELETE /api/users/me            -> delete account (needs password)
 */
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { query, withTransaction } from '../config/db.js';
import { HttpError } from '../utils/httpError.js';
import * as v from '../utils/validate.js';
import { requireAuth, currentUserId, endSession } from '../middleware/auth.js';

/** The columns that are safe to send to the browser – never password_hash. */
export const USER_COLUMNS =
  'id, name, email, goal, fitness_level, height_cm, weight_kg, weekly_goal, bio, active_plan_id, created_at';

export interface PublicUser {
  id: number;
  name: string;
  email: string;
  goal: string;
  fitness_level: string;
  height_cm: number | null;
  weight_kg: number | null;
  weekly_goal: number;
  bio: string | null;
  active_plan_id: number | null;
  created_at: string;
}

export const usersRouter = Router();
usersRouter.use(requireAuth); // every route below needs a logged-in user

// The demo login is public, so online nobody may change its profile or password, or delete it.
usersRouter.use(async (req, _res, next) => {
  if (env.isProduction && req.method !== 'GET') {
    const { rows } = await query<{ email: string }>('SELECT email FROM users WHERE id = $1', [currentUserId(req)]);
    if (rows[0]?.email === env.demoEmail) {
      throw new HttpError(403, 'The demo account cannot be changed. Create your own free account instead.');
    }
  }
  next();
});

// --------------------------------------------------------------- read
usersRouter.get('/me', async (req, res) => {
  const userId = currentUserId(req);
  const [user, stats] = await Promise.all([
    query<PublicUser>(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [userId]),
    query(
      `SELECT COUNT(*)::int                      AS total_workouts,
              COALESCE(SUM(duration_minutes),0)::int AS total_minutes,
              COALESCE(SUM(calories),0)::int     AS total_calories
         FROM workout_logs WHERE user_id = $1`,
      [userId],
    ),
  ]);
  if (!user.rows.length) throw new HttpError(404, 'User not found');
  res.json({ user: user.rows[0], stats: stats.rows[0] });
});

// ------------------------------------------------------------- update
usersRouter.put('/me', async (req, res) => {
  const userId = currentUserId(req);
  const b = req.body;

  const name = v.str(b, 'name', { min: 2, max: 80 });
  const email = v.email(b);
  const goal = v.oneOf(b, 'goal', v.GOALS);
  const level = v.oneOf(b, 'fitness_level', v.LEVELS);
  const height = v.num(b, 'height_cm', { min: 50, max: 260, optional: true });
  const weight = v.num(b, 'weight_kg', { min: 20, max: 400, optional: true });
  const weeklyGoal = v.int(b, 'weekly_goal', { min: 1, max: 14 });
  const bio = v.str(b, 'bio', { max: 280, optional: true });

  // Is the new email taken by SOMEONE ELSE?
  const clash = await query('SELECT 1 FROM users WHERE email = $1 AND id <> $2', [email, userId]);
  if (clash.rowCount) throw new HttpError(409, 'That email is used by another account', { email: 'Email already in use' });

  const user = await withTransaction(async (db) => {
    const { rows } = await db.query<PublicUser>(
      `UPDATE users
          SET name=$1, email=$2, goal=$3, fitness_level=$4, height_cm=$5,
              weight_kg=$6, weekly_goal=$7, bio=$8, updated_at=NOW()
        WHERE id=$9
      RETURNING ${USER_COLUMNS}`,
      [name, email, goal, level, height, weight, weeklyGoal, bio, userId],
    );
    // Keep the weight history in sync: saving a weight on the profile
    // also records today's body-weight entry for the progress chart.
    if (weight !== null) {
      await db.query(
        `INSERT INTO body_metrics (user_id, recorded_on, weight_kg) VALUES ($1, CURRENT_DATE, $2)
         ON CONFLICT (user_id, recorded_on) DO UPDATE SET weight_kg = EXCLUDED.weight_kg`,
        [userId, weight],
      );
    }
    return rows[0];
  });

  res.json({ user });
});

// ----------------------------------------------------- change password
usersRouter.put('/me/password', async (req, res) => {
  const userId = currentUserId(req);
  const current = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
  const next = v.password(req.body, 'newPassword');

  const { rows } = await query<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = $1', [userId]);
  if (!rows.length || !(await bcrypt.compare(current, rows[0].password_hash))) {
    throw new HttpError(400, 'Current password is incorrect', { currentPassword: 'Incorrect password' });
  }
  if (await bcrypt.compare(next, rows[0].password_hash)) {
    throw new HttpError(400, 'New password must be different', { newPassword: 'Choose a different password' });
  }

  await query('UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2', [
    await bcrypt.hash(next, 12),
    userId,
  ]);
  res.json({ ok: true });
});

// ------------------------------------------------------ delete account
usersRouter.delete('/me', async (req, res) => {
  const userId = currentUserId(req);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const { rows } = await query<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = $1', [userId]);
  if (!rows.length || !(await bcrypt.compare(password, rows[0].password_hash))) {
    throw new HttpError(400, 'Password is incorrect', { password: 'Incorrect password' });
  }
  // ON DELETE CASCADE in the schema removes the user's plans, logs and metrics too.
  await query('DELETE FROM users WHERE id = $1', [userId]);
  endSession(res);
  res.json({ ok: true });
});
