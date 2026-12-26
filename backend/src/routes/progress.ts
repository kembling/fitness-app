/**
 * routes/progress.ts – workout history, body weight and statistics.
 *
 *   GET    /api/progress/logs?limit=20&offset=0
 *   GET    /api/progress/logs/:id
 *   POST   /api/progress/logs        { title, performed_on, duration_minutes, calories?, notes?, plan_id?, exercises:[…] }
 *   DELETE /api/progress/logs/:id
 *   GET    /api/progress/metrics     -> body-weight history
 *   POST   /api/progress/metrics     { recorded_on, weight_kg, body_fat_pct? }
 *   DELETE /api/progress/metrics/:id
 *   GET    /api/progress/stats       -> charts data + personal records
 */
import { Router } from 'express';
import { query, withTransaction } from '../config/db.js';
import { HttpError } from '../utils/httpError.js';
import * as v from '../utils/validate.js';
import { requireAuth, currentUserId } from '../middleware/auth.js';

export const progressRouter = Router();
progressRouter.use(requireAuth);

// ====================================================== WORKOUT LOGS
progressRouter.get('/logs', async (req, res) => {
  const userId = currentUserId(req);
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
  const offset = Math.max(Number(req.query.offset) || 0, 0);

  const [logs, total] = await Promise.all([
    query(
      `SELECT l.id, l.title, l.performed_on, l.duration_minutes, l.calories, l.notes, l.plan_id,
              COUNT(le.id)::int AS exercise_count,
              COALESCE(SUM(le.sets),0)::int AS total_sets,
              COALESCE(SUM(le.sets * le.reps * le.weight_kg),0)::float AS volume_kg,
              COALESCE(ARRAY_AGG(DISTINCT e.category) FILTER (WHERE e.id IS NOT NULL), '{}') AS categories
         FROM workout_logs l
         LEFT JOIN workout_log_exercises le ON le.log_id = l.id
         LEFT JOIN exercises e ON e.id = le.exercise_id
        WHERE l.user_id = $1
        GROUP BY l.id
        ORDER BY l.performed_on DESC, l.created_at DESC
        LIMIT $2 OFFSET $3`,
      [userId, limit, offset],
    ),
    query<{ count: number }>('SELECT COUNT(*)::int AS count FROM workout_logs WHERE user_id = $1', [userId]),
  ]);
  res.json({ logs: logs.rows, total: total.rows[0].count });
});

progressRouter.get('/logs/:id', async (req, res) => {
  const userId = currentUserId(req);
  const id = v.idParam(req.params.id, 'Workout');
  const { rows } = await query(
    `SELECT l.*, p.name AS plan_name FROM workout_logs l
       LEFT JOIN workout_plans p ON p.id = l.plan_id
      WHERE l.id = $1 AND l.user_id = $2`,
    [id, userId],
  );
  if (!rows.length) throw new HttpError(404, 'Workout not found');
  const exercises = await query(
    `SELECT le.id, le.sets, le.reps, le.weight_kg, e.id AS exercise_id, e.name, e.category, e.image_url
       FROM workout_log_exercises le JOIN exercises e ON e.id = le.exercise_id
      WHERE le.log_id = $1 ORDER BY le.id`,
    [id],
  );
  res.json({ log: { ...rows[0], exercises: exercises.rows } });
});

progressRouter.post('/logs', async (req, res) => {
  const userId = currentUserId(req);
  const b = req.body;

  const title = v.str(b, 'title', { min: 2, max: 100 });
  const performedOn = v.date(b, 'performed_on', true); // null => today
  const duration = v.int(b, 'duration_minutes', { min: 1, max: 600 })!;
  let calories = v.int(b, 'calories', { min: 0, max: 10000, optional: true });
  const notes = v.str(b, 'notes', { max: 500, optional: true });
  const planId = v.int(b, 'plan_id', { min: 1, max: 1_000_000, optional: true });

  const list: unknown[] = Array.isArray(b?.exercises) ? b.exercises : [];
  if (list.length > 30) throw new HttpError(400, 'Too many exercises in one workout');
  const exercises = list.map((item, i) => {
    const row = item as Record<string, unknown>;
    try {
      return {
        exercise_id: v.int(row, 'exercise_id', { min: 1, max: 1_000_000 })!,
        sets: v.int(row, 'sets', { min: 0, max: 50 })!,
        reps: v.int(row, 'reps', { min: 0, max: 500, optional: true }) ?? 0,
        weight_kg: v.num(row, 'weight_kg', { min: 0, max: 1000, optional: true }) ?? 0,
      };
    } catch (err) {
      if (err instanceof HttpError) throw new HttpError(400, `Exercise ${i + 1}: ${err.message}`);
      throw err;
    }
  });

  // A plan id must point to a plan this user can actually see.
  if (planId) {
    const ok = await query('SELECT 1 FROM workout_plans WHERE id = $1 AND (user_id IS NULL OR user_id = $2)', [planId, userId]);
    if (!ok.rowCount) throw new HttpError(400, 'Unknown workout plan');
  }

  // No calories given? Estimate: duration × average kcal/min of the exercises
  // (or 6 kcal/min – a moderate workout – if none were listed).
  if (calories === null) {
    let perMin = 6;
    if (exercises.length) {
      const { rows } = await query<{ avg: number | null }>(
        'SELECT AVG(calories_per_min)::float AS avg FROM exercises WHERE id = ANY($1::int[])',
        [exercises.map((e) => e.exercise_id)],
      );
      perMin = rows[0].avg ?? 6;
    }
    calories = Math.round(duration * perMin);
  }

  const logId = await withTransaction(async (db) => {
    const { rows } = await db.query<{ id: number }>(
      `INSERT INTO workout_logs (user_id, plan_id, title, performed_on, duration_minutes, calories, notes)
       VALUES ($1, $2, $3, COALESCE($4::date, CURRENT_DATE), $5, $6, $7) RETURNING id`,
      [userId, planId, title, performedOn, duration, calories, notes],
    );
    for (const ex of exercises) {
      await db.query(
        'INSERT INTO workout_log_exercises (log_id, exercise_id, sets, reps, weight_kg) VALUES ($1, $2, $3, $4, $5)',
        [rows[0].id, ex.exercise_id, ex.sets, ex.reps, ex.weight_kg],
      );
    }
    return rows[0].id;
  });

  res.status(201).json({ id: logId, calories });
});

