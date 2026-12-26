# Pulseform: code walkthrough

This guide explains how the code fits together and what each file does. For setup, the feature list
and the API table, see the [README](../README.md).

**Suggested reading order:** follow one request end to end (section 1), then read the backend
(section 2), then the frontend (section 3). Section 4 lists which files to touch for common changes.

---

## 1. The big picture

One Express server does two jobs: it answers `/api/...` requests with JSON, and it serves the
`frontend/` folder as static files. Both share one address, so the browser sends the login cookie
automatically.

```
browser                         Express (server.ts)                    PostgreSQL
views/*.js -> api.js -> fetch -> security headers -> JSON + cookies
                                 -> requireAuth -> route handler ----> query($1, $2)
           <- JSON ------------- <- res.json(...)  <------------------ rows
                                 <- errorHandler (if anything throws)
```

### Example: saving a workout

1. The user presses **Save workout** in the dialog built by `views/log-workout.js`.
2. The dialog checks the title and duration, then calls `api.progress.createLog(data)`.
3. `api.js` sends `POST /api/progress/logs` with a JSON body.
4. In `routes/progress.ts`, `requireAuth` reads the cookie and sets `req.userId`.
5. The handler validates every field, checks that the user can see the plan, and estimates the
   calories if none were given.
6. `withTransaction` inserts the workout and its exercises. If one insert fails, none are kept.
7. The server answers `201 { id, calories }`. The dialog closes, a toast appears, and `app.js`
   redraws the dashboard or progress screen if one is open.

If validation fails at step 5, the server answers `400 { error, details }`, and
`showFieldErrors()` puts each message under its input.

---

## 2. Backend (`backend/`)

### Start-up and configuration

| File | What it does |
|---|---|
| `src/server.ts` | Creates the app. **Order matters:** headers, body parsing, API routes, page protection, static files, 404 page, error handler last. |
| `src/config/env.ts` | Reads `.env` once and exports a typed `env` object. A missing required setting stops the server with a clear message. `DATABASE_URL`, if set, replaces the `DB_*` settings. |
| `src/config/db.ts` | The connection pool, `query()` and `withTransaction()`. It also makes `NUMERIC` and `BIGINT` arrive as numbers and `DATE` as a `'YYYY-MM-DD'` string, so time zones cannot shift a day. |

### Middleware (`src/middleware/`)

| File | What it does |
|---|---|
| `auth.ts` | `startSession` signs a 7-day JWT and stores it in an httpOnly cookie. `endSession` clears it. `requireAuth` answers 401 when there is no valid token. |
| `rateLimit.ts` | Counts **failed** login and register attempts per IP + email. After 10 failures in 15 minutes it answers 429. The counters are in memory, so a restart clears them. |
| `errorHandler.ts` | Turns any thrown error into `{ error, details }`. Known PostgreSQL constraint errors become 400 or 409. Anything unexpected is logged and becomes a generic 500. |

Express 5 forwards errors from `async` handlers by itself, so the routes need no `try/catch` around
everything. They simply `throw new HttpError(404, '...')`.

### Utilities and types

| File | What it does |
|---|---|
| `src/utils/httpError.ts` | An `Error` with an HTTP status and optional per-field messages. |
| `src/utils/validate.ts` | `str`, `num`, `int`, `oneOf`, `email`, `password`, `date`, `idParam`. Each returns a clean value or throws. Also holds the allowed levels, categories and goals. |
| `src/types/express.d.ts` | Tells TypeScript that `req.userId` exists. |

### Routes (`src/routes/`)

| File | Worth knowing |
|---|---|
| `auth.ts` | Login gives the same message for a wrong email and a wrong password, so it does not reveal which emails exist. |
| `users.ts` | `USER_COLUMNS` lists the columns that are safe to send, never `password_hash`. Saving a profile that has a weight also writes today's `body_metrics` entry. |
| `exercises.ts` | Read-only. The detail response includes the user's last 30 training days for the chart. The `WHERE` clause is built from the filters, but the values are always passed as parameters. |
| `workouts.ts` | `PLAN_SUMMARY_SQL` is shared by the list and detail queries. Updating a plan deletes its exercise rows and inserts them again, so **those rows get new ids**. |
| `progress.ts` | Workout logs, body weight and statistics. `generate_series` fills weeks without workouts with 0. Adding a weight updates the profile's current weight. |
| `dashboard.ts` | Returns the whole home screen in one response. `computeStreak` counts consecutive days ending today or yesterday. |

Two patterns protect user data. Queries on personal data filter by the logged-in user's id. A
resource that belongs to someone else gives **404**, not 403, so its existence is not revealed.

### Database (`db/`)

| File | What it does |
|---|---|
| `schema.sql` | The 7 tables, with `CHECK` constraints as a second line of validation. |
| `seed.sql` | 35 exercises and 7 built-in plans. |

What happens on delete:

- **A user:** their plans, logs and measurements are deleted too (`CASCADE`).
- **A plan:** logged workouts stay, with `plan_id` set to `NULL`. It is also cleared as anyone's current plan.

### Scripts (`src/scripts/`)

| File | What it does |
|---|---|
| `initDb.ts` | Runs both SQL files and creates the demo account. **`--reset` drops all app tables first, including real accounts.** |
| `smokeTest.ts` | Tests a running server through HTTP with a temporary account, which it deletes at the end. |

---

## 3. Frontend (`frontend/`)

There is no framework: the browser loads the ES modules directly. Only the Tailwind CSS is built.

### Pages

