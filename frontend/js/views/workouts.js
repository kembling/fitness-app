/**
 * views/workouts.js – workout plans.
 *
 *  renderList       #/workouts           filter tabs + plan cards + "Create plan"
 *  renderDetail     #/workouts/:id       plan info, exercise list, start / set current / edit / delete
 *  openPlanBuilder  dialog to create or edit a custom plan (also used from an exercise page)
 */
import { api } from '../api.js';
import {
  html, render as paint, icon, openModal, confirmDialog, toast, showFieldErrors, withLoading,
  setTitle, titleCase, formatDate, $, $$,
} from '../ui.js';
import { difficultyBadge, emptyState, allExercises, exerciseSelect } from './shared.js';

const FOCUS_LABELS = {
  full_body: 'Full body', upper_body: 'Upper body', legs: 'Legs', abs: 'Core', cardio: 'Cardio', strength: 'Strength',
};

/* =============================== LIST =============================== */
export async function renderList({ el, query, isCurrent }) {
  const state = { owner: query.get('owner') || 'all', difficulty: query.get('difficulty') || 'all' };

  paint(el, html`
    <div class="page-head">
      <div>
        <span class="eyebrow">Programmes</span>
        <h2>Workout plans</h2>
        <p>Expert-built programmes for every level — or design your own with the plan builder.</p>
      </div>
      <button class="btn btn-primary" id="newPlan">${icon('plus', 16)} Create plan</button>
    </div>

    <div class="toolbar">
      <div class="segmented" role="tablist" aria-label="Plan type">
        <button data-owner="all" role="tab">All plans</button>
        <button data-owner="builtin" role="tab">Built-in</button>
        <button data-owner="mine" role="tab">My plans</button>
      </div>
      <select class="select" id="planDifficulty" aria-label="Difficulty">
        <option value="all">All levels</option>
        <option value="beginner">Beginner</option>
        <option value="intermediate">Intermediate</option>
        <option value="advanced">Advanced</option>
      </select>
    </div>
    <div id="planResults"></div>`);

  const results = $('#planResults', el);
  $('#planDifficulty', el).value = state.difficulty;

  const load = async () => {
    $$('[data-owner]', el).forEach((b) => b.classList.toggle('active', b.dataset.owner === state.owner));
    const p = new URLSearchParams();
    if (state.owner !== 'all') p.set('owner', state.owner);
    if (state.difficulty !== 'all') p.set('difficulty', state.difficulty);
    history.replaceState(null, '', `#/workouts${p.toString() ? '?' + p : ''}`);

    const { plans, active_plan_id } = await api.workouts.plans({
      owner: state.owner === 'all' ? '' : state.owner,
      difficulty: state.difficulty,
    });
    if (!isCurrent()) return;

    paint(results, plans.length ? html`
      <div class="plan-grid">
        ${plans.map((p, i) => html`
          <article class="card card-hover plan-card ${p.id === active_plan_id ? 'is-active' : ''}" style="--i:${i}" data-href="#/workouts/${p.id}" tabindex="0" role="link" aria-label="${p.name}">
            <div class="row-between">
              <div class="row">${difficultyBadge(p.difficulty)} ${p.is_custom ? html`<span class="badge">Custom</span>` : ''}</div>
              ${p.id === active_plan_id ? html`<span class="badge badge-accent">${icon('check', 12)} Current</span>` : ''}
            </div>
            <h3>${p.name}</h3>
            <p>${p.description || 'Your custom training plan.'}</p>
            <div class="plan-cats">${p.categories.map((c) => html`<span class="cat-dot" data-cat="${c}" title="${titleCase(c)}"></span>`)}</div>
            <div class="plan-stats">
              <span>${icon('dumbbell', 15)} ${p.exercise_count} exercises</span>
              <span>${icon('clock', 15)} ~${p.est_minutes} min</span>
              <span>${icon('repeat', 15)} ${p.days_per_week}×/week</span>
            </div>
          </article>`)}
      </div>` : emptyState({
        iconHtml: icon('calendar', 26),
        title: state.owner === 'mine' ? 'You have no custom plans yet' : 'No plans match these filters',
        text: state.owner === 'mine' ? 'Build a plan from any exercises in the library.' : 'Try another difficulty level.',
        action: html`<button class="btn btn-primary" data-new-plan>${icon('plus', 16)} Create a plan</button>`,
      }));
  };

  // Whole card is clickable (and keyboard accessible with Enter)
  results.addEventListener('click', (e) => {
    if (e.target.closest('[data-new-plan]')) return openPlanBuilder({ onSaved: (p) => (location.hash = `#/workouts/${p.id}`) });
    const card = e.target.closest('[data-href]');
    if (card) location.hash = card.dataset.href;
  });
  results.addEventListener('keydown', (e) => {
    const card = e.target.closest('[data-href]');
    if (card && e.key === 'Enter') location.hash = card.dataset.href;
  });
  $$('[data-owner]', el).forEach((b) => b.addEventListener('click', () => { state.owner = b.dataset.owner; load(); }));
  $('#planDifficulty', el).addEventListener('change', (e) => { state.difficulty = e.target.value; load(); });
  $('#newPlan', el).addEventListener('click', () => openPlanBuilder({ onSaved: (p) => (location.hash = `#/workouts/${p.id}`) }));

  await load();
}

