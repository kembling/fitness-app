/**
 * views/dashboard.js – the personalised home screen.
 * One request (GET /api/dashboard) returns everything shown here:
 *   greeting + call to action, 4 stat cards, last-7-days chart,
 *   current plan, recent workouts, weight trend and exercise of the day.
 */
import { api } from '../api.js';
import { html, render as paint, icon, countUp, relativeDay, formatNumber, parseDay, todayISO, GOAL_LABELS, $$ } from '../ui.js';
import { barChart, ring, animateRings, lineChart } from '../charts.js';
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
  const goalPct = Math.min((d.week.workouts / d.week.goal) * 100, 100);
  const remaining = Math.max(d.week.goal - d.week.workouts, 0);
  const today = todayISO();

  const motivation = remaining === 0
    ? `Weekly goal smashed — ${d.week.workouts} sessions done. Keep the momentum!`
    : d.streak >= 2
      ? `You're on a ${d.streak}-day streak. ${remaining} more session${remaining > 1 ? 's' : ''} to hit this week's goal.`
      : `${remaining} session${remaining > 1 ? 's' : ''} to go this week. Every rep counts.`;

  // Primary call-to-action depends on whether the user has a current plan
  const cta = d.active_plan
    ? html`<a class="btn btn-primary btn-lg" href="#/workouts/${d.active_plan.id}/session">${icon('play', 16)} Start ${d.active_plan.name}</a>`
    : html`<a class="btn btn-primary btn-lg" href="#/workouts">${icon('calendar', 16)} Choose a plan</a>`;

  paint(el, html`
    <!-- Greeting -->
    <section class="welcome">
      <div>
        <span class="eyebrow">${parseDay(today).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</span>
        <h2>${greeting()}, ${firstName}</h2>
        <p>${motivation}</p>
      </div>
      <div class="welcome-actions">
        ${cta}
        <button class="btn btn-ghost btn-lg" data-action="log-workout">${icon('plus', 16)} Log workout</button>
      </div>
    </section>

    <!-- Stat cards -->
    <section class="grid-4">
      <article class="card card-hover stat-card">
        <div class="stat-top"><span class="stat-label">Workouts this week</span>${ring(goalPct)}</div>
        <div class="stat-value"><span data-count="${d.week.workouts}">0</span><small>/ ${d.week.goal}</small></div>
        <div class="stat-foot">${remaining ? `${remaining} to reach your weekly goal` : 'Weekly goal reached 🎉'}</div>
      </article>
      <article class="card card-hover stat-card" style="--glow: var(--c-back)">
        <div class="stat-top"><span class="stat-label">Active minutes</span><span class="stat-icon">${icon('clock', 20)}</span></div>
        <div class="stat-value"><span data-count="${d.week.minutes}">0</span><small>min</small></div>
        <div class="stat-foot">This week (Mon – Sun)</div>
      </article>
      <article class="card card-hover stat-card" style="--glow: var(--c-chest)">
        <div class="stat-top"><span class="stat-label">Calories burned</span><span class="stat-icon">${icon('flame', 20)}</span></div>
        <div class="stat-value"><span data-count="${d.week.calories}">0</span><small>kcal</small></div>
        <div class="stat-foot">Estimated from your sessions</div>
      </article>
      <article class="card card-hover stat-card" style="--glow: var(--c-arms)">
        <div class="stat-top"><span class="stat-label">Current streak</span><span class="stat-icon">${icon('bolt', 20)}</span></div>
        <div class="stat-value"><span data-count="${d.streak}">0</span><small>${d.streak === 1 ? 'day' : 'days'}</small></div>
        <div class="stat-foot">${d.streak ? 'Train today to keep it going' : 'Log a workout to start a streak'}</div>
      </article>
    </section>

    <section class="grid-main">
      <div class="stack" style="gap:20px">
        <!-- Last 7 days -->
        <article class="card">
          <div class="card-head">
            <div><h2>Activity</h2><small class="faint">Minutes trained, last 7 days</small></div>
            <a class="link" href="#/progress">Full progress ${icon('arrowRight', 14)}</a>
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
          <div class="card-head"><h2>Recent workouts</h2><a class="link" href="#/progress">View all ${icon('arrowRight', 14)}</a></div>
          ${d.recent.length ? html`
            <div class="list">
              ${d.recent.map((w) => html`
                <button class="list-row" data-log="${w.id}">
                  <span class="list-icon">${icon('dumbbell', 20)}</span>
                  <span class="list-main"><strong>${w.title}</strong>
                    <small>${relativeDay(w.performed_on)} · ${w.exercise_count} exercise${w.exercise_count === 1 ? '' : 's'}</small></span>
                  <span class="list-meta">${w.duration_minutes} min<br /><small class="faint">${formatNumber(w.calories)} kcal</small></span>
                </button>`)}
            </div>` : html`
            <div class="empty-state" style="padding:24px">
              <p class="muted">No workouts yet. Log your first session to start tracking.</p>
              <button class="btn btn-primary btn-sm" data-action="log-workout">Log your first workout</button>
            </div>`}
        </article>
      </div>

      <div class="stack" style="gap:20px">
        <!-- Current plan or suggestion -->
        ${d.active_plan ? html`
          <article class="card">
            <div class="card-head"><h2>Current plan</h2>${difficultyBadge(d.active_plan.difficulty)}</div>
            <h3 style="font-size:22px">${d.active_plan.name}</h3>
            <small class="faint">${d.active_plan.exercise_count} exercises · ${d.active_plan.days_per_week}× per week</small>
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
            <div class="card-head"><h2>Recommended for you</h2>${difficultyBadge(d.suggestion.difficulty)}</div>
            <h3 style="font-size:22px">${d.suggestion.name}</h3>
            <p class="muted" style="margin:8px 0 18px">${d.suggestion.description}</p>
            <a class="btn btn-primary btn-sm" href="#/workouts/${d.suggestion.id}">View plan ${icon('arrowRight', 14)}</a>
          </article>` : ''}

        <!-- Body weight -->
        <article class="card">
          <div class="card-head">
            <div><h2>Body weight</h2><small class="faint">${GOAL_LABELS[d.user.goal] || ''}</small></div>
            ${d.weight_change !== null ? html`
              <span class="badge ${d.weight_change <= 0 ? 'badge-beginner' : 'badge-intermediate'}">
                ${d.weight_change > 0 ? '+' : ''}${d.weight_change} kg</span>` : ''}
          </div>
          ${d.weights.length ? html`
            <div class="stat-value" style="font-size:38px">${d.weights[d.weights.length - 1].weight_kg}<small>kg</small></div>
            ${lineChart(d.weights.map((w) => ({ label: w.recorded_on, value: w.weight_kg })), {
              width: 380, height: 170, unit: ' kg', // narrower canvas → readable labels in a small card
              formatLabel: (l) => parseDay(l).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }),
            })}` : html`
            <p class="muted">Track your weight on the Progress page to see your trend here.</p>
            <a class="btn btn-soft btn-sm" style="margin-top:14px" href="#/progress">${icon('scale', 14)} Add weight</a>`}
        </article>

        <!-- Exercise of the day -->
        ${d.featured ? html`
          <a class="card card-hover featured" href="#/exercises/${d.featured.id}">
            <img src="${d.featured.image_url}" alt="${d.featured.name}" />
            <div class="featured-body">
              <span class="eyebrow">Exercise of the day</span>
              <h3>${d.featured.name}</h3>
              <p>${d.featured.description}</p>
              <div class="row">${categoryTag(d.featured.category)} ${difficultyBadge(d.featured.difficulty)}</div>
            </div>
          </a>` : ''}
      </div>
    </section>`);

  // Animations: count the numbers up and fill the ring
  $$('[data-count]', el).forEach((n) => countUp(n, Number(n.dataset.count)));
  animateRings(el);

  // Clicking a recent workout opens its details
  $$('[data-log]', el).forEach((row) =>
    row.addEventListener('click', () => openLogDetail(row.dataset.log, { onDeleted: () => render({ el, isCurrent }) })),
  );
}
