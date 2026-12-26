/**
 * routes/dashboard.ts – one call that returns everything the dashboard
 * screen needs, so the page loads with a single request.
 *
 *   GET /api/dashboard
 */
import { Router } from 'express';
import { query } from '../config/db.js';
import { requireAuth, currentUserId } from '../middleware/auth.js';

export const dashboardRouter = Router();
dashboardRouter.use(requireAuth);

/**
 * Current streak = number of consecutive days (ending today, or yesterday
 * if you have not trained yet today) with at least one workout.
 * `days` must be distinct 'YYYY-MM-DD' strings, newest first.
 */
export function computeStreak(days: string[], today: string): number {
  if (!days.length) return 0;
  const dayMs = 86_400_000;
  const toNum = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / dayMs;
  const t = toNum(today);
  let expected = toNum(days[0]);
  if (t - expected > 1) return 0; // last workout was 2+ days ago → streak broken
  let streak = 0;
  for (const d of days) {
    if (toNum(d) !== expected) break;
    streak += 1;
    expected -= 1;
  }
  return streak;
}

dashboardRouter.get('/', async (req, res) => {
  const userId = currentUserId(req);

  const [userQ, weekQ, last7Q, daysQ, recentQ, weightQ, todayQ] = await Promise.all([
    query(
      `SELECT u.name, u.goal, u.fitness_level, u.weekly_goal, u.active_plan_id, u.weight_kg
         FROM users u WHERE u.id = $1`,
      [userId],
    ),
    // This calendar week (Monday → Sunday)
    query(
      `SELECT COUNT(*)::int AS workouts,
              COALESCE(SUM(duration_minutes),0)::int AS minutes,
              COALESCE(SUM(calories),0)::int AS calories
         FROM workout_logs
        WHERE user_id = $1 AND performed_on >= date_trunc('week', CURRENT_DATE)`,
      [userId],
    ),
    // Minutes trained on each of the last 7 days (0 for rest days)
    query(
      `SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
              COALESCE(SUM(l.duration_minutes),0)::int AS minutes
         FROM generate_series(CURRENT_DATE - 6, CURRENT_DATE, INTERVAL '1 day') AS d(day)
         LEFT JOIN workout_logs l ON l.user_id = $1 AND l.performed_on = d.day::date
        GROUP BY d.day ORDER BY d.day`,
      [userId],
    ),
    query<{ d: string }>(
      `SELECT DISTINCT to_char(performed_on, 'YYYY-MM-DD') AS d FROM workout_logs
        WHERE user_id = $1 ORDER BY d DESC LIMIT 400`,
      [userId],
    ),
    query(
      `SELECT l.id, l.title, l.performed_on, l.duration_minutes, l.calories,
              COUNT(le.id)::int AS exercise_count
         FROM workout_logs l LEFT JOIN workout_log_exercises le ON le.log_id = l.id
        WHERE l.user_id = $1
        GROUP BY l.id ORDER BY l.performed_on DESC, l.created_at DESC LIMIT 5`,
      [userId],
    ),
    query<{ recorded_on: string; weight_kg: number }>(
      `SELECT recorded_on, weight_kg FROM body_metrics
        WHERE user_id = $1 ORDER BY recorded_on DESC LIMIT 30`,
      [userId],
    ),
    query<{ today: string }>(`SELECT to_char(CURRENT_DATE, 'YYYY-MM-DD') AS today`),
  ]);

  const user = userQ.rows[0];

  // Current plan preview (first 4 exercises)
  let activePlan = null;
  if (user?.active_plan_id) {
    const plan = await query(
      `SELECT p.id, p.name, p.difficulty, p.days_per_week,
              (SELECT COUNT(*)::int FROM workout_plan_exercises WHERE plan_id = p.id) AS exercise_count
         FROM workout_plans p WHERE p.id = $1`,
      [user.active_plan_id],
    );
    const ex = await query(
      `SELECT e.name, e.category, pe.sets, pe.reps FROM workout_plan_exercises pe
         JOIN exercises e ON e.id = pe.exercise_id
        WHERE pe.plan_id = $1 ORDER BY pe.position LIMIT 4`,
      [user.active_plan_id],
    );
    if (plan.rows.length) activePlan = { ...plan.rows[0], preview: ex.rows };
  }

  // Suggest a plan that matches the user's level if they have none active
  let suggestion = null;
  if (!activePlan) {
    const s = await query(
      `SELECT id, name, description, difficulty FROM workout_plans
        WHERE user_id IS NULL AND difficulty = $1 ORDER BY random() LIMIT 1`,
      [user?.fitness_level ?? 'beginner'],
    );
    suggestion = s.rows[0] ?? null;
  }

  // "Exercise of the day" – deterministic per day so it does not change on every refresh
  const featured = await query(
    `SELECT id, name, category, difficulty, image_url, description FROM exercises
      ORDER BY md5(id::text || CURRENT_DATE::text) LIMIT 1`,
  );

  const weights = weightQ.rows.slice().reverse(); // oldest → newest for the chart
  const weightChange = weights.length >= 2 ? +(weights[weights.length - 1].weight_kg - weights[0].weight_kg).toFixed(1) : null;

  res.json({
    user,
    week: { ...weekQ.rows[0], goal: user?.weekly_goal ?? 4 },
    last7: last7Q.rows,
    streak: computeStreak(daysQ.rows.map((r) => r.d), todayQ.rows[0].today),
    recent: recentQ.rows,
    weights,
    weight_change: weightChange,
    active_plan: activePlan,
    suggestion,
    featured: featured.rows[0] ?? null,
  });
});
