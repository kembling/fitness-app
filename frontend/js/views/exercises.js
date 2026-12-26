/**
 * views/exercises.js – the exercise library.
 *
 *  renderList   #/exercises?category=legs&difficulty=beginner&search=squat
 *               category chips + search + difficulty filter → card grid
 *  renderDetail #/exercises/:id
 *               image, instructions, tips, muscles, personal best, progress chart,
 *               plans that use it, "log this exercise", "add to my plan"
 *
 * Filters live in the URL, so the back button and shared links work.
 */
import { api } from '../api.js';
import { html, render as paint, icon, debounce, CATEGORY_META, formatNumber, formatDate, $, $$ } from '../ui.js';
import { lineChart } from '../charts.js';
import { barbell, platesText } from '../barbell.js';
import { difficultyBadge, categoryTag, emptyState } from './shared.js';
import { openLogWorkoutModal } from './log-workout.js';
import { openPlanBuilder } from './workouts.js';

/* =============================== LIST =============================== */
export async function renderList({ el, query, isCurrent }) {
  const filters = {
    category: query.get('category') || 'all',
    difficulty: query.get('difficulty') || 'all',
    search: query.get('search') || '',
  };

  const { categories } = await api.exercises.categories();
  if (!isCurrent()) return;
  const total = categories.reduce((s, c) => s + c.count, 0);

  paint(el, html`
    <div class="page-head">
      <p>${total} exercises with step-by-step instructions.</p>
    </div>

    <div class="stack gap-3.5">
      <div class="chips" role="tablist" aria-label="Category">
        <button class="chip" data-category="all" role="tab">All <span class="count">${total}</span></button>
        ${categories.map((c) => html`
          <button class="chip" data-category="${c.category}" data-cat="${c.category}" role="tab">
            <span class="cat-dot"></span>${CATEGORY_META[c.category].label} <span class="count">${c.count}</span>
          </button>`)}
      </div>
      <div class="toolbar">
        <label class="search">
          ${icon('search')}
          <span class="sr-only">Search exercises</span>
          <input class="input" type="search" id="exSearch" placeholder="Search by name, muscle or equipment…" value="${filters.search}" />
        </label>
        <select class="select" id="exDifficulty" aria-label="Difficulty">
          <option value="all">All levels</option>
          <option value="beginner">Beginner</option>
          <option value="intermediate">Intermediate</option>
          <option value="advanced">Advanced</option>
        </select>
        <span class="result-count" id="resultCount"></span>
      </div>
    </div>

    <div id="exResults"></div>`);

  const results = $('#exResults', el);
  $('#exDifficulty', el).value = filters.difficulty;

  /** Keep the URL in sync with the filters (without re-running the router). */
  const syncUrl = () => {
    const p = new URLSearchParams();
    if (filters.category !== 'all') p.set('category', filters.category);
    if (filters.difficulty !== 'all') p.set('difficulty', filters.difficulty);
    if (filters.search) p.set('search', filters.search);
    history.replaceState(null, '', `#/exercises${p.toString() ? '?' + p : ''}`);
  };

  let requestId = 0;
  const load = async () => {
    $$('.chip', el).forEach((c) => c.classList.toggle('active', c.dataset.category === filters.category));
    syncUrl();
    const id = ++requestId;
    results.innerHTML = '<div class="row justify-center p-10"><div class="spinner"></div></div>';
    const { exercises } = await api.exercises.list(filters);
    if (id !== requestId) return; // a newer search already started

    $('#resultCount', el).textContent = `${exercises.length} result${exercises.length === 1 ? '' : 's'}`;
    paint(results, exercises.length ? html`
      <div class="ex-grid">
        ${exercises.map((ex, i) => html`
          <a class="ex-card" href="#/exercises/${ex.id}" data-cat="${ex.category}" style="--i:${Math.min(i, 12)}">
            <div class="ex-media">
              <img src="${ex.image_url}" alt="${ex.name} illustration" loading="lazy" />
              <span class="badge"><span class="cat-dot"></span>${CATEGORY_META[ex.category].label}</span>
            </div>
            <div class="ex-body">
              <h3>${ex.name}</h3>
              <p class="ex-muscles">${ex.primary_muscles.join(', ')}</p>
              <div class="ex-foot">${difficultyBadge(ex.difficulty)}<span>${ex.equipment}</span></div>
            </div>
          </a>`)}
      </div>` : emptyState({
        iconHtml: icon('search', 26),
        title: 'No exercises found',
        text: 'Try a different search term or clear the filters.',
        action: html`<button class="btn btn-ghost" id="clearFilters">Clear filters</button>`,
      }));

    $('#clearFilters', results)?.addEventListener('click', () => {
      Object.assign(filters, { category: 'all', difficulty: 'all', search: '' });
      $('#exSearch', el).value = '';
      $('#exDifficulty', el).value = 'all';
      load();
    });
  };

  // Wire up the controls
  $$('.chip', el).forEach((chip) => chip.addEventListener('click', () => { filters.category = chip.dataset.category; load(); }));
  $('#exDifficulty', el).addEventListener('change', (e) => { filters.difficulty = e.target.value; load(); });
  $('#exSearch', el).addEventListener('input', debounce((e) => { filters.search = e.target.value.trim(); load(); }, 300));

  await load();
}

