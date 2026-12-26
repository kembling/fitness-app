/**
 * views/progress.js – progress tracking:  #/progress
 *
 *  • lifetime totals
 *  • workouts per week (last 8 weeks)  – bar chart
 *  • muscle balance (sets per category) – donut chart
 *  • body-weight trend + add/delete entries – line chart
 *  • personal records
 *  • full workout history with "load more" and a detail dialog
 */
import { api } from '../api.js';
import {
  html, render as paint, icon, openModal, confirmDialog, toast, showFieldErrors, withLoading,
  formatNumber, formatDate, relativeDay, todayISO, CATEGORY_META, titleCase, $, $$,
} from '../ui.js';
import { barChart, lineChart, donut } from '../charts.js';
import { emptyState } from './shared.js';

const PAGE_SIZE = 10;

export async function render({ el, isCurrent }) {
  const [stats, logsRes, metricsRes] = await Promise.all([
    api.progress.stats(),
    api.progress.logs({ limit: PAGE_SIZE }),
    api.progress.metrics(),
  ]);
  if (!isCurrent()) return;

  const t = stats.totals;
  const weights = metricsRes.metrics.slice().reverse(); // oldest → newest
  const rerender = () => render({ el, isCurrent });

  paint(el, html`
    <div class="page-head">
      <div>
        <span class="eyebrow">Your journey</span>
        <h2>Progress</h2>
        <p>Every session you log feeds these numbers. Consistency wins.</p>
      </div>
      <button class="btn btn-primary" data-action="log-workout">${icon('plus', 16)} Log workout</button>
    </div>

    <section class="grid-4">
      ${[
        ['Total workouts', t.workouts, '', 'dumbbell', 'var(--accent)'],
        ['Time trained', Math.round(t.minutes / 60 * 10) / 10, 'hrs', 'clock', 'var(--c-back)'],
        ['Calories burned', t.calories, 'kcal', 'flame', 'var(--c-chest)'],
        ['Avg. session', t.avg_minutes, 'min', 'target', 'var(--c-legs)'],
      ].map(([label, value, unit, ic, color]) => html`
        <article class="card card-hover stat-card" style="--glow:${color}">
          <div class="stat-top"><span class="stat-label">${label}</span><span class="stat-icon">${icon(ic, 20)}</span></div>
          <div class="stat-value">${formatNumber(value, 1)}<small>${unit}</small></div>
        </article>`)}
    </section>

    <section class="grid-2">
      <article class="card">
        <div class="card-head"><div><h2>Weekly consistency</h2><small class="faint">Workouts per week, last 8 weeks</small></div></div>
        ${barChart(stats.weekly.map((w, i) => ({
          label: i === stats.weekly.length - 1 ? 'This wk' : formatDate(w.week_start, { day: 'numeric', month: 'short' }),
          value: w.workouts,
          tip: w.workouts ? `${w.workouts}× · ${w.minutes}m` : '',
          highlight: i === stats.weekly.length - 1,
        })))}
      </article>
      <article class="card">
        <div class="card-head"><div><h2>Muscle balance</h2><small class="faint">Sets completed per category</small></div></div>
        ${donut(stats.categories.map((c) => ({ label: CATEGORY_META[c.category]?.label || c.category, value: c.sets, color: CATEGORY_META[c.category]?.color || '#888' })), { centerLabel: 'sets' })}
      </article>
    </section>

    <section class="grid-main">
      <article class="card">
        <div class="card-head">
          <div><h2>Body weight</h2><small class="faint">${weights.length} entr${weights.length === 1 ? 'y' : 'ies'}</small></div>
          ${weights.length >= 2 ? (() => {
            const diff = +(weights[weights.length - 1].weight_kg - weights[0].weight_kg).toFixed(1);
            return html`<span class="badge ${diff <= 0 ? 'badge-beginner' : 'badge-intermediate'}">${diff > 0 ? '+' : ''}${diff} kg overall</span>`;
          })() : ''}
        </div>
        ${lineChart(weights.map((w) => ({ label: w.recorded_on, value: w.weight_kg })), {
          unit: ' kg', formatLabel: (l) => formatDate(l, { day: 'numeric', month: 'short' }),
        })}
        <form class="weight-form" id="weightForm" novalidate>
          <div class="field"><label for="wf-date">Date</label><input class="input" type="date" id="wf-date" name="recorded_on" value="${todayISO()}" max="${todayISO()}" /></div>
          <div class="field"><label for="wf-kg">Weight (kg)</label><input class="input" type="number" id="wf-kg" name="weight_kg" min="20" max="400" step="0.1" placeholder="75.0" /></div>
          <div class="field"><label for="wf-bf">Body fat % (optional)</label><input class="input" type="number" id="wf-bf" name="body_fat_pct" min="2" max="70" step="0.1" placeholder="—" /></div>
          <button class="btn btn-primary" type="submit">Add entry</button>
        </form>
        ${metricsRes.metrics.length ? html`
          <details style="margin-top:16px">
            <summary class="link" style="cursor:pointer">Show all entries</summary>
            <table class="mini-table" style="margin-top:10px">
              <thead><tr><th>Date</th><th>Weight</th><th>Body fat</th><th></th></tr></thead>
              <tbody>${metricsRes.metrics.map((m) => html`
                <tr><td>${formatDate(m.recorded_on)}</td><td>${m.weight_kg} kg</td><td>${m.body_fat_pct ? `${m.body_fat_pct}%` : '—'}</td>
                <td style="text-align:right"><button class="icon-btn" data-del-metric="${m.id}" aria-label="Delete entry">${icon('trash', 14)}</button></td></tr>`)}
              </tbody>
            </table>
          </details>` : ''}
      </article>

      <article class="card">
        <div class="card-head"><h2>Personal records</h2>${icon('trophy', 20)}</div>
        ${stats.records.length ? html`
          <div class="pr-list">${stats.records.map((r, i) => html`
            <a class="pr-item" href="#/exercises/${r.exercise_id}">
              <span class="pr-rank">${i + 1}</span>
              <span class="pr-name"><strong>${r.name}</strong><small>${r.reps} reps · ${formatDate(r.performed_on, { day: 'numeric', month: 'short' })}</small></span>
              <span class="pr-weight">${formatNumber(r.weight_kg, 1)}<small class="faint" style="font-size:13px"> kg</small></span>
            </a>`)}</div>` : html`<p class="muted">Log exercises with a weight to start setting personal records.</p>`}
      </article>
    </section>

    <section class="card">
      <div class="card-head"><div><h2>Workout history</h2><small class="faint" id="historyCount">${logsRes.total} workouts logged</small></div></div>
      <div id="history"></div>
      <div class="row" style="justify-content:center;margin-top:12px"><button class="btn btn-ghost" id="loadMore" hidden>Load more</button></div>
    </section>`);

  /* ------------------------------ history list ------------------------------ */
  const history = $('#history', el);
  const loadMore = $('#loadMore', el);
  let loaded = [];

  const historyRow = (w) => html`
    <button class="list-row" data-log="${w.id}">
      <span class="list-icon">${icon('dumbbell', 20)}</span>
      <span class="list-main">
        <strong>${w.title}</strong>
        <small>${relativeDay(w.performed_on)} · ${w.exercise_count} exercises · ${w.total_sets} sets${w.volume_kg ? ` · ${formatNumber(w.volume_kg)} kg volume` : ''}</small>
      </span>
      <span class="plan-cats" style="margin-right:8px">${w.categories.map((c) => html`<span class="cat-dot" data-cat="${c}" title="${titleCase(c)}"></span>`)}</span>
      <span class="list-meta">${w.duration_minutes} min<br /><small class="faint">${formatNumber(w.calories)} kcal</small></span>
    </button>`;

  const showLogs = (logs, total) => {
    loaded = loaded.concat(logs);
    paint(history, loaded.length ? html`<div class="list">${loaded.map(historyRow)}</div>` : emptyState({
      iconHtml: icon('chart', 26),
      title: 'No workouts logged yet',
      text: 'Start a plan or log a workout and your history will appear here.',
      action: html`<a class="btn btn-primary" href="#/workouts">Browse plans</a>`,
    }));
    loadMore.hidden = loaded.length >= total;
  };
  showLogs(logsRes.logs, logsRes.total);

  loadMore.addEventListener('click', async (e) => {
    const res = await withLoading(e.currentTarget, () => api.progress.logs({ limit: PAGE_SIZE, offset: loaded.length }));
    showLogs(res.logs, res.total);
  });
  history.addEventListener('click', (e) => {
    const row = e.target.closest('[data-log]');
    if (row) openLogDetail(row.dataset.log, { onDeleted: rerender });
  });

  /* ------------------------------ body weight ------------------------------- */
  const weightForm = $('#weightForm', el);
  weightForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = weightForm.elements;
    const data = { recorded_on: f['recorded_on'].value, weight_kg: f['weight_kg'].value, body_fat_pct: f['body_fat_pct'].value };
    if (!data.weight_kg) { showFieldErrors(weightForm, { weight_kg: 'Enter your weight' }); return; }
    try {
      await withLoading(e.submitter || $('[type="submit"]', weightForm), () => api.progress.addMetric(data));
      toast('Weight saved', { message: `${data.weight_kg} kg on ${formatDate(data.recorded_on || todayISO())}` });
      rerender();
    } catch (err) {
      showFieldErrors(weightForm, err.details);
      toast('Could not save weight', { type: 'error', message: err.message });
    }
  });

  $$('[data-del-metric]', el).forEach((btn) => btn.addEventListener('click', async () => {
    if (!(await confirmDialog({ title: 'Delete this entry?', message: 'This weight entry will be removed.', confirmText: 'Delete', danger: true }))) return;
    await api.progress.deleteMetric(btn.dataset.delMetric);
    toast('Entry deleted', { type: 'info' });
    rerender();
  }));
}