| File | What it does |
|---|---|
| `index.html` + `js/landing.js` | Public home page: the example workout that loads the bar, and a shortcut for logged-in visitors. |
| `login.html`, `register.html` + `js/auth-page.js` | One script serves both forms. It detects which form is on the page. |
| `app.html` + `js/app.js` | The logged-in app: a fixed sidebar and top bar around `<main id="view">`. |
| `404.html` | Shown for unknown URLs. |

### Core modules (`js/`)

| File | What it does |
|---|---|
| `api.js` | The only file that calls the backend. A 401 inside the app redirects to the login page. |
| `ui.js` | Safe templates, icons, toasts, modals, form helpers and formatters. |
| `charts.js` | Bar, line and donut charts without a library. |
| `barbell.js` | Works out the plates for a weight on a 20 kg bar and draws it. Used on the home, login and exercise pages. |
| `store.js` | Holds the logged-in user and notifies subscribers, so the sidebar updates after a profile change. |
| `app.js` | The router, the sidebar and the global "Log workout" button. |

#### Safe templates

The `html` tag escapes every value placed in a template, so a user named `<img onerror=...>` is
shown as text and never runs:

```js
render(el, html`<h2>${user.name}</h2>`);
```

Only nested `html` results and `raw()` skip escaping. **Never pass user input to `raw()`.**

#### The router

`app.js` matches the part of the URL after `#` against a route table and calls that view:

```js
run({ el, params, query, isCurrent })
```

- `el` is the `<main>` element to draw into.
- `params` holds the URL parts, such as the plan id.
- `query` holds the filters after `?`.
- `isCurrent()` becomes `false` once the user has moved on. Views check it after each load so that a
  slow response cannot overwrite a newer screen.

A view may return a **cleanup function**. The router calls it before drawing the next screen.

### Views (`js/views/`)

| File | What it does |
|---|---|
| `dashboard.js` | Draws the single `/api/dashboard` response. |
| `exercises.js` | Library and detail page, with a chart of best weight (or reps) per day. The filters are kept in the URL, and typing is debounced by 300 ms. |
| `workouts.js` | Plan list, plan detail, and `openPlanBuilder` for creating and editing plans. |
| `session.js` | The live workout (see below). |
| `progress.js` | Charts, weight entries, records and history. Exports `openLogDetail`, which the dashboard also uses. |
| `profile.js` | Details, BMI, password, logout and account deletion. |
| `log-workout.js` | The "Log workout" dialog, opened from several screens. |
| `shared.js` | Badges, empty states and the exercise dropdown. The exercise list is loaded once and reused. |

#### How the live session works

- **State** is one object: start time, pause times, and for each exercise the completed sets, reps
  and weight. It is written to `sessionStorage` on every change, so a refresh loses nothing.
- **The clock** is calculated from timestamps instead of counting ticks, so it stays correct when the
  browser slows down a background tab.
- **Edited plans:** the state is keyed by plan-exercise row id, and editing a plan changes those ids.
  Entries that no longer match start fresh, while the elapsed time is kept.
- **Cleanup** stops the timers and removes the listeners when the user leaves the screen.

### Styles (`css/`)

| File | What it covers |
|---|---|
| `base.css` | Design tokens (colours, spacing), buttons, forms, badges, toasts, modals. Loaded by every page. |
| `landing.css` | The home page. |
| `auth.css` | Login and register. |
| `app.css` | Everything inside the app, in numbered sections. |

| `tailwind.css` | **Generated, not in git.** Only the Tailwind classes the frontend uses. |

#### Tailwind

Write Tailwind classes directly in the HTML or in the `html` templates, next to the existing ones:

```html
<div class="card mt-4 bg-surface-2 text-muted md:p-8">
```

- The setup is in `backend/styles/tailwind.css`. It gives our colours and fonts Tailwind names, such as
  `bg-surface`, `text-accent`, `border-line` and `font-display`.
- `npm run dev` rebuilds the file on every save, and `npm run build` builds it for production.
- Our own stylesheets are in the `components` layer and Tailwind is in `utilities`, so a Tailwind class
  always wins. New CSS files need the same `@layer components { }` wrapper.
- Tailwind finds classes by scanning the source text, so write full names. ``mt-${n}`` does not work.
- Tailwind's reset is off because `base.css` has its own. `container`, `ring`, `visible` and `sr-only` are also
  excluded, because our CSS or templates already use those names.

Colours are CSS variables at the top of `base.css`. The category colours are also in
`CATEGORY_META` in `ui.js`, because the charts need them in JavaScript. Change both together.

---

## 4. Common changes

| I want to... | Files to change |
|---|---|
| Add an exercise | `db/seed.sql`, then `npm run db:init`. Update the count of 35 in `smokeTest.ts`. |
| Add a category | The `CHECK` in `schema.sql` (an existing database also needs an `ALTER TABLE`), `CATEGORIES` in `validate.ts`, the `ORDER BY` in `routes/exercises.ts`, `CATEGORY_META` in `ui.js`, the dot colours in `base.css`, and a new SVG |
| Add a profile field | `schema.sql` (plus an `ALTER TABLE`), `USER_COLUMNS` and the update query in `routes/users.ts`, `views/profile.js` |
| Add an API endpoint | A file in `routes/`, then a matching function in `js/api.js` |
| Add a screen | A new file in `js/views/`, a route in `app.js`, a link in `app.html` |

`schema.sql` uses `CREATE TABLE IF NOT EXISTS`, so running `db:init` again **does not** change tables
that already exist. Use `ALTER TABLE` to keep your data; `db:reset` erases it.

After a change, run `npm run typecheck`, then `npm run test:smoke` with the server running.
