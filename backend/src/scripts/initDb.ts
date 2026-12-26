/**
 * initDb.ts – sets up the PostgreSQL database in one command.
 *
 *   npm run db:init    create tables (if missing) + load exercises/plans + demo user
 *   npm run db:reset   DROP the app's tables first, then do the above
 *
 * The pre-existing "fitness" table in the database is never touched.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { pool, withTransaction } from '../config/db.js';
import { env } from '../config/env.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_DIR = path.resolve(__dirname, '../../db');

export const DEMO_EMAIL = 'demo@pulseform.app';
export const DEMO_PASSWORD = 'Demo1234';

async function runSqlFile(file: string) {
  const sql = await fs.readFile(path.join(DB_DIR, file), 'utf8');
  await pool.query(sql); // pg can run a whole multi-statement file in one call
  console.log(`  ✓ ran ${file}`);
}

/** Small deterministic random generator so the demo data is the same every time. */
function seededRandom(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

/** Create a demo account with ~5 weeks of realistic history (only once). */
async function createDemoUser() {
  const exists = await pool.query('SELECT id FROM users WHERE email = $1', [DEMO_EMAIL]);
  if (exists.rowCount) {
    console.log(`  • demo user already exists (${DEMO_EMAIL})`);
    return;
  }

  const rand = seededRandom(42);
  const hash = await bcrypt.hash(DEMO_PASSWORD, 12);

  await withTransaction(async (db) => {
    const plan = await db.query<{ id: number }>(`SELECT id FROM workout_plans WHERE slug = 'upper-body-sculpt'`);
    const user = await db.query<{ id: number }>(
      `INSERT INTO users (name, email, password_hash, goal, fitness_level, height_cm, weight_kg, weekly_goal, bio, active_plan_id)
       VALUES ('Alex Morgan', $1, $2, 'build_muscle', 'intermediate', 178, 78.4, 4,
               'Training for my first half-marathon while building strength.', $3)
       RETURNING id`,
      [DEMO_EMAIL, hash, plan.rows[0]?.id ?? null],
    );
    const userId = user.rows[0].id;

    // Plans to rotate through, with their exercises
    const plans = await db.query<{ id: number; name: string }>(
      `SELECT id, name FROM workout_plans
        WHERE slug IN ('upper-body-sculpt','leg-day-power','hiit-cardio-burn','core-crusher')`,
    );
    const planExercises = await db.query<{ plan_id: number; exercise_id: number; sets: number; category: string }>(
      `SELECT pe.plan_id, pe.exercise_id, pe.sets, e.category
         FROM workout_plan_exercises pe JOIN exercises e ON e.id = pe.exercise_id
        WHERE pe.plan_id = ANY($1::int[]) ORDER BY pe.position`,
      [plans.rows.map((p) => p.id)],
    );

    // Starting weights per exercise that slowly increase (progressive overload)
    const baseWeight: Record<string, number> = { chest: 24, back: 45, legs: 60, arms: 12, shoulders: 14, abs: 0, cardio: 0 };

    // ~4 workouts a week for the last 35 days
    for (let daysAgo = 35; daysAgo >= 0; daysAgo--) {
      const trainToday = daysAgo === 0 ? false : rand() < 0.58;
      if (!trainToday) continue;
      const p = plans.rows[Math.floor(rand() * plans.rows.length)];
      const progress = (35 - daysAgo) / 35; // 0 → 1 over the period
      const duration = 35 + Math.round(rand() * 30);

      const log = await db.query<{ id: number }>(
        `INSERT INTO workout_logs (user_id, plan_id, title, performed_on, duration_minutes, calories, notes)
         VALUES ($1, $2, $3, CURRENT_DATE - $4::int, $5, $6, $7) RETURNING id`,
        [userId, p.id, p.name, daysAgo, duration, Math.round(duration * (6.5 + rand() * 3)),
         rand() < 0.3 ? 'Felt strong today 💪' : null],
      );
      for (const ex of planExercises.rows.filter((e) => e.plan_id === p.id)) {
        const w = baseWeight[ex.category] ?? 0;
        const weight = w ? Math.round((w * (1 + progress * 0.15)) / 2.5) * 2.5 : 0;
        await db.query(
          'INSERT INTO workout_log_exercises (log_id, exercise_id, sets, reps, weight_kg) VALUES ($1,$2,$3,$4,$5)',
          [log.rows[0].id, ex.exercise_id, ex.sets, 8 + Math.floor(rand() * 5), weight],
        );
      }
    }

    // Weight trending from 81.0 kg to 78.4 kg, logged every ~3 days
    for (let daysAgo = 42, i = 0; daysAgo >= 0; daysAgo -= 3, i++) {
      const trend = 81 - (42 - daysAgo) * (2.6 / 42);
      const noise = (rand() - 0.5) * 0.6;
      const weight = daysAgo === 0 ? 78.4 : +(trend + noise).toFixed(1);
      await db.query(
        `INSERT INTO body_metrics (user_id, recorded_on, weight_kg) VALUES ($1, CURRENT_DATE - $2::int, $3)`,
        [userId, daysAgo, weight],
      );
    }
  });
  console.log(`  ✓ demo user created  →  ${DEMO_EMAIL} / ${DEMO_PASSWORD}`);
}

async function main() {
  console.log(`\nSetting up database "${env.db.database}" on ${env.db.host}:${env.db.port} …`);

  if (process.argv.includes('--reset')) {
    // Order does not matter thanks to CASCADE. The legacy "fitness" table is NOT listed.
    await pool.query(`DROP TABLE IF EXISTS workout_log_exercises, workout_logs, body_metrics,
                      workout_plan_exercises, workout_plans, exercises, users CASCADE`);
    console.log('  ✓ dropped existing app tables');
  }

  await runSqlFile('schema.sql');
  await runSqlFile('seed.sql');
  await createDemoUser();

  const counts = await pool.query(
    `SELECT (SELECT COUNT(*) FROM exercises)::int AS exercises,
            (SELECT COUNT(*) FROM workout_plans WHERE user_id IS NULL)::int AS plans,
            (SELECT COUNT(*) FROM users)::int AS users`,
  );
  console.log('  ✓ done:', counts.rows[0], '\n');
}

main()
  .catch((err) => {
    console.error('\n✗ Database setup failed:', err.message);
    if (err.code === '28P01') console.error('  → wrong DB_PASSWORD in backend/.env');
    if (err.code === '3D000') console.error(`  → database "${env.db.database}" does not exist. Create it with: CREATE DATABASE ${env.db.database};`);
    if (err.code === 'ECONNREFUSED') console.error('  → PostgreSQL is not running on that host/port');
    process.exitCode = 1;
  })
  .finally(() => pool.end());