progressRouter.delete('/logs/:id', async (req, res) => {
  const id = v.idParam(req.params.id, 'Workout');
  const result = await query('DELETE FROM workout_logs WHERE id = $1 AND user_id = $2', [id, currentUserId(req)]);
  if (!result.rowCount) throw new HttpError(404, 'Workout not found');
  res.json({ ok: true });
});

// ====================================================== BODY METRICS
progressRouter.get('/metrics', async (req, res) => {
  const { rows } = await query(
    `SELECT id, recorded_on, weight_kg, body_fat_pct FROM body_metrics
      WHERE user_id = $1 ORDER BY recorded_on DESC LIMIT 120`,
    [currentUserId(req)],
  );
  res.json({ metrics: rows });
});

progressRouter.post('/metrics', async (req, res) => {
  const userId = currentUserId(req);
  const recordedOn = v.date(req.body, 'recorded_on', true);
  const weight = v.num(req.body, 'weight_kg', { min: 20, max: 400 })!;
  const bodyFat = v.num(req.body, 'body_fat_pct', { min: 2, max: 70, optional: true });

  // One entry per day: logging twice on the same day updates the entry ("upsert").
  const { rows } = await withTransaction(async (db) => {
    const result = await db.query(
      `INSERT INTO body_metrics (user_id, recorded_on, weight_kg, body_fat_pct)
       VALUES ($1, COALESCE($2::date, CURRENT_DATE), $3, $4)
       ON CONFLICT (user_id, recorded_on)
       DO UPDATE SET weight_kg = EXCLUDED.weight_kg, body_fat_pct = EXCLUDED.body_fat_pct
       RETURNING id, recorded_on, weight_kg, body_fat_pct`,
      [userId, recordedOn, weight, bodyFat],
    );
    // Keep the profile's "current weight" equal to the most recent entry.
    await db.query(
      `UPDATE users SET weight_kg = (SELECT weight_kg FROM body_metrics WHERE user_id = $1
                                      ORDER BY recorded_on DESC LIMIT 1) WHERE id = $1`,
      [userId],
    );
    return result;
  });
  res.status(201).json({ metric: rows[0] });
});

progressRouter.delete('/metrics/:id', async (req, res) => {
  const id = v.idParam(req.params.id, 'Entry');
  const result = await query('DELETE FROM body_metrics WHERE id = $1 AND user_id = $2', [id, currentUserId(req)]);
  if (!result.rowCount) throw new HttpError(404, 'Entry not found');
  res.json({ ok: true });
});

// ============================================================ STATS
progressRouter.get('/stats', async (req, res) => {
  const userId = currentUserId(req);

  const [totals, weekly, categories, records] = await Promise.all([
    query(
      `SELECT COUNT(*)::int AS workouts,
              COALESCE(SUM(duration_minutes),0)::int AS minutes,
              COALESCE(SUM(calories),0)::int AS calories,
              COALESCE(ROUND(AVG(duration_minutes)),0)::int AS avg_minutes
         FROM workout_logs WHERE user_id = $1`,
      [userId],
    ),
    // Workouts + minutes for each of the last 8 weeks (generate_series fills empty weeks with 0).
    query(
      `SELECT to_char(w.week_start, 'YYYY-MM-DD') AS week_start,
              COUNT(l.id)::int AS workouts,
              COALESCE(SUM(l.duration_minutes),0)::int AS minutes
         FROM generate_series(date_trunc('week', CURRENT_DATE) - INTERVAL '7 weeks',
                              date_trunc('week', CURRENT_DATE), INTERVAL '1 week') AS w(week_start)
         LEFT JOIN workout_logs l
           ON l.user_id = $1 AND date_trunc('week', l.performed_on) = w.week_start
        GROUP BY w.week_start ORDER BY w.week_start`,
      [userId],
    ),
    // How many sets were done per muscle category.
    query(
      `SELECT e.category, SUM(le.sets)::int AS sets
         FROM workout_log_exercises le
         JOIN workout_logs l ON l.id = le.log_id
         JOIN exercises e ON e.id = le.exercise_id
        WHERE l.user_id = $1
        GROUP BY e.category ORDER BY sets DESC`,
      [userId],
    ),
    // Personal records: heaviest weight lifted per exercise.
    query(
      `SELECT DISTINCT ON (e.id) e.id AS exercise_id, e.name, e.category, le.weight_kg, le.reps, l.performed_on
         FROM workout_log_exercises le
         JOIN workout_logs l ON l.id = le.log_id
         JOIN exercises e ON e.id = le.exercise_id
        WHERE l.user_id = $1 AND le.weight_kg > 0
        ORDER BY e.id, le.weight_kg DESC, le.reps DESC`,
      [userId],
    ),
  ]);

  res.json({
    totals: totals.rows[0],
    weekly: weekly.rows,
    categories: categories.rows,
    records: records.rows.sort((a, b) => b.weight_kg - a.weight_kg).slice(0, 8),
  });
});
