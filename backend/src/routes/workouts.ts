/**
 * routes/workouts.ts – workout plans (built-in + user-created).
 *
 *   GET    /api/workouts/plans?difficulty=&owner=mine|builtin
 *   GET    /api/workouts/plans/:id
 *   POST   /api/workouts/plans                { name, description, difficulty, focus, days_per_week, exercises:[…] }
 *   PUT    /api/workouts/plans/:id            (own plans only – same body as POST)
 *   DELETE /api/workouts/plans/:id            (own plans only)
 *   POST   /api/workouts/plans/:id/activate   -> sets it as the user's current plan
 *   POST   /api/workouts/plans/deactivate     -> clears the current plan
 */
import { Router } from 'express';
import type { PoolClient } from 'pg';
import { query, withTransaction } from '../config/db.js';
import { HttpError } from '../utils/httpError.js';
import * as v from '../utils/validate.js';
import { requireAuth, currentUserId } from '../middleware/auth.js';

export const workoutsRouter = Router();
workoutsRouter.use(requireAuth);

const FOCUSES = ['full_body', 'upper_body', 'legs', 'abs', 'cardio', 'strength'] as const;

/**
 * Shared SELECT for plan cards: adds exercise count, an estimated
 * session length and the list of categories the plan trains.
 * Estimated minutes ≈ for every exercise: sets × (≈45 s work + rest).
 */
const PLAN_SUMMARY_SQL = `
  SELECT p.id, p.name, p.description, p.difficulty, p.focus, p.days_per_week,
         p.user_id IS NOT NULL                          AS is_custom,
         COUNT(pe.id)::int                              AS exercise_count,
         COALESCE(CEIL(SUM(pe.sets * (45 + pe.rest_seconds)) / 60.0), 0)::int AS est_minutes,
         COALESCE(ARRAY_AGG(DISTINCT e.category) FILTER (WHERE e.id IS NOT NULL), '{}') AS categories
    FROM workout_plans p
    LEFT JOIN workout_plan_exercises pe ON pe.plan_id = p.id
    LEFT JOIN exercises e ON e.id = pe.exercise_id`;

// --------------------------------------------------------------- list
workoutsRouter.get('/plans', async (req, res) => {
  const userId = currentUserId(req);
  const params: unknown[] = [userId];
  const where = ['(p.user_id IS NULL OR p.user_id = $1)']; // never show other users' plans

  const difficulty = String(req.query.difficulty ?? '');
  if (difficulty && difficulty !== 'all') {
    if (!(v.LEVELS as readonly string[]).includes(difficulty)) throw new HttpError(400, 'Unknown difficulty');
    params.push(difficulty);
    where.push(`p.difficulty = $${params.length}`);
  }
  if (req.query.owner === 'mine') where.push('p.user_id = $1');
  if (req.query.owner === 'builtin') where.push('p.user_id IS NULL');

  const { rows } = await query(
    `${PLAN_SUMMARY_SQL}
      WHERE ${where.join(' AND ')}
      GROUP BY p.id
      ORDER BY (p.user_id IS NULL), array_position(ARRAY['beginner','intermediate','advanced']::varchar[], p.difficulty), p.name`,
    params,
  );
  const active = await query<{ active_plan_id: number | null }>('SELECT active_plan_id FROM users WHERE id = $1', [userId]);
  res.json({ plans: rows, active_plan_id: active.rows[0]?.active_plan_id ?? null });
});

/** Load one plan the user may see, with its ordered exercise list. */
async function loadPlan(planId: number, userId: number) {
  const { rows } = await query<{ id: number; [column: string]: unknown }>(
    `${PLAN_SUMMARY_SQL} WHERE p.id = $1 AND (p.user_id IS NULL OR p.user_id = $2) GROUP BY p.id`,
    [planId, userId],
  );
  if (!rows.length) throw new HttpError(404, 'Workout plan not found');
  const exercises = await query(
    `SELECT pe.id, pe.position, pe.sets, pe.reps, pe.rest_seconds,
            e.id AS exercise_id, e.name, e.category, e.equipment, e.image_url, e.difficulty, e.calories_per_min
       FROM workout_plan_exercises pe JOIN exercises e ON e.id = pe.exercise_id
      WHERE pe.plan_id = $1
      ORDER BY pe.position`,
    [planId],
  );
  return { ...rows[0], exercises: exercises.rows };
}

// ------------------------------------------------------------- detail
workoutsRouter.get('/plans/:id', async (req, res) => {
  const userId = currentUserId(req);
  const plan = await loadPlan(v.idParam(req.params.id, 'Workout plan'), userId);
  const [active, history] = await Promise.all([
    query<{ active_plan_id: number | null }>('SELECT active_plan_id FROM users WHERE id = $1', [userId]),
    query(
      `SELECT COUNT(*)::int AS times_completed, MAX(performed_on) AS last_completed
         FROM workout_logs WHERE user_id = $1 AND plan_id = $2`,
      [userId, plan.id],
    ),
  ]);
  res.json({ plan, is_active: active.rows[0]?.active_plan_id === plan.id, history: history.rows[0] });
});

