/**
 * views/dashboard.js – the personalised home screen.
 * One request (GET /api/dashboard) returns everything shown here:
 *   greeting + call to action, 4 stat cards, last-7-days chart,
 *   current plan, recent workouts, weight trend and exercise of the day.
 */
import { api } from '../api.js';
import { html, render as paint, icon, countUp, relativeDay, formatNumber, parseDay, todayISO, GOAL_LABELS, $$ } from '../ui.js';
import { barChart, lineChart } from '../charts.js';
import { difficultyBadge, categoryTag } from './shared.js';
import { openLogDetail } from './progress.js';

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

export async function render({ el, isCurrent }) {
  const d = await api.dashboard();
  if (!isCurrent()) return;

  const firstName = d.user.name.split(' ')[0];
  const remaining = Math.max(d.week.goal - d.week.workouts, 0);
  const today = todayISO();

  const motivation = remaining === 0
    ? `That's your ${d.week.goal} sessions for the week done.`
    : d.streak >= 2
      ? `${d.streak} days in a row. ${remaining} more session${remaining > 1 ? 's' : ''} and the week is done.`
      : `${remaining} session${remaining > 1 ? 's' : ''} left this week.`;

  // Primary call-to-action depends on whether the user has a current plan
  const cta = d.active_plan
    ? html`<a class="btn btn-primary btn-lg" href="#/workouts/${d.active_plan.id}/session">${icon('play', 16)} Start ${d.active_plan.name}</a>`
    : html`<a class="btn btn-primary btn-lg" href="#/workouts">${icon('calendar', 16)} Choose a plan</a>`;

  paint(el, html`
    <!-- Greeting -->
    <section class="welcome">
      <div>
        <h2>${greeting()}, ${firstName}</h2>
        <p>${parseDay(today).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}. ${motivation}</p>
      </div>
      <div class="welcome-actions">
        ${cta}
      </div>
    </section>

    <!-- Stat cards -->
    <section class="card stat-strip">
      <article class="stat-card">
        <span class="stat-label">Workouts this week</span>
        <div class="stat-value"><span data-count="${d.week.workouts}">0</span><small>/ ${d.week.goal}</small></div>
        <div class="stat-foot">${remaining ? `${remaining} to reach your weekly goal` : 'Weekly goal reached'}</div>
      </article>
      <article class="stat-card">
        <span class="stat-label">Active minutes</span>
        <div class="stat-value"><span data-count="${d.week.minutes}">0</span><small>min</small></div>
        <div class="stat-foot">This week, Monday to Sunday</div>
      </article>
      <article class="stat-card">
        <span class="stat-label">Calories burned</span>
        <div class="stat-value"><span data-count="${d.week.calories}">0</span><small>kcal</small></div>
        <div class="stat-foot">Estimated from your sessions</div>
      </article>
      <article class="stat-card">
        <span class="stat-label">Current streak</span>
        <div class="stat-value"><span data-count="${d.streak}">0</span><small>${d.streak === 1 ? 'day' : 'days'}</small></div>
        <div class="stat-foot">${d.streak ? 'Train today to keep it going' : 'Log a workout to start a streak'}</div>
      </article>
    </section>

    <section class="grid-main">
      <div class="stack gap-5">
        <!-- Last 7 days -->
        <article class="card">
          <div class="card-head">
            <div><h2>Activity</h2><small class="faint">Minutes trained, last 7 days</small></div>
            <a class="link" href="#/progress">Full progress</a>
          </div>
          ${barChart(d.last7.map((day) => ({
            label: parseDay(day.day).toLocaleDateString(undefined, { weekday: 'short' }),
            value: day.minutes,
            tip: day.minutes ? `${day.minutes}m` : '',
            highlight: day.day === today,
          })))}
        </article>

        <!-- Recent workouts -->
        <article class="card">
          <div class="card-head"><h2>Recent workouts</h2><a class="link" href="#/progress">View all</a></div>
          ${d.recent.length ? html`
            <div class="list">
              ${d.recent.map((w) => html`
                <button class="list-row" data-log="${w.id}">
                  <span class="list-main"><strong>${w.title}</strong>
                    <small>${relativeDay(w.performed_on)}, ${w.exercise_count} exercise${w.exercise_count === 1 ? '' : 's'}</small></span>
                  <span class="list-meta">${w.duration_minutes} min<br /><small class="faint">${formatNumber(w.calories)} kcal</small></span>
                </button>`)}
            </div>` : html`
            <div class="empty-state p-6">
              <p class="muted">No workouts yet. Log your first session to start tracking.</p>
              <button class="btn btn-primary btn-sm" data-action="log-workout">Log your first workout</button>
            </div>`}
        </article>
      </div>

      <div class="stack gap-5">
        <!-- Current plan or suggestion -->
        ${d.active_plan ? html`
          <article class="card">
            <div class="card-head"><h2>Current plan</h2>${difficultyBadge(d.active_plan.difficulty)}</div>
            <h3 class="text-[22px]">${d.active_plan.name}</h3>
            <small class="faint">${d.active_plan.exercise_count} exercises, ${d.active_plan.days_per_week} days a week</small>
            <ul class="plan-preview">
              ${d.active_plan.preview.map((ex) => html`
                <li><span><span class="cat-dot" data-cat="${ex.category}"></span>${ex.name}</span><span class="faint">${ex.sets} × ${ex.reps}</span></li>`)}
            </ul>
            <div class="row">
              <a class="btn btn-primary btn-sm" href="#/workouts/${d.active_plan.id}/session">${icon('play', 14)} Start</a>
              <a class="btn btn-ghost btn-sm" href="#/workouts/${d.active_plan.id}">View plan</a>
            </div>
          </article>` : d.suggestion ? html`
          <article class="card">
            <div class="card-head"><h2>A plan for your level</h2>${difficultyBadge(d.suggestion.difficulty)}</div>
            <h3 class="text-[22px]">${d.suggestion.name}</h3>
            <p class="muted mt-2 mb-4.5">${d.suggestion.description}</p>
            <a class="btn btn-primary btn-sm" href="#/workouts/${d.suggestion.id}">View plan</a>
          </article>` : ''}

        <!-- Body weight -->
        <article class="card">
          <div class="card-head">
            <div><h2>Body weight</h2><small class="faint">${GOAL_LABELS[d.user.goal] || ''}</small></div>
            ${d.weight_change !== null ? html`
              <span class="badge">
                ${d.weight_change > 0 ? '+' : ''}${d.weight_change} kg</span>` : ''}
          </div>
          ${d.weights.length ? html`
            <div class="stat-value text-[38px]">${d.weights[d.weights.length - 1].weight_kg}<small>kg</small></div>
            ${lineChart(d.weights.map((w) => ({ label: w.recorded_on, value: w.weight_kg })), {
              width: 380, height: 170, unit: ' kg', // narrower canvas → readable labels in a small card
              formatLabel: (l) => parseDay(l).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }),
            })}` : html`
            <p class="muted">Track your weight on the Progress page to see your trend here.</p>
            <a class="btn btn-soft btn-sm mt-3.5" href="#/progress">${icon('scale', 14)} Add weight</a>`}
        </article>

        <!-- Exercise of the day -->
        ${d.featured ? html`
          <a class="card card-hover featured" href="#/exercises/${d.featured.id}">
            <img src="${d.featured.image_url}" alt="${d.featured.name}" />
            <div class="featured-body">
              <small class="faint">Exercise of the day</small>
              <h3>${d.featured.name}</h3>
              <p>${d.featured.description}</p>
              <div class="row">${categoryTag(d.featured.category)} ${difficultyBadge(d.featured.difficulty)}</div>
            </div>
          </a>` : ''}
      </div>
    </section>`);

  // Count the numbers up
  $$('[data-count]', el).forEach((n) => countUp(n, Number(n.dataset.count)));

  // Clicking a recent workout opens its details
  $$('[data-log]', el).forEach((row) =>
    row.addEventListener('click', () => openLogDetail(row.dataset.log, { onDeleted: () => render({ el, isCurrent }) })),
  );
}
