/**
 * app.js – boots the logged-in application and runs the router.
 *
 * ROUTING: the part after "#" in the URL decides which screen is shown.
 *   #/dashboard            → views/dashboard.js
 *   #/exercises?category=  → views/exercises.js  (list)
 *   #/exercises/12         → views/exercises.js  (detail)
 *   #/workouts             → views/workouts.js   (list)
 *   #/workouts/3           → views/workouts.js   (detail)
 *   #/workouts/3/session   → views/session.js    (live workout)
 *   #/progress             → views/progress.js
 *   #/profile              → views/profile.js
 *
 * Changing the hash does NOT reload the page – we listen for the
 * "hashchange" event and render the matching view into <main id="view">.
 */
import { api } from './api.js';
import { store } from './store.js';
import { html, render, icon, initials, toast, confirmDialog, setTitle, $, $$ } from './ui.js';
import { openLogWorkoutModal } from './views/log-workout.js';
import * as dashboard from './views/dashboard.js';
import * as exercises from './views/exercises.js';
import * as workouts from './views/workouts.js';
import * as session from './views/session.js';
import * as progress from './views/progress.js';
import * as profile from './views/profile.js';

const view = $('#view');

/** Route table: regex → view function + titles. Captured groups become params. */
const routes = [
  { path: /^\/dashboard$/, nav: 'dashboard', title: 'Dashboard', run: dashboard.render },
  { path: /^\/exercises$/, nav: 'exercises', title: 'Exercise Library', run: exercises.renderList },
  { path: /^\/exercises\/(\d+)$/, nav: 'exercises', title: 'Exercise', crumb: 'Exercise Library', run: exercises.renderDetail },
  { path: /^\/workouts$/, nav: 'workouts', title: 'Workout Plans', run: workouts.renderList },
  { path: /^\/workouts\/(\d+)$/, nav: 'workouts', title: 'Workout Plan', crumb: 'Workout Plans', run: workouts.renderDetail },
  { path: /^\/workouts\/(\d+)\/session$/, nav: 'workouts', title: 'Live Session', crumb: 'Workout Plans', run: session.render },
  { path: /^\/progress$/, nav: 'progress', title: 'Progress', run: progress.render },
  { path: /^\/profile$/, nav: 'profile', title: 'Profile', run: profile.render },
];

let cleanup = null;      // function returned by the previous view (stops timers etc.)
let renderToken = 0;     // ignores slow responses from a view the user already left

/** Parse "#/exercises?category=legs" → { path: '/exercises', query: URLSearchParams } */
function parseHash() {
  const hash = location.hash.slice(1) || '/dashboard';
  const [path, queryString = ''] = hash.split('?');
  return { path, query: new URLSearchParams(queryString) };
}

async function router() {
  const { path, query } = parseHash();
  const route = routes.find((r) => r.path.test(path));
  if (!route) { location.hash = '#/dashboard'; return; }

  // Let the previous view clean up (e.g. the session timer).
  if (typeof cleanup === 'function') cleanup();
  cleanup = null;

  const token = ++renderToken;
  const params = path.match(route.path).slice(1);

  // Highlight the current menu item (sidebar + mobile bottom bar)
  $$('[data-route]').forEach((a) => a.classList.toggle('active', a.dataset.route === route.nav));
  setTitle(route.title, route.crumb);
  closeSidebar();

  // Loading skeleton while data is fetched
  render(view, html`<div class="view-loading">
    <div class="skeleton" style="height:160px"></div>
    <div class="grid-4">${[1, 2, 3, 4].map(() => html`<div class="skeleton" style="height:120px"></div>`)}</div>
    <div class="skeleton" style="height:280px"></div></div>`);
  view.classList.remove('view-enter');
  window.scrollTo({ top: 0 });

  try {
    const result = await route.run({ el: view, params, query, isCurrent: () => token === renderToken });
    if (token !== renderToken) return; // user navigated away while we were loading
    cleanup = result || null;
    // Re-trigger the page entrance animation
    void view.offsetWidth;
    view.classList.add('view-enter');
  } catch (err) {
    if (token !== renderToken) return;
    console.error(err);
    render(view, html`
      <div class="empty-state card">
        <div class="empty-icon">${icon('info', 28)}</div>
        <h2>${err.status === 404 ? 'Not found' : 'Something went wrong'}</h2>
        <p class="muted">${err.message || 'Please try again.'}</p>
        <div class="row" style="justify-content:center">
          <button class="btn btn-primary" id="retryBtn">Try again</button>
          <a class="btn btn-ghost" href="#/dashboard">Go to dashboard</a>
        </div>
      </div>`);
    $('#retryBtn')?.addEventListener('click', router);
  }
}

/* ---------------------------------------------------------------------
   Sidebar (off-canvas on mobile)
   --------------------------------------------------------------------- */
const sidebar = $('#sidebar');
const menuBtn = $('#menuBtn');
function openSidebar() { sidebar.classList.add('open'); document.body.classList.add('no-scroll'); menuBtn.setAttribute('aria-expanded', 'true'); }
function closeSidebar() { sidebar.classList.remove('open'); document.body.classList.remove('no-scroll'); menuBtn.setAttribute('aria-expanded', 'false'); }
menuBtn.addEventListener('click', openSidebar);
$('#sidebarClose').addEventListener('click', closeSidebar);
$('#sidebarOverlay').addEventListener('click', closeSidebar);

// Put an icon in front of each nav link (keeps app.html free of SVG clutter)
$$('[data-icon]').forEach((a) => a.insertAdjacentHTML('afterbegin', String(icon(a.dataset.icon, 20))));

/* ---------------------------------------------------------------------
   User display (sidebar + top bar) – re-renders when the profile changes
   --------------------------------------------------------------------- */
store.subscribe((user) => {
  if (!user) return;
  $('#sideName').textContent = user.name;
  $('#sideEmail').textContent = user.email;
  $('#sideAvatar').textContent = initials(user.name);
  $('#topAvatar').textContent = initials(user.name);
});

/* ---------------------------------------------------------------------
   Global actions
   --------------------------------------------------------------------- */
// Any element with data-action="log-workout" opens the quick-log dialog.
document.addEventListener('click', (e) => {
  const trigger = e.target.closest('[data-action="log-workout"]');
  if (!trigger) return;
  e.preventDefault();
  closeSidebar();
  openLogWorkoutModal({
    onSaved: () => {
      // refresh screens that show workout data
      if (/^\/(dashboard|progress)/.test(parseHash().path)) router();
    },
  });
});

$('#logoutBtn').addEventListener('click', async () => {
  const ok = await confirmDialog({ title: 'Log out?', message: 'You will need to sign in again to access your training data.', confirmText: 'Log out' });
  if (!ok) return;
  await api.auth.logout().catch(() => {});
  location.href = '/login.html';
});

/* ---------------------------------------------------------------------
   Boot: confirm the session, then start routing
   --------------------------------------------------------------------- */
async function boot() {
  try {
    const { user } = await api.auth.me();
    store.setUser(user);
  } catch {
    location.href = '/login.html?next=' + encodeURIComponent(parseHash().path);
    return;
  }
  window.addEventListener('hashchange', router);
  if (!location.hash) history.replaceState(null, '', '#/dashboard');
  await router();

  if (parseHash().query.get('welcome')) {
    toast(`Welcome to Pulseform, ${store.user.name.split(' ')[0]}!`, { message: 'Pick a plan below to get started.' });
    history.replaceState(null, '', '#/dashboard');
  }
}

boot();
