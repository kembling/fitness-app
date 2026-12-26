/**
 * server.ts – the entry point. Creates the Express app, plugs in the
 * middleware and routes, serves the frontend, and starts listening.
 *
 * Request flow:
 *   browser ──► security headers ──► JSON/cookie parsing ──► route
 *            ──► (requireAuth on protected routes) ──► handler ──► JSON
 *   any error ──► errorHandler ──► { error: "..." }
 */
import express, { type Request, type Response, type NextFunction } from 'express';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { env } from './config/env.js';
import { pool } from './config/db.js';
import { readUserId } from './middleware/auth.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { authRouter } from './routes/auth.js';
import { usersRouter } from './routes/users.js';
import { exercisesRouter } from './routes/exercises.js';
import { workoutsRouter } from './routes/workouts.js';
import { progressRouter } from './routes/progress.js';
import { dashboardRouter } from './routes/dashboard.js';

// In ES modules __dirname does not exist, so rebuild it from the file URL.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Works from both src/ (dev) and dist/ (built): two levels up is the project root.
const FRONTEND_DIR = path.resolve(__dirname, '../../frontend');

const app = express();

app.disable('x-powered-by'); // don't advertise that we run Express
// Behind a hosting service every request comes through its proxy. Trust that one
// hop only, so visitors cannot fake their IP address to dodge the rate limiter.
if (env.isProduction) app.set('trust proxy', 1);

// ---- Security headers (a light-weight version of the "helmet" package) ----
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');      // no MIME sniffing
  res.setHeader('X-Frame-Options', 'DENY');                 // no click-jacking via iframes
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader(
    'Content-Security-Policy',
    // Only our own script FILES may run (no inline <script>, no eval) – the main XSS defence.
    // Inline style="" attributes are allowed (used for chart bar heights); Google Fonts for typography.
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
      "font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'",
  );
  next();
});

app.use(express.json({ limit: '100kb' })); // parse JSON bodies (with a size cap)
app.use(cookieParser());                     // fills req.cookies

// ------------------------------------------------------------- API
app.get('/api/health', async (_req, res) => {
  await pool.query('SELECT 1'); // proves the database is reachable
  res.json({ status: 'ok', time: new Date().toISOString() });
});

app.use('/api/auth', authRouter);
app.use('/api/users', usersRouter);
app.use('/api/exercises', exercisesRouter);
app.use('/api/workouts', workoutsRouter);
app.use('/api/progress', progressRouter);
app.use('/api/dashboard', dashboardRouter);
app.use('/api', notFound); // unknown /api/... → JSON 404

// ------------------------------------------------- page protection
// Server-side protected route: the app shell is only served to logged-in
// users; everyone else is redirected to the login page.
app.get(['/app', '/app.html'], (req, res) => {
  if (!readUserId(req)) return res.redirect('/login.html');
  res.sendFile(path.join(FRONTEND_DIR, 'app.html'));
});
// Already logged in? Skip the login / register pages.
app.get(['/login.html', '/register.html'], (req, res, next) => {
  if (readUserId(req)) return res.redirect('/app.html#/dashboard');
  next();
});

// ---------------------------------------------------- static files
app.use(express.static(FRONTEND_DIR, { extensions: ['html'], maxAge: env.isProduction ? '1h' : 0 }));

// Any other unknown page → the landing page's 404 fallback
app.use((_req, res) => res.status(404).sendFile(path.join(FRONTEND_DIR, '404.html')));

app.use(errorHandler); // must be registered last

// ----------------------------------------------------------- start
const server = app.listen(env.port, () => {
  console.log(`\n  Pulseform is running  ->  http://localhost:${env.port}\n`);
});

// Graceful shutdown: finish open requests and close DB connections on Ctrl+C.
const shutdown = () => {
  server.close(() => pool.end().then(() => process.exit(0)));
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
