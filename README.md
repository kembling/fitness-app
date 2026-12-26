# Pulseform — Full-Stack Fitness App

Pulseform is a sample fitness web app. Clients create an account, browse an exercise library, follow
workout plans with a live session timer, and track their progress with charts and personal records.

| Layer     | Technology                                                                  |
|-----------|-----------------------------------------------------------------------------|
| Frontend  | HTML5, CSS3 + Tailwind CSS 4, vanilla JavaScript (ES modules, no framework) |
| Backend   | Node.js + Express 5, written in **TypeScript**                              |
| Database  | PostgreSQL (database `fitness`)                                             |
| API       | REST + JSON                                                                 |
| Auth      | bcrypt password hashing, JWT stored in an httpOnly cookie, protected routes |

---

## 1. Quick start

**You need:** Node.js 20 or newer and PostgreSQL 13 or newer (running).

```powershell
# 1. Install backend dependencies
cd backend
npm install

# 2. Configure (already done on this machine – .env exists)
copy .env.example .env        # then edit DB_PASSWORD etc. if different

# 3. Create tables + load exercises, plans and the demo account
npm run db:init

# 4. Start the server (also rebuilds the Tailwind CSS when you edit the frontend)
npm run dev
```

Open **http://localhost:3000**.

**Demo account:** `demo@pulseform.app` / `Demo1234`. You can also click **"Explore with the demo
account"** on the login page. It comes with 5 weeks of workout history and weight entries.

---

## 2. Database setup

The app uses the existing PostgreSQL database **`fitness`** (user `postgres`).
These settings live in `backend/.env`:

```env
DB_HOST=localhost
DB_PORT=5432
DB_USER=postgres
DB_PASSWORD=your-postgres-password
DB_NAME=fitness
```

If the database does not exist yet:

```sql
-- in psql or pgAdmin
CREATE DATABASE fitness;
```

Then run `npm run db:init` (inside `backend/`). It:

1. runs `backend/db/schema.sql`, which creates 7 tables (`IF NOT EXISTS`, so it is safe to re-run)
2. runs `backend/db/seed.sql`, which adds 35 exercises (7 categories × 5) and 7 built-in plans
3. creates the demo user with sample history (only once)

`npm run db:reset` drops the app's tables and rebuilds everything from scratch.
The pre-existing `fitness` table (`id, name, surnames`) is **never touched** by either command.

### Tables

```
users ──< workout_plans (custom plans, user_id NULL = built-in) ──< workout_plan_exercises >── exercises
  │                                                                                              │
  ├──< workout_logs ──< workout_log_exercises >──────────────────────────────────────────────────┘
  └──< body_metrics
```

| Table                    | Purpose                                                             |
|--------------------------|---------------------------------------------------------------------|
| `users`                  | Account, bcrypt password hash, goal, level, height, weight, weekly goal, current plan |
| `exercises`              | Library: category, difficulty, muscles, instructions (array), tip, image |
| `workout_plans`          | Built-in plans (`user_id IS NULL`) and users' custom plans          |
| `workout_plan_exercises` | Exercises in a plan, in order, with sets / reps / rest              |
| `workout_logs`           | Completed workouts (date, duration, calories, notes)                |
| `workout_log_exercises`  | What was done in each workout (sets, reps, weight)                  |
| `body_metrics`           | Body-weight history, one entry per user per day                     |

---

## 3. Features

| Feature | Where |
|---|---|
| Register (goal + level), log in, log out, "demo" login, password strength meter | `register.html`, `login.html` |
| Protected routes: the API returns 401 and `/app.html` redirects to login when signed out | `middleware/auth.ts`, `server.ts` |
| Personal dashboard: greeting, weekly goal, minutes, calories, streak, 7-day chart, current plan, recent workouts, weight trend, exercise of the day | `#/dashboard` |
| Exercise library: 7 category chips, live search, difficulty filter, detail page with steps, tip, muscles, personal best and progress chart | `#/exercises` |
| Workout plans: 7 built-in plans plus custom plans (create, edit, delete), set as current plan | `#/workouts` |
| Live session: timer with pause, tap-to-complete sets, rest countdown, reps/weight, save to history. Survives a page refresh | `#/workouts/:id/session` |
| Progress: totals, 8-week consistency chart, muscle-balance donut, weight chart with add/delete, personal records, paginated history, workout detail and delete | `#/progress` |
| Profile: edit details, BMI, change password, delete account | `#/profile` |
| Responsive: sidebar on desktop, slide-out menu and bottom tab bar on mobile | `css/app.css` |

---

## 4. Project structure

```
fitness-app/
├── README.md                    ← you are here
├── docs/CODE_WALKTHROUGH.md     ← file-by-file explanation of the code
├── backend/
│   ├── package.json             scripts: dev, css, build, start, db:init, db:reset, test:smoke
│   ├── tsconfig.json
│   ├── .env / .env.example      configuration (DB credentials, JWT secret)
│   ├── styles/tailwind.css     Tailwind setup (generates frontend/css/tailwind.css)
│   ├── db/
│   │   ├── schema.sql           table definitions
│   │   └── seed.sql             exercises + built-in plans
│   └── src/
│       ├── server.ts            Express app: security headers, routes, static files
│       ├── config/env.ts        typed configuration
│       ├── config/db.ts         PostgreSQL pool + transaction helper
│       ├── middleware/          auth (JWT cookie), rateLimit, errorHandler
│       ├── routes/              auth, users, exercises, workouts, progress, dashboard
│       ├── utils/               HttpError, input validation
│       ├── types/express.d.ts   adds req.userId to Express types
│       └── scripts/             initDb.ts (DB setup), smokeTest.ts (end-to-end API test)
└── frontend/                    served by Express as static files
    ├── index.html               landing page
    ├── login.html, register.html
    ├── app.html                 the logged-in single-page app shell
    ├── 404.html
    ├── css/                     base.css (design system), landing.css, auth.css, app.css
    ├── images/                  logo + 7 category illustrations (SVG)
    └── js/
        ├── api.js               every call to the backend
        ├── ui.js                safe HTML templates, toasts, modals, icons, formatters
        ├── charts.js            bar / line / donut charts (pure SVG + CSS)
        ├── barbell.js           which plates go on the bar, and the drawing of it
        ├── store.js             shared logged-in user state
        ├── app.js               router (hash URLs → views)
        ├── auth-page.js, landing.js
        └── views/               dashboard, exercises, workouts, session, progress, profile, log-workout, shared
```