/* ============================== DETAIL ============================== */
export async function renderDetail({ el, params, isCurrent }) {
  const { plan, is_active, history } = await api.workouts.plan(params[0]);
  if (!isCurrent()) return;
  setTitle(plan.name, 'Workout Plans');

  const totalSets = plan.exercises.reduce((s, e) => s + e.sets, 0);

  paint(el, html`
    <a class="back-link" href="#/workouts">${icon('arrowLeft', 16)} All plans</a>

    <section class="plan-hero">
      <div class="row wrap">
        ${difficultyBadge(plan.difficulty)}
        <span class="badge">${FOCUS_LABELS[plan.focus] || titleCase(plan.focus)}</span>
        ${plan.is_custom ? html`<span class="badge">Custom plan</span>` : ''}
        ${is_active ? html`<span class="badge badge-accent">${icon('check', 12)} Your current plan</span>` : ''}
      </div>
      <h2>${plan.name}</h2>
      ${plan.description ? html`<p class="muted" style="max-width:640px;font-size:16px">${plan.description}</p>` : ''}
      <div class="plan-hero-stats">
        <div class="meta"><small>Exercises</small><strong>${plan.exercise_count}</strong></div>
        <div class="meta"><small>Total sets</small><strong>${totalSets}</strong></div>
        <div class="meta"><small>Session length</small><strong>~${plan.est_minutes} min</strong></div>
        <div class="meta"><small>Completed</small><strong>${history.times_completed}×${history.last_completed ? html` <span class="faint" style="font-weight:400;font-size:12px">· last ${formatDate(history.last_completed, { day: 'numeric', month: 'short' })}</span>` : ''}</strong></div>
      </div>
      <div class="row wrap">
        <a class="btn btn-primary btn-lg" href="#/workouts/${plan.id}/session">${icon('play', 16)} Start workout</a>
        ${is_active
          ? html`<button class="btn btn-ghost btn-lg" id="deactivate">Remove as current plan</button>`
          : html`<button class="btn btn-ghost btn-lg" id="activate">${icon('star', 16)} Set as current plan</button>`}
        ${plan.is_custom ? html`
          <button class="btn btn-soft btn-lg" id="editPlan">${icon('edit', 16)} Edit</button>
          <button class="btn btn-danger btn-lg" id="deletePlan">${icon('trash', 16)} Delete</button>` : ''}
      </div>
    </section>

    <article class="card">
      <div class="card-head"><h2>Exercises</h2><small class="faint">${plan.days_per_week} sessions per week recommended</small></div>
      <div class="list">
        ${plan.exercises.map((ex, i) => html`
          <a class="plan-ex-row" href="#/exercises/${ex.exercise_id}">
            <span class="num">${String(i + 1).padStart(2, '0')}</span>
            <img src="${ex.image_url}" alt="" loading="lazy" />
            <span class="list-main"><strong>${ex.name}</strong>
              <small><span class="cat-tag" data-cat="${ex.category}"><span class="cat-dot"></span>${titleCase(ex.category)}</span> · ${ex.equipment}</small></span>
            <span class="sets"><strong>${ex.sets} × ${ex.reps}</strong><small>${ex.rest_seconds}s rest</small></span>
          </a>`)}
      </div>
    </article>`);

  $('#activate', el)?.addEventListener('click', async (e) => {
    await withLoading(e.currentTarget, () => api.workouts.activate(plan.id));
    toast('Current plan updated', { message: `${plan.name} now appears on your dashboard.` });
    renderDetail({ el, params, isCurrent });
  });
  $('#deactivate', el)?.addEventListener('click', async (e) => {
    await withLoading(e.currentTarget, () => api.workouts.deactivate());
    toast('Current plan removed', { type: 'info' });
    renderDetail({ el, params, isCurrent });
  });
  $('#editPlan', el)?.addEventListener('click', () =>
    openPlanBuilder({ plan, onSaved: () => renderDetail({ el, params, isCurrent }) }));
  $('#deletePlan', el)?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Delete this plan?',
      message: `"${plan.name}" will be removed permanently. Your logged workouts are kept.`,
      confirmText: 'Delete plan', danger: true,
    });
    if (!ok) return;
    try {
      await api.workouts.remove(plan.id);
      toast('Plan deleted');
      location.hash = '#/workouts?owner=mine';
    } catch (err) { toast('Could not delete plan', { type: 'error', message: err.message }); }
  });
}

/* =========================== PLAN BUILDER =========================== */
/**
 * openPlanBuilder({ plan })      → edit an existing custom plan
 * openPlanBuilder({ preset })    → new plan, pre-filled (e.g. from an exercise page)
 * onSaved(plan) is called with the saved plan.
 */
