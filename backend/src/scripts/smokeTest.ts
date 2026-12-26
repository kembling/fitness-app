/**
 * smokeTest.ts – end-to-end test of the main user journeys against a
 * RUNNING server (start it first with `npm run dev`), then:
 *
 *   npm run test:smoke
 *
 * It registers a throw-away user, exercises every feature through the
 * real HTTP API (exactly like the browser does, cookie included), checks
 * the responses, and finally deletes the test account again.
 */
const BASE = process.env.BASE_URL ?? `http://localhost:${process.env.PORT ?? 3000}`;

let cookie = '';
let passed = 0;
let failed = 0;

type Json = Record<string, any>;

/** Call the API like a browser: JSON body + the session cookie. */
async function call(method: string, path: string, body?: unknown): Promise<{ status: number; data: Json; headers: Headers }> {
  const res = await fetch(BASE + path, {
    method,
    redirect: 'manual',
    headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';')[0]; // keep "token=…"
  let data: Json = {};
  try { data = await res.json(); } catch { /* not JSON */ }
  return { status: res.status, data, headers: res.headers };
}

function check(name: string, condition: unknown, info?: unknown) {
  if (condition) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}`, info !== undefined ? JSON.stringify(info).slice(0, 300) : ''); }
}

async function main() {
  console.log(`\nSmoke testing ${BASE}\n`);
  const email = `smoke_${Date.now()}@example.com`;
  const password = 'Test12345';

  console.log('Health & protection');
  check('health endpoint', (await call('GET', '/api/health')).status === 200);
  check('protected API without login → 401', (await call('GET', '/api/dashboard')).status === 401);
  const page = await fetch(BASE + '/app.html', { redirect: 'manual' });
  check('app page without login → redirect to login', page.status === 302 && page.headers.get('location') === '/login.html');

  console.log('\nRegistration & login');
  check('weak password rejected', (await call('POST', '/api/auth/register', { name: 'Smoke', email, password: 'short' })).status === 400);
  const reg = await call('POST', '/api/auth/register', { name: 'Smoke Tester', email, password, goal: 'build_muscle', fitness_level: 'intermediate' });
  check('register → 201 + user', reg.status === 201 && reg.data.user?.email === email, reg.data);
  check('password hash never returned', !('password_hash' in (reg.data.user ?? {})));
  check('duplicate email → 409', (await call('POST', '/api/auth/register', { name: 'X Y', email, password })).status === 409);
  check('me → current user', (await call('GET', '/api/auth/me')).data.user?.email === email);
  await call('POST', '/api/auth/logout');
  cookie = '';
  check('after logout → 401', (await call('GET', '/api/auth/me')).status === 401);
  check('wrong password → 401', (await call('POST', '/api/auth/login', { email, password: 'Wrong1234' })).status === 401);
  const login = await call('POST', '/api/auth/login', { email: email.toUpperCase(), password });
  check('login (email case-insensitive) → 200', login.status === 200 && !!cookie, login.data);

  // Brute-force protection: 10 wrong passwords for one account → the 11th try is blocked (429)
  const victim = `bruteforce_${Date.now()}@example.com`;
  const savedCookie = cookie;
  for (let i = 0; i < 10; i++) await call('POST', '/api/auth/login', { email: victim, password: `Guess${i}xyz` });
  check('brute-force lockout after 10 failures → 429', (await call('POST', '/api/auth/login', { email: victim, password: 'Guess99xyz' })).status === 429);
  cookie = savedCookie;

  console.log('\nExercise library');
  const cats = await call('GET', '/api/exercises/categories');
  check('7 categories', cats.data.categories?.length === 7, cats.data);
  const all = await call('GET', '/api/exercises');
  check('exercise list has 35 items', all.data.exercises?.length === 35, all.data.exercises?.length);
  const legs = await call('GET', '/api/exercises?category=legs');
  check('category filter works', legs.data.exercises.length > 0 && legs.data.exercises.every((e: Json) => e.category === 'legs'));
  const search = await call('GET', '/api/exercises?search=squat');
  check('search works', search.data.exercises.length >= 2 && search.data.exercises.every((e: Json) => /squat/i.test(e.name + e.equipment + e.primary_muscles)));
  const ex = await call('GET', `/api/exercises/${all.data.exercises[0].id}`);
  check('exercise detail with instructions', ex.data.exercise?.instructions?.length > 0, ex.data);
  check('unknown exercise → 404', (await call('GET', '/api/exercises/999999')).status === 404);

  console.log('\nWorkout plans');
  const plans = await call('GET', '/api/workouts/plans');
  check('7 built-in plans', plans.data.plans?.filter((p: Json) => !p.is_custom).length === 7);
  const planId = plans.data.plans[0].id;
  const plan = await call('GET', `/api/workouts/plans/${planId}`);
  check('plan detail has exercises with sets/reps', plan.data.plan?.exercises?.[0]?.sets > 0, plan.data);
  check('activate plan', (await call('POST', `/api/workouts/plans/${planId}/activate`)).data.active_plan_id === planId);
  const custom = await call('POST', '/api/workouts/plans', {
    name: 'Smoke Custom Plan', difficulty: 'beginner', focus: 'upper_body', days_per_week: 2,
    exercises: [{ exercise_id: all.data.exercises[0].id, sets: 3, reps: '12', rest_seconds: 60 },
                { exercise_id: all.data.exercises[1].id, sets: 2, reps: '30 sec', rest_seconds: 45 }],
  });
  check('create custom plan → 201', custom.status === 201 && custom.data.plan?.exercise_count === 2, custom.data);
  const customId = custom.data.plan?.id;
  const upd = await call('PUT', `/api/workouts/plans/${customId}`, {
    name: 'Smoke Custom Plan v2', difficulty: 'intermediate', exercises: [{ exercise_id: all.data.exercises[2].id, sets: 4, reps: '8' }],
  });
  check('update custom plan', upd.data.plan?.name === 'Smoke Custom Plan v2' && upd.data.plan?.exercise_count === 1, upd.data);
  check('cannot edit built-in plan → 403', (await call('DELETE', `/api/workouts/plans/${planId}`)).status === 403);
  check('plan with no exercises rejected', (await call('POST', '/api/workouts/plans', { name: 'Empty', difficulty: 'beginner', exercises: [] })).status === 400);

  console.log('\nProgress tracking');
  const log = await call('POST', '/api/progress/logs', {
    title: 'Smoke session', duration_minutes: 40, plan_id: planId,
    exercises: [{ exercise_id: all.data.exercises[0].id, sets: 3, reps: 10, weight_kg: 50 }],
  });
  check('log workout → 201 with estimated calories', log.status === 201 && log.data.calories > 0, log.data);
  const logs = await call('GET', '/api/progress/logs');
  check('history lists the workout', logs.data.total === 1 && logs.data.logs[0].volume_kg === 1500, logs.data);
  check('log detail', (await call('GET', `/api/progress/logs/${log.data.id}`)).data.log?.exercises?.length === 1);
  const exHistory = (await call('GET', `/api/exercises/${all.data.exercises[0].id}`)).data.history;
  check('exercise history has the logged weight', exHistory?.length === 1 && exHistory[0].weight_kg === 50, exHistory);
  check('future date rejected', (await call('POST', '/api/progress/logs', { title: 'Future', duration_minutes: 10, performed_on: '2999-01-01' })).status === 400);
  check('impossible date rejected', (await call('POST', '/api/progress/metrics', { weight_kg: 80, recorded_on: '2026-02-31' })).status === 400);
  const metric = await call('POST', '/api/progress/metrics', { weight_kg: 80.5 });
  check('add body weight', metric.status === 201 && metric.data.metric?.weight_kg === 80.5, metric.data);
  const stats = await call('GET', '/api/progress/stats');
  check('stats: totals, 8 weeks, records', stats.data.totals?.workouts === 1 && stats.data.weekly?.length === 8 && stats.data.records?.length === 1, stats.data);

  console.log('\nDashboard');
  const dash = await call('GET', '/api/dashboard');
  check('dashboard: week stats', dash.data.week?.workouts === 1 && dash.data.week?.minutes === 40, dash.data.week);
  check('dashboard: 7 days of activity', dash.data.last7?.length === 7);
  check('dashboard: streak = 1', dash.data.streak === 1, dash.data.streak);
  check('dashboard: active plan', dash.data.active_plan?.id === planId);

  console.log('\nProfile');
  const prof = await call('PUT', '/api/users/me', {
    name: 'Smoke Renamed', email, goal: 'lose_weight', fitness_level: 'advanced', height_cm: 180, weight_kg: 79, weekly_goal: 5, bio: 'hi',
  });
  check('update profile', prof.data.user?.name === 'Smoke Renamed' && prof.data.user?.weekly_goal === 5, prof.data);
  check('profile weight synced to weight history', (await call('GET', '/api/progress/metrics')).data.metrics?.[0]?.weight_kg === 79);
  check('wrong current password rejected', (await call('PUT', '/api/users/me/password', { currentPassword: 'nope', newPassword: 'NewPass123' })).status === 400);
  check('change password', (await call('PUT', '/api/users/me/password', { currentPassword: password, newPassword: 'NewPass123' })).status === 200);
  cookie = '';
  check('login with new password', (await call('POST', '/api/auth/login', { email, password: 'NewPass123' })).status === 200);

  console.log('\nCleanup');
  check('delete workout', (await call('DELETE', `/api/progress/logs/${log.data.id}`)).status === 200);
  check('delete custom plan', (await call('DELETE', `/api/workouts/plans/${customId}`)).status === 200);
  check('delete account needs password', (await call('DELETE', '/api/users/me', { password: 'wrong' })).status === 400);
  check('delete account', (await call('DELETE', '/api/users/me', { password: 'NewPass123' })).status === 200);
  check('deleted user cannot log in', (await call('POST', '/api/auth/login', { email, password: 'NewPass123' })).status === 401);

  console.log(`\n${passed} passed, ${failed} failed\n`);
  process.exitCode = failed ? 1 : 0;
}

main().catch((err) => {
  console.error('\nSmoke test crashed:', err.message, '\nIs the server running? Start it with `npm run dev`.\n');
  process.exitCode = 1;
});
