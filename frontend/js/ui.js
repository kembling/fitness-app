/**
 * ui.js – reusable interface helpers used by every screen.
 *
 *  html`...`        safe HTML templates (auto-escapes user data → no XSS)
 *  toast()          small notification in the corner
 *  openModal()      dialog window;  confirmDialog() yes/no question
 *  icon()           inline SVG icons
 *  formatters       dates, numbers, labels
 *  form helpers     read a form, show field errors, loading buttons
 */

/* ===================================================================
   1. SAFE HTML TEMPLATES
   -------------------------------------------------------------------
   Inserting user text with innerHTML is dangerous: a name like
   <img src=x onerror=alert(1)> would run code. The `html` tag escapes
   every ${value} automatically, unless it is already trusted HTML
   (another html`` result, or raw()).

     html`<h1>${user.name}</h1>`   →  name is escaped
     html`<ul>${items.map(i => html`<li>${i}</li>`)}</ul>`  → arrays joined
   =================================================================== */
class SafeHtml {
  constructor(value) { this.value = value; }
  toString() { return this.value; }
}

export const raw = (value) => new SafeHtml(String(value));

export function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function toHtml(value) {
  if (value instanceof SafeHtml) return value.value;
  if (Array.isArray(value)) return value.map(toHtml).join('');
  if (value === null || value === undefined || value === false) return '';
  return escapeHtml(value);
}

export function html(strings, ...values) {
  let out = '';
  strings.forEach((s, i) => { out += s + (i < values.length ? toHtml(values[i]) : ''); });
  return new SafeHtml(out);
}

/** Put an html`` result into an element. */
export function render(el, template) {
  el.innerHTML = toHtml(template);
}

/** Shortcuts for querySelector / querySelectorAll */
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** Change the page title in the app's top bar (views call this for dynamic names). */
export function setTitle(title, crumb) {
  const t = $('#pageTitle');
  if (t) t.textContent = title;
  const c = $('#pageCrumb');
  if (c) c.textContent = crumb || 'Pulseform';
  document.title = `${title} — Pulseform`;
}

/* ===================================================================
   2. ICONS – small inline SVG set (stroke icons, 24×24 grid)
   =================================================================== */
const ICONS = {
  dashboard: '<rect x="3" y="3" width="7" height="9" rx="2"/><rect x="14" y="3" width="7" height="5" rx="2"/><rect x="14" y="12" width="7" height="9" rx="2"/><rect x="3" y="16" width="7" height="5" rx="2"/>',
  dumbbell: '<path d="M6.5 6.5v11M17.5 6.5v11M3 9.5v5M21 9.5v5M6.5 12h11"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="3"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  chart: '<path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 5-6"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  flame: '<path d="M12 22c4 0 7-3 7-7 0-4-3-6-4-9-1 2-2 3-4 3 0-3-1-5-3-7-1 4-4 6-4 11 0 5 3 9 8 9z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z"/>',
  trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4zM17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  scale: '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M8 9a5 5 0 0 1 8 0l-3 3"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
  edit: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  play: '<path d="M6 4v16l14-8z"/>',
  arrowLeft: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
  arrowRight: '<path d="M5 12h14M12 5l7 7-7 7"/>',
  arrowUp: '<path d="m18 15-6-6-6 6"/>',
  arrowDown: '<path d="m6 9 6 6 6-6"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3.2 3.9M6.6 6.6A17 17 0 0 0 2 12s4 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>',
  layers: '<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 17 10 5 10-5M2 12l10 5 10-5"/>',
  repeat: '<path d="m17 1 4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14M7 23l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>',
  pause: '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>',
};

export function icon(name, size = 18) {
  return raw(`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`);
}

/* ===================================================================
   3. TOASTS
   toast('Workout saved', { type: 'success', message: '45 min · 320 kcal' })
   =================================================================== */
export function toast(title, { type = 'success', message = '', duration = 3500 } = {}) {
  let host = $('.toast-host');
  if (!host) {
    host = document.createElement('div');
    host.className = 'toast-host';
    host.setAttribute('role', 'status');
    host.setAttribute('aria-live', 'polite'); // announced by screen readers
    document.body.append(host);
  }
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  render(el, html`
    <span class="toast-icon">${type === 'error' ? '!' : type === 'info' ? 'i' : '✓'}</span>
    <div><div class="toast-title">${title}</div>${message ? html`<div class="toast-msg">${message}</div>` : ''}</div>`);
  host.append(el);
  setTimeout(() => {
    el.classList.add('leaving');
    el.addEventListener('animationend', () => el.remove(), { once: true });
  }, duration);
}

/* ===================================================================
   4. MODALS
   const m = openModal({ title: 'New plan', body: html`...`, wide: true });
   m.el   → the modal element (to attach listeners)
   m.close()
   =================================================================== */
