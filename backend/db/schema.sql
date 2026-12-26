-- =====================================================================
--  Pulseform – PostgreSQL schema
--  Run automatically by `npm run db:init` (see src/scripts/initDb.ts).
--  Every statement uses IF NOT EXISTS, so running it twice is harmless.
--  NOTE: the pre-existing table "fitness" in this database is NOT touched.
-- =====================================================================

-- ---------------------------------------------------------------------
-- USERS – one row per registered client.
-- Passwords are never stored: only a bcrypt hash of them.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id             SERIAL PRIMARY KEY,
  name           VARCHAR(80)  NOT NULL,
  email          VARCHAR(160) NOT NULL UNIQUE,          -- stored lower-case
  password_hash  TEXT         NOT NULL,
  goal           VARCHAR(40)  NOT NULL DEFAULT 'general_fitness',
  fitness_level  VARCHAR(20)  NOT NULL DEFAULT 'beginner'
                 CHECK (fitness_level IN ('beginner','intermediate','advanced')),
  height_cm      NUMERIC(5,1) CHECK (height_cm IS NULL OR height_cm BETWEEN 50 AND 260),
  weight_kg      NUMERIC(5,1) CHECK (weight_kg IS NULL OR weight_kg BETWEEN 20 AND 400),
  weekly_goal    SMALLINT     NOT NULL DEFAULT 4 CHECK (weekly_goal BETWEEN 1 AND 14),
  bio            VARCHAR(280),
  active_plan_id INTEGER,                                -- FK added below (plans table not created yet)
  created_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------
-- EXERCISES – the exercise library. The 7 categories are enforced by
-- a CHECK constraint, so bad data can never get in.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS exercises (
  id               SERIAL PRIMARY KEY,
  slug             VARCHAR(80)  NOT NULL UNIQUE,          -- e.g. 'barbell-bench-press'
  name             VARCHAR(100) NOT NULL,
  category         VARCHAR(20)  NOT NULL
                   CHECK (category IN ('chest','back','legs','arms','shoulders','abs','cardio')),
  difficulty       VARCHAR(20)  NOT NULL
                   CHECK (difficulty IN ('beginner','intermediate','advanced')),
  equipment        VARCHAR(60)  NOT NULL,
  primary_muscles  TEXT[]       NOT NULL DEFAULT '{}',    -- Postgres array
  description      TEXT         NOT NULL,
  instructions     TEXT[]       NOT NULL DEFAULT '{}',    -- ordered steps
  tips             TEXT,
  image_url        TEXT         NOT NULL,
  calories_per_min NUMERIC(4,1) NOT NULL DEFAULT 6
);
CREATE INDEX IF NOT EXISTS idx_exercises_category ON exercises(category);

-- ---------------------------------------------------------------------
-- WORKOUT PLANS – user_id NULL  => built-in plan everyone can see
--                 user_id = X   => custom plan only user X can see
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS workout_plans (
  id               SERIAL PRIMARY KEY,
  slug             VARCHAR(80) UNIQUE,                    -- only built-in plans have one
  user_id          INTEGER REFERENCES users(id) ON DELETE CASCADE,
  name             VARCHAR(100) NOT NULL,
  description      TEXT NOT NULL DEFAULT '',
  difficulty       VARCHAR(20) NOT NULL
                   CHECK (difficulty IN ('beginner','intermediate','advanced')),
  focus            VARCHAR(40) NOT NULL DEFAULT 'full_body',
  days_per_week    SMALLINT    NOT NULL DEFAULT 3,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_plans_user ON workout_plans(user_id);

-- Each row = one exercise inside a plan, with its sets / reps / rest.
CREATE TABLE IF NOT EXISTS workout_plan_exercises (
  id           SERIAL PRIMARY KEY,
  plan_id      INTEGER  NOT NULL REFERENCES workout_plans(id) ON DELETE CASCADE,
  exercise_id  INTEGER  NOT NULL REFERENCES exercises(id)     ON DELETE CASCADE,
  position     SMALLINT NOT NULL,                         -- order inside the plan
  sets         SMALLINT NOT NULL CHECK (sets BETWEEN 1 AND 20),
  reps         VARCHAR(20) NOT NULL,                      -- '10', '8-12', '45 sec'
  rest_seconds SMALLINT NOT NULL DEFAULT 60 CHECK (rest_seconds BETWEEN 0 AND 600)
);
CREATE INDEX IF NOT EXISTS idx_plan_ex_plan ON workout_plan_exercises(plan_id);

-- Now that workout_plans exists, link users.active_plan_id to it
-- (wrapped in a DO block so it is only added once).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_active_plan_fk') THEN
    ALTER TABLE users ADD CONSTRAINT users_active_plan_fk
      FOREIGN KEY (active_plan_id) REFERENCES workout_plans(id) ON DELETE SET NULL;
  END IF;
END $$;

-- ---------------------------------------------------------------------
-- WORKOUT LOGS – a completed workout session (progress tracking).
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS workout_logs (
  id               SERIAL PRIMARY KEY,
  user_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_id          INTEGER REFERENCES workout_plans(id) ON DELETE SET NULL,
  title            VARCHAR(100) NOT NULL,
  performed_on     DATE NOT NULL DEFAULT CURRENT_DATE,
  duration_minutes SMALLINT NOT NULL CHECK (duration_minutes BETWEEN 1 AND 600),
  calories         INTEGER  NOT NULL DEFAULT 0 CHECK (calories >= 0),
  notes            VARCHAR(500),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_logs_user_date ON workout_logs(user_id, performed_on DESC);

-- The individual exercises performed inside a logged workout.
CREATE TABLE IF NOT EXISTS workout_log_exercises (
  id           SERIAL PRIMARY KEY,
  log_id       INTEGER NOT NULL REFERENCES workout_logs(id) ON DELETE CASCADE,
  exercise_id  INTEGER NOT NULL REFERENCES exercises(id)    ON DELETE CASCADE,
  sets         SMALLINT NOT NULL CHECK (sets BETWEEN 0 AND 50),
  reps         SMALLINT NOT NULL DEFAULT 0 CHECK (reps BETWEEN 0 AND 500),
  weight_kg    NUMERIC(6,2) NOT NULL DEFAULT 0 CHECK (weight_kg >= 0)
);
CREATE INDEX IF NOT EXISTS idx_log_ex_log ON workout_log_exercises(log_id);

-- ---------------------------------------------------------------------
-- BODY METRICS – body-weight history (one entry per user per day).
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS body_metrics (
  id            SERIAL PRIMARY KEY,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recorded_on   DATE    NOT NULL DEFAULT CURRENT_DATE,
  weight_kg     NUMERIC(5,1) NOT NULL CHECK (weight_kg BETWEEN 20 AND 400),
  body_fat_pct  NUMERIC(4,1) CHECK (body_fat_pct IS NULL OR body_fat_pct BETWEEN 2 AND 70),
  UNIQUE (user_id, recorded_on)
);
