/**
 * routes/exercises.ts – the exercise library (read-only).
 *
 *   GET /api/exercises/categories                       -> [{ category, count }]
 *   GET /api/exercises?category=chest&search=press&difficulty=beginner
 *   GET /api/exercises/:id                              -> exercise + plans that use it + personal best and history
 */
import { Router } from 'express';
import { query } from '../config/db.js';
import { HttpError } from '../utils/httpError.js';
import { CATEGORIES, LEVELS, idParam } from '../utils/validate.js';
import { requireAuth, currentUserId } from '../middleware/auth.js';

export const exercisesRouter = Router();
exercisesRouter.use(requireAuth);

// ------------------------------------------------------- category counts
exercisesRouter.get('/categories', async (_req, res) => {
  const { rows } = await query<{ category: string; count: number }>(
    'SELECT category, COUNT(*)::int AS count FROM exercises GROUP BY category',
  );
  // Return all 7 categories in a fixed, friendly order (even if one were empty).
  const counts = new Map(rows.map((r) => [r.category, r.count]));
  res.json({ categories: CATEGORIES.map((c) => ({ category: c, count: counts.get(c) ?? 0 })) });
});

// ------------------------------------------------------------- list/search
exercisesRouter.get('/', async (req, res) => {
  // Build the WHERE clause dynamically, but values still go in as $n params.
  const where: string[] = [];
  const params: unknown[] = [];

  const category = String(req.query.category ?? '');
  if (category && category !== 'all') {
    if (!(CATEGORIES as readonly string[]).includes(category)) throw new HttpError(400, 'Unknown category');
    params.push(category);
    where.push(`category = $${params.length}`);
  }

  const difficulty = String(req.query.difficulty ?? '');
  if (difficulty && difficulty !== 'all') {
    if (!(LEVELS as readonly string[]).includes(difficulty)) throw new HttpError(400, 'Unknown difficulty');
    params.push(difficulty);
    where.push(`difficulty = $${params.length}`);
  }

  const search = String(req.query.search ?? '').trim().slice(0, 60);
  if (search) {
    // ILIKE = case-insensitive match. Also search inside the muscles array.
    params.push(`%${search}%`);
    const p = `$${params.length}`;
    where.push(`(name ILIKE ${p} OR equipment ILIKE ${p} OR array_to_string(primary_muscles, ' ') ILIKE ${p})`);
  }

  const { rows } = await query(
    `SELECT id, slug, name, category, difficulty, equipment, primary_muscles, description, image_url, calories_per_min
       FROM exercises
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY array_position(ARRAY['chest','back','legs','arms','shoulders','abs','cardio']::varchar[], category), name`,
    params,
  );
  res.json({ exercises: rows });
});

// ------------------------------------------------------------------ detail
exercisesRouter.get('/:id', async (req, res) => {
  const id = idParam(req.params.id, 'Exercise');
  const userId = currentUserId(req);

  const { rows } = await query('SELECT * FROM exercises WHERE id = $1', [id]);
  if (!rows.length) throw new HttpError(404, 'Exercise not found');

  const [plans, best, history] = await Promise.all([
    // Plans (built-in or the user's own) that contain this exercise
    query(
      `SELECT DISTINCT p.id, p.name, p.difficulty
         FROM workout_plans p JOIN workout_plan_exercises pe ON pe.plan_id = p.id
        WHERE pe.exercise_id = $1 AND (p.user_id IS NULL OR p.user_id = $2)
        ORDER BY p.name`,
      [id, userId],
    ),
    // The user's personal best on this exercise
    query(
      `SELECT MAX(le.weight_kg) AS best_weight, MAX(le.reps)::int AS best_reps, COUNT(*)::int AS times_logged
         FROM workout_log_exercises le JOIN workout_logs l ON l.id = le.log_id
        WHERE le.exercise_id = $1 AND l.user_id = $2`,
      [id, userId],
    ),
    // Best weight and reps on each of the last 30 training days (for the chart)
    query(
      `SELECT l.performed_on, MAX(le.weight_kg) AS weight_kg, MAX(le.reps)::int AS reps
         FROM workout_log_exercises le JOIN workout_logs l ON l.id = le.log_id
        WHERE le.exercise_id = $1 AND l.user_id = $2
        GROUP BY l.performed_on ORDER BY l.performed_on DESC LIMIT 30`,
      [id, userId],
    ),
  ]);

  res.json({ exercise: rows[0], plans: plans.rows, personal: best.rows[0], history: history.rows.reverse() }); // oldest → newest
});