export async function openPlanBuilder({ plan = null, preset = {}, onSaved } = {}) {
  let exercises;
  try { exercises = await allExercises(); } catch (err) { toast('Could not load exercises', { type: 'error', message: err.message }); return; }

  const src = plan || preset;
  const m = openModal({
    title: plan ? 'Edit plan' : 'Create a workout plan',
    wide: true,
    body: html`
      <form id="planForm" class="stack" novalidate>
        <div class="form-alert" hidden></div>
        <div class="form-grid">
          <div class="field span-2">
            <label for="pb-name">Plan name</label>
            <input class="input" id="pb-name" name="name" maxlength="100" placeholder="e.g. My Push Day" value="${src.name || ''}" />
          </div>
          <div class="field span-2">
            <label for="pb-desc">Description (optional)</label>
            <input class="input" id="pb-desc" name="description" maxlength="500" placeholder="What is this plan for?" value="${src.description || ''}" />
          </div>
          <div class="field">
            <label for="pb-diff">Difficulty</label>
            <select class="select" id="pb-diff" name="difficulty">
              ${['beginner', 'intermediate', 'advanced'].map((l) => html`<option value="${l}" ${src.difficulty === l ? 'selected' : ''}>${titleCase(l)}</option>`)}
            </select>
          </div>
          <div class="field">
            <label for="pb-focus">Focus</label>
            <select class="select" id="pb-focus" name="focus">
              ${Object.entries(FOCUS_LABELS).map(([v, l]) => html`<option value="${v}" ${src.focus === v ? 'selected' : ''}>${l}</option>`)}
            </select>
          </div>
          <div class="field">
            <label for="pb-days">Sessions per week</label>
            <input class="input" id="pb-days" type="number" name="days_per_week" min="1" max="7" value="${src.days_per_week || 3}" />
          </div>
        </div>
        <div class="builder-head">
          <strong>Exercises</strong>
          <button type="button" class="btn btn-soft btn-sm" id="pbAdd">${icon('plus', 16)} Add exercise</button>
        </div>
        <div class="builder-rows" id="pbRows"></div>
      </form>`,
    footer: html`<button class="btn btn-ghost" data-close>Cancel</button>
                 <button class="btn btn-primary" id="pbSave">${plan ? 'Save changes' : 'Create plan'}</button>`,
  });

  const form = $('#planForm', m.el);
  const rows = $('#pbRows', m.el);

  const addRow = (item = {}) => {
    const row = document.createElement('div');
    row.className = 'builder-row';
    paint(row, html`
      <div class="field"><label>Exercise</label>${exerciseSelect(exercises, { selected: item.exercise_id || '' })}</div>
      <div class="field"><label>Sets</label><input class="input" type="number" name="sets" min="1" max="20" value="${item.sets || 3}" /></div>
      <div class="field"><label>Reps</label><input class="input" name="reps" maxlength="20" value="${item.reps || '10'}" placeholder="10 or 30 sec" /></div>
      <div class="field"><label>Rest (s)</label><input class="input" type="number" name="rest_seconds" min="0" max="600" step="15" value="${item.rest_seconds ?? 60}" /></div>
      <button type="button" class="icon-btn" aria-label="Remove exercise" data-remove>${icon('trash', 16)}</button>`);
    rows.append(row);
  };
  rows.addEventListener('click', (e) => { if (e.target.closest('[data-remove]')) e.target.closest('.builder-row').remove(); });
  $('#pbAdd', m.el).addEventListener('click', () => addRow());
  (src.exercises?.length ? src.exercises : [{}]).forEach(addRow);

  $('#pbSave', m.el).addEventListener('click', async (e) => {
    const alert = $('.form-alert', form);
    alert.hidden = true;
    const f = form.elements;
    const data = {
      name: f['name'].value,
      description: f['description'].value,
      difficulty: f['difficulty'].value,
      focus: f['focus'].value,
      days_per_week: f['days_per_week'].value,
      exercises: $$('.builder-row', rows)
        .map((r) => ({
          exercise_id: $('[name="exercise_id"]', r).value,
          sets: $('[name="sets"]', r).value,
          reps: $('[name="reps"]', r).value,
          rest_seconds: $('[name="rest_seconds"]', r).value,
        }))
        .filter((x) => x.exercise_id),
    };

    const errors = {};
    if (data.name.trim().length < 3) errors.name = 'Name must be at least 3 characters';
    showFieldErrors(form, errors);
    if (Object.keys(errors).length) return;
    if (!data.exercises.length) { alert.textContent = 'Add at least one exercise to your plan.'; alert.hidden = false; return; }

    try {
      const res = await withLoading(e.currentTarget, () => (plan ? api.workouts.update(plan.id, data) : api.workouts.create(data)));
      m.close();
      toast(plan ? 'Plan updated' : 'Plan created', { message: res.plan.name });
      if (onSaved) onSaved(res.plan);
      else location.hash = `#/workouts/${res.plan.id}`;
    } catch (err) {
      alert.textContent = err.message;
      alert.hidden = false;
      showFieldErrors(form, err.details);
    }
  });
}