export function openModal({ title, body, footer = '', wide = false, onClose } = {}) {
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  render(backdrop, html`
    <div class="modal ${wide ? 'modal-wide' : ''}" role="dialog" aria-modal="true" aria-label="${title}">
      <div class="modal-head">
        <h2>${title}</h2>
        <button class="icon-btn" data-close aria-label="Close">${icon('close')}</button>
      </div>
      <div class="modal-body">${body}</div>
      ${footer ? html`<div class="modal-foot">${footer}</div>` : ''}
    </div>`);
  document.body.append(backdrop);
  document.body.style.overflow = 'hidden'; // stop the page scrolling behind

  const previouslyFocused = document.activeElement;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey);
    backdrop.classList.add('leaving');
    setTimeout(() => {
      backdrop.remove();
      if (!$('.modal-backdrop')) document.body.style.overflow = '';
      previouslyFocused?.focus?.();
      onClose?.();
    }, 190);
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop || e.target.closest('[data-close]')) close();
  });

  // Focus the first field (or the close button) for keyboard users
  setTimeout(() => ($('input, select, textarea', backdrop) || $('[data-close]', backdrop))?.focus(), 50);
  return { el: $('.modal', backdrop), close };
}

/** Promise-based yes/no dialog:  if (await confirmDialog({...})) { ... } */
export function confirmDialog({ title, message, confirmText = 'Confirm', danger = false }) {
  return new Promise((resolve) => {
    let answer = false;
    const m = openModal({
      title,
      body: html`<p class="muted">${message}</p>`,
      footer: html`<button class="btn btn-ghost" data-close>Cancel</button>
                   <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ok>${confirmText}</button>`,
      onClose: () => resolve(answer),
    });
    $('[data-ok]', m.el).addEventListener('click', () => { answer = true; m.close(); });
  });
}

/* ===================================================================
   5. FORM HELPERS
   =================================================================== */
/** Read all named fields of a form into a plain object. */
export function formValues(form) {
  return Object.fromEntries(new FormData(form).entries());
}

/** Show the server's per-field errors under the matching inputs. */
export function showFieldErrors(form, details = {}) {
  $$('.field', form).forEach((f) => {
    f.classList.remove('has-error');
    const msg = $('.field-error', f);
    if (msg) msg.textContent = '';
  });
  for (const [name, message] of Object.entries(details)) {
    const input = form.elements[name];
    const field = input?.closest?.('.field');
    if (!field) continue;
    field.classList.add('has-error');
    let msg = $('.field-error', field);
    if (!msg) { msg = document.createElement('span'); msg.className = 'field-error'; field.append(msg); }
    msg.textContent = message;
  }
}

/** Put a button into a spinner state while `work` runs. */
export async function withLoading(button, work) {
  button.classList.add('is-loading');
  button.disabled = true;
  try { return await work(); }
  finally { button.classList.remove('is-loading'); button.disabled = false; }
}

/* ===================================================================
   6. FORMATTERS
   =================================================================== */
const pad = (n) => String(n).padStart(2, '0');

/** Today in the user's own time zone as 'YYYY-MM-DD'. */
export function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 'YYYY-MM-DD' → Date at local midnight (avoids UTC off-by-one bugs). */
export const parseDay = (iso) => { const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };

export function formatDate(iso, opts = { day: 'numeric', month: 'short', year: 'numeric' }) {
  return parseDay(iso).toLocaleDateString(undefined, opts);
}

/** 'Today', 'Yesterday', '3 days ago', or a date. */
export function relativeDay(iso) {
  const diff = Math.round((parseDay(todayISO()) - parseDay(iso)) / 86_400_000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  if (diff > 1 && diff < 7) return `${diff} days ago`;
  return formatDate(iso, { day: 'numeric', month: 'short' });
}

export const formatNumber = (n, digits = 0) =>
  Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: digits, minimumFractionDigits: 0 });

export const titleCase = (s = '') => s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

export const GOAL_LABELS = {
  lose_weight: 'Lose weight',
  build_muscle: 'Build muscle',
  get_stronger: 'Get stronger',
  improve_endurance: 'Improve endurance',
  general_fitness: 'General fitness',
};

export const CATEGORY_META = {
  chest: { label: 'Chest', color: '#ff6b4a' },
  back: { label: 'Back', color: '#4aa8ff' },
  legs: { label: 'Legs', color: '#b07cff' },
  arms: { label: 'Arms', color: '#ffb020' },
  shoulders: { label: 'Shoulders', color: '#2ed3b7' },
  abs: { label: 'Abs', color: '#ff5c8a' },
  cardio: { label: 'Cardio', color: '#d4ff3a' },
};

/** Initials for avatars: "Alex Morgan" → "AM" */
export const initials = (name = '') =>
  name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() || '').join('') || '?';

/** Animate a number counting up from 0 – used on dashboard stat cards. */
export function countUp(el, to, { duration = 900, digits = 0 } = {}) {
  const start = performance.now();
  const step = (now) => {
    const t = Math.min((now - start) / duration, 1);
    const eased = 1 - Math.pow(1 - t, 3); // ease-out cubic
    el.textContent = formatNumber(to * eased, digits);
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** Debounce: wait until the user stops typing before searching. */
export function debounce(fn, ms = 250) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}
