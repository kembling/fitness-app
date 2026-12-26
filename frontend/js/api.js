/**
 * api.js – the ONLY file that talks to the backend.
 *
 * Every screen calls functions like `api.exercises.list({ category: 'legs' })`
 * instead of writing fetch() by hand. Benefits:
 *   • one place that handles JSON, errors and "you are logged out" (401)
 *   • the browser automatically sends the httpOnly login cookie
 *     (same-origin request), so no token handling is needed in JS.
 */

/** Error thrown for any failed request. `details` holds per-field messages. */
export class ApiError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details || {};
  }
}

/** Core helper: send a request to /api/<path> and return the parsed JSON. */
async function request(method, path, body) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    // fetch only throws when the network is down / server is off
    throw new ApiError(0, 'Cannot reach the server. Check your connection and try again.');
  }

  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }

  if (!res.ok) {
    // Session expired while using the app → back to the login page.
    if (res.status === 401 && !path.startsWith('/auth/login') && !path.startsWith('/auth/register')
        && location.pathname.startsWith('/app')) {
      location.href = '/login.html?expired=1';
    }
    throw new ApiError(res.status, data?.error || `Request failed (${res.status})`, data?.details);
  }
  return data;
}

/** Turn { a: 1, b: '' } into "?a=1" (empty values are skipped). */
function qs(params = {}) {
  const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '');
  return entries.length ? '?' + new URLSearchParams(entries).toString() : '';
}

const get = (p) => request('GET', p);
const post = (p, b = {}) => request('POST', p, b);
const put = (p, b = {}) => request('PUT', p, b);
const del = (p, b) => request('DELETE', p, b);

/** Every backend endpoint, grouped by feature. */
export const api = {
  auth: {
    register: (data) => post('/auth/register', data),
    login: (data) => post('/auth/login', data),
    logout: () => post('/auth/logout'),
    me: () => get('/auth/me'),
  },
  users: {
    profile: () => get('/users/me'),
    update: (data) => put('/users/me', data),
    changePassword: (data) => put('/users/me/password', data),
    deleteAccount: (password) => del('/users/me', { password }),
  },
  exercises: {
    categories: () => get('/exercises/categories'),
    list: (filters) => get('/exercises' + qs(filters)),
    get: (id) => get(`/exercises/${id}`),
  },
  workouts: {
    plans: (filters) => get('/workouts/plans' + qs(filters)),
    plan: (id) => get(`/workouts/plans/${id}`),
    create: (data) => post('/workouts/plans', data),
    update: (id, data) => put(`/workouts/plans/${id}`, data),
    remove: (id) => del(`/workouts/plans/${id}`),
    activate: (id) => post(`/workouts/plans/${id}/activate`),
    deactivate: () => post('/workouts/plans/deactivate'),
  },
  progress: {
    logs: (params) => get('/progress/logs' + qs(params)),
    log: (id) => get(`/progress/logs/${id}`),
    createLog: (data) => post('/progress/logs', data),
    deleteLog: (id) => del(`/progress/logs/${id}`),
    metrics: () => get('/progress/metrics'),
    addMetric: (data) => post('/progress/metrics', data),
    deleteMetric: (id) => del(`/progress/metrics/${id}`),
    stats: () => get('/progress/stats'),
  },
  dashboard: () => get('/dashboard'),
};