/* ====================== WORKOUT DETAIL DIALOG ====================== */
/** Shows one logged workout with its exercises; lets the user delete it. */
export async function openLogDetail(id, { onDeleted } = {}) {
  let log;
  try { ({ log } = await api.progress.log(id)); } catch (err) { toast('Could not open workout', { type: 'error', message: err.message }); return; }

  const m = openModal({
    title: log.title,
    body: html`
      <div class="stack">
        <div class="row wrap">
          <span class="badge">${icon('calendar', 12)} ${formatDate(log.performed_on, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</span>
          <span class="badge">${icon('clock', 12)} ${log.duration_minutes} min</span>
          <span class="badge">${icon('flame', 12)} ${formatNumber(log.calories)} kcal</span>
          ${log.plan_name ? html`<a class="badge badge-accent" href="#/workouts/${log.plan_id}" data-close>${log.plan_name}</a>` : ''}
        </div>
        ${log.notes ? html`<p class="tip">${icon('info', 16)}<span>${log.notes}</span></p>` : ''}
        ${log.exercises.length ? html`<div class="stack" style="gap:8px">${log.exercises.map((x) => html`
          <div class="log-detail-ex">
            <img src="${x.image_url}" alt="" />
            <div><strong>${x.name}</strong><br /><small class="faint">${titleCase(x.category)}</small></div>
            <div style="text-align:right"><strong>${x.sets} × ${x.reps || '—'}</strong><br /><small class="faint">${x.weight_kg ? `${formatNumber(x.weight_kg, 1)} kg` : 'bodyweight'}</small></div>
          </div>`)}</div>` : html`<p class="muted">No individual exercises were recorded for this workout.</p>`}
      </div>`,
    footer: html`<button class="btn btn-danger" id="delLog">${icon('trash', 16)} Delete</button><button class="btn btn-ghost" data-close>Close</button>`,
  });

  $('#delLog', m.el).addEventListener('click', async () => {
    m.close();
    const ok = await confirmDialog({ title: 'Delete this workout?', message: 'It will be removed from your history and statistics.', confirmText: 'Delete', danger: true });
    if (!ok) return;
    try {
      await api.progress.deleteLog(log.id);
      toast('Workout deleted', { type: 'info' });
      onDeleted?.();
    } catch (err) { toast('Could not delete workout', { type: 'error', message: err.message }); }
  });
}