/* ============================== DETAIL ============================== */
/** Chart of the best weight per day, or the best reps for bodyweight exercises. */
function historyChart(history) {
  const weighted = history.some((h) => h.weight_kg > 0);
  const points = history
    .map((h) => ({ label: h.performed_on, value: weighted ? h.weight_kg : h.reps }))
    .filter((p) => p.value > 0);
  if (points.length < 2) {
    return html`<p class="muted">Log this exercise with a weight or reps on two different days to see your progress chart.</p>`;
  }
  return html`
    <small class="faint">${weighted ? 'Best weight (kg)' : 'Most reps in a set'} per training day</small>
    ${lineChart(points, {
      width: 380, height: 190, unit: weighted ? ' kg' : ' reps',
      formatLabel: (l) => formatDate(l, { day: 'numeric', month: 'short' }),
    })}`;
}

export async function renderDetail({ el, params, isCurrent }) {
  const { exercise: ex, plans, personal, history } = await api.exercises.get(params[0]);
  if (!isCurrent()) return;
  document.title = `${ex.name} | Pulseform`;

  paint(el, html`
    <a class="back-link" href="#/exercises?category=${ex.category}">${icon('arrowLeft', 16)} Back to ${CATEGORY_META[ex.category].label}</a>

    <section class="ex-hero">
      <div class="ex-hero-img"><img src="${ex.image_url}" alt="${ex.name} illustration" /></div>
      <div class="ex-info">
        <div class="row wrap">${categoryTag(ex.category)} ${difficultyBadge(ex.difficulty)}</div>
        <h2>${ex.name}</h2>
        <p class="muted text-[16px]">${ex.description}</p>
        <div class="meta-grid">
          <div class="meta"><small>Equipment</small><strong>${ex.equipment}</strong></div>
          <div class="meta"><small>Burn rate</small><strong>~${ex.calories_per_min} kcal/min</strong></div>
          <div class="meta"><small>Your best</small><strong>${personal.best_weight ? `${formatNumber(personal.best_weight, 1)} kg` : personal.times_logged ? `${personal.best_reps} reps` : '—'}</strong></div>
        </div>
        <div class="muscle-tags">${ex.primary_muscles.map((m) => html`<span class="badge">${m}</span>`)}</div>
        <div class="row wrap">
          <button class="btn btn-primary" id="logThis">${icon('plus', 16)} Log this exercise</button>
          <button class="btn btn-ghost" id="addToPlan">${icon('layers', 16)} Add to a new plan</button>
        </div>
      </div>
    </section>

    <section class="grid-main">
      <article class="card">
        <div class="card-head"><h2>How to do it</h2></div>
        <ol class="steps-list">${ex.instructions.map((step) => html`<li><p>${step}</p></li>`)}</ol>
        ${ex.tips ? html`<div class="tip mt-5.5">${icon('info', 18)}<div><strong>Tip</strong><br />${ex.tips}</div></div>` : ''}
      </article>
      <div class="stack gap-5">
        <article class="card">
          <div class="card-head"><h2>Featured in plans</h2></div>
          ${plans.length ? html`<div class="list">${plans.map((p) => html`
            <a class="list-row" href="#/workouts/${p.id}">
              <span class="list-icon">${icon('calendar', 18)}</span>
              <span class="list-main"><strong>${p.name}</strong></span>
              ${difficultyBadge(p.difficulty)}
            </a>`)}</div>` : html`<p class="muted">Not part of any plan yet — add it to your own.</p>`}
        </article>
        <article class="card">
          <div class="card-head"><h2>Your progress</h2></div>
          ${personal.times_logged ? historyChart(history) : ''}
          ${/^barbell/i.test(ex.equipment) && !/ or /.test(ex.equipment) && personal.best_weight >= 20 ? html`
            <div class="mt-5">${barbell(personal.best_weight)}</div>
            <p class="text-center">Your best, ${formatNumber(personal.best_weight, 2)} kg: ${platesText(personal.best_weight)}</p>` : ''}
          <p class="muted mt-3">${personal.times_logged
            ? `Logged ${personal.times_logged} time${personal.times_logged === 1 ? '' : 's'}. `
            : 'You have not logged this exercise yet.'}</p>
        </article>
      </div>
    </section>`);

  $('#logThis', el).addEventListener('click', () =>
    openLogWorkoutModal({ preset: { title: ex.name, exerciseId: ex.id }, onSaved: () => { if (isCurrent()) renderDetail({ el, params, isCurrent }); } }));
  $('#addToPlan', el).addEventListener('click', () =>
    openPlanBuilder({ preset: { exercises: [{ exercise_id: ex.id, sets: 3, reps: '10', rest_seconds: 60 }] } }));
}