/** Validate the body of POST/PUT /plans. */
function readPlanBody(body: Record<string, unknown> | undefined) {
  const name = v.str(body, 'name', { min: 3, max: 100 });
  const description = v.str(body, 'description', { max: 500, optional: true }) ?? '';
  const difficulty = v.oneOf(body, 'difficulty', v.LEVELS)!;
  const focus = v.oneOf(body, 'focus', FOCUSES, true) ?? 'full_body';
  const daysPerWeek = v.int(body, 'days_per_week', { min: 1, max: 7, optional: true }) ?? 3;

  const list = body?.exercises;
  if (!Array.isArray(list) || list.length === 0) {
    throw new HttpError(400, 'Add at least one exercise to your plan', { exercises: 'Required' });
  }
  if (list.length > 20) throw new HttpError(400, 'A plan can have at most 20 exercises');

  const exercises = list.map((item: Record<string, unknown>, i: number) => {
    const row = `Exercise ${i + 1}`;
    try {
      return {
        exercise_id: v.int(item, 'exercise_id', { min: 1, max: 1_000_000 })!,
        sets: v.int(item, 'sets', { min: 1, max: 20 })!,
        reps: v.str(item, 'reps', { min: 1, max: 20 }),
        rest_seconds: v.int(item, 'rest_seconds', { min: 0, max: 600, optional: true }) ?? 60,
      };
    } catch (err) {
      if (err instanceof HttpError) throw new HttpError(400, `${row}: ${err.message}`);
      throw err;
    }
  });
  return { name, description, difficulty, focus, daysPerWeek, exercises };
}

async function insertPlanExercises(db: PoolClient, planId: number, exercises: ReturnType<typeof readPlanBody>['exercises']) {
  for (const [i, ex] of exercises.entries()) {
    await db.query(
      `INSERT INTO workout_plan_exercises (plan_id, exercise_id, position, sets, reps, rest_seconds)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [planId, ex.exercise_id, i + 1, ex.sets, ex.reps, ex.rest_seconds],
    );
  }
}

// ------------------------------------------------------------- create
workoutsRouter.post('/plans', async (req, res) => {
  const userId = currentUserId(req);
  const p = readPlanBody(req.body);

  // Plan row + all its exercises are saved together, or not at all.
  const planId = await withTransaction(async (db) => {
    const { rows } = await db.query<{ id: number }>(
      `INSERT INTO workout_plans (user_id, name, description, difficulty, focus, days_per_week)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [userId, p.name, p.description, p.difficulty, p.focus, p.daysPerWeek],
    );
    await insertPlanExercises(db, rows[0].id, p.exercises);
    return rows[0].id;
  });

  res.status(201).json({ plan: await loadPlan(planId, userId) });
});

/** Throws 404/403 unless the plan exists and belongs to this user. */
async function assertOwnPlan(planId: number, userId: number) {
  const { rows } = await query<{ user_id: number | null }>('SELECT user_id FROM workout_plans WHERE id = $1', [planId]);
  if (!rows.length || (rows[0].user_id !== null && rows[0].user_id !== userId)) {
    throw new HttpError(404, 'Workout plan not found');
  }
  if (rows[0].user_id === null) throw new HttpError(403, 'Built-in plans cannot be changed');
}

// ------------------------------------------------------------- update
workoutsRouter.put('/plans/:id', async (req, res) => {
  const userId = currentUserId(req);
  const planId = v.idParam(req.params.id, 'Workout plan');
  await assertOwnPlan(planId, userId);
  const p = readPlanBody(req.body);

  await withTransaction(async (db) => {
    await db.query(
      `UPDATE workout_plans SET name=$1, description=$2, difficulty=$3, focus=$4, days_per_week=$5 WHERE id=$6`,
      [p.name, p.description, p.difficulty, p.focus, p.daysPerWeek, planId],
    );
    await db.query('DELETE FROM workout_plan_exercises WHERE plan_id = $1', [planId]);
    await insertPlanExercises(db, planId, p.exercises);
  });
  res.json({ plan: await loadPlan(planId, userId) });
});

// ------------------------------------------------------------- delete
workoutsRouter.delete('/plans/:id', async (req, res) => {
  const userId = currentUserId(req);
  const planId = v.idParam(req.params.id, 'Workout plan');
  await assertOwnPlan(planId, userId);
  await query('DELETE FROM workout_plans WHERE id = $1 AND user_id = $2', [planId, userId]);
  res.json({ ok: true });
});

// ----------------------------------------------------- activate plan
workoutsRouter.post('/plans/deactivate', async (req, res) => {
  await query('UPDATE users SET active_plan_id = NULL WHERE id = $1', [currentUserId(req)]);
  res.json({ ok: true, active_plan_id: null });
});

workoutsRouter.post('/plans/:id/activate', async (req, res) => {
  const userId = currentUserId(req);
  const plan = await loadPlan(v.idParam(req.params.id, 'Workout plan'), userId); // also checks access
  await query('UPDATE users SET active_plan_id = $1 WHERE id = $2', [plan.id, userId]);
  res.json({ ok: true, active_plan_id: plan.id });
});