---

## 5. REST API

All endpoints are under `/api` and use JSON. Everything except `register`, `login`, `logout` and
`health` requires the login cookie; without it you get `401`.

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/health` | Server + database check |
| POST | `/api/auth/register` | `{ name, email, password, goal?, fitness_level? }` |
| POST | `/api/auth/login` | `{ email, password }` sets the cookie |
| POST | `/api/auth/logout` | Clears the cookie |
| GET | `/api/auth/me` | The current user |
| GET / PUT / DELETE | `/api/users/me` | Profile + stats / update profile / delete account (`{ password }`) |
| PUT | `/api/users/me/password` | `{ currentPassword, newPassword }` |
| GET | `/api/exercises/categories` | Count per category |
| GET | `/api/exercises?category=&difficulty=&search=` | Filtered list |
| GET | `/api/exercises/:id` | Detail + plans using it + personal best + history |
| GET | `/api/workouts/plans?owner=mine\|builtin&difficulty=` | Plan cards |
| GET | `/api/workouts/plans/:id` | Plan with ordered exercises |
| POST / PUT / DELETE | `/api/workouts/plans[/:id]` | Create / edit / delete a custom plan |
| POST | `/api/workouts/plans/:id/activate`, `/plans/deactivate` | Set or clear the current plan |
| GET / POST | `/api/progress/logs` | History (paginated) / log a workout |
| GET / DELETE | `/api/progress/logs/:id` | Workout detail / delete |
| GET / POST | `/api/progress/metrics` | Weight history / add an entry (upsert per day) |
| DELETE | `/api/progress/metrics/:id` | Delete a weight entry |
| GET | `/api/progress/stats` | Totals, 8 weekly buckets, sets per category, personal records |
| GET | `/api/dashboard` | Everything the dashboard needs, in one call |

Errors always look like `{ "error": "Message", "details": { "field": "message" } }` with a matching
HTTP status (400 validation, 401 not logged in, 403 forbidden, 404 not found, 409 duplicate,
429 too many failed logins).

**Example:**

```bash
curl -c cookie.txt -H "Content-Type: application/json" \
     -d '{"email":"demo@pulseform.app","password":"Demo1234"}' http://localhost:3000/api/auth/login
curl -b cookie.txt "http://localhost:3000/api/exercises?category=legs"
```

---

## 6. Security

- Passwords are hashed with **bcrypt** (cost 12). The hash is never sent to the browser.
- The session is a signed **JWT** in an **httpOnly, SameSite=Lax** cookie, so JavaScript cannot read it.
  In production it is also `Secure` (HTTPS only).
- Every SQL query uses **parameters** (`$1, $2`), which prevents SQL injection.
- Every input is validated on the server (`utils/validate.ts`), with database CHECK constraints as a second layer.
- Every user query includes `user_id = <logged-in user>`, so users can never see or change each other's data.
- **Brute-force protection:** after 10 failed login/register attempts for the same IP + email in 15 minutes, further tries get HTTP 429.
- **XSS protection:** the frontend's `html` template tag escapes all data, and a Content-Security-Policy blocks inline scripts.
- Security headers: `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`.

---

## 7. Testing

With the server running (`npm run dev`), in a second terminal:

```powershell
cd backend
npm run test:smoke
```

This runs **47 end-to-end checks** through the real HTTP API: registration, validation, login/logout,
protection, brute-force lockout, exercise filters, plans (create/edit/delete/activate), logging workouts,
weight, stats, dashboard, profile, password change and account deletion. It cleans up after itself.

`npm run typecheck` type-checks the backend.

---

## 8. Production build

```powershell
cd backend
npm run build      # builds the Tailwind CSS and compiles TypeScript → dist/
$env:NODE_ENV="production"; npm start
```

Use a long random `JWT_SECRET` and serve over HTTPS in production.

### Putting it online (Render + Neon)

`render.yaml` describes the web service for [Render](https://render.com); the database runs on [Neon](https://neon.com).

1. Neon: create a project and copy its connection string.
2. Push this repository to GitHub.
3. Render: **New > Blueprint**, choose the repository, and paste the connection string as `DATABASE_URL`.

Each deploy builds the app and runs `db:init:prod`, which creates missing tables and keeps existing data.
`JWT_SECRET` is generated by Render. In production the demo account's profile is read-only.

---

## 9. Troubleshooting

| Problem | Fix |
|---|---|
| `password authentication failed` | Check `DB_PASSWORD` in `backend/.env` |
| `database "fitness" does not exist` | Run `CREATE DATABASE fitness;` in psql |
| `ECONNREFUSED 5432` | Start the PostgreSQL service |
| `EADDRINUSE :3000` | Another app is using port 3000; change `PORT` in `.env` |
| Fonts look plain | Google Fonts need internet access; system fonts are used offline |
| "Too many failed attempts" | Wait 15 minutes or restart the server (the counters are kept in memory) |
