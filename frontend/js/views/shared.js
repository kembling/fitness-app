/**
 * views/shared.js – small building blocks reused by several screens.
 */
import { api } from '../api.js';
import { html, CATEGORY_META, titleCase } from '../ui.js';

/** Difficulty pill:  <span class="badge badge-beginner">beginner</span> */
export const difficultyBadge = (level) => html`<span class="badge badge-${level}">${titleCase(level)}</span>`;

/** Coloured category label with dot. */
export const categoryTag = (cat) =>
  html`<span class="cat-tag" data-cat="${cat}"><span class="cat-dot"></span>${CATEGORY_META[cat]?.label ?? titleCase(cat)}</span>`;

/* The full exercise list is needed by the plan builder and log dialog.
   It never changes while the app is open, so fetch it once and reuse it. */
let exerciseCache = null;
export async function allExercises() {
  if (!exerciseCache) exerciseCache = api.exercises.list().then((r) => r.exercises);
  try {
    return await exerciseCache;
  } catch (err) {
    exerciseCache = null; // allow a retry after a network error
    throw err;
  }
}

/** <select> of all exercises grouped by category (<optgroup>). */
export function exerciseSelect(exercises, { name = 'exercise_id', selected = '' } = {}) {
  const groups = Object.keys(CATEGORY_META).map((cat) => ({ cat, items: exercises.filter((e) => e.category === cat) }));
  return html`
    <select class="select" name="${name}" required>
      <option value="">Choose exercise…</option>
      ${groups.map((g) => html`
        <optgroup label="${CATEGORY_META[g.cat].label}">
          ${g.items.map((e) => html`<option value="${e.id}" ${String(e.id) === String(selected) ? 'selected' : ''}>${e.name}</option>`)}
        </optgroup>`)}
    </select>`;
}

/** Empty-state block used when a list has nothing to show. */
export const emptyState = ({ iconHtml, title, text, action = '' }) => html`
  <div class="empty-state card">
    <div class="empty-icon">${iconHtml}</div>
    <h3>${title}</h3>
    <p class="muted">${text}</p>
    ${action}
  </div>`;
