/**
 * views/session.js – a guided, live workout:  #/workouts/:id/session
 *
 *  • elapsed timer with pause/resume
 *  • every set is a button – tap to mark it done (tap again to undo)
 *  • after each set a rest countdown appears (length from the plan)
 *  • reps & weight inputs per exercise
 *  • "Finish & save" → POST /api/progress/logs → appears in Progress
 *
 * Progress is saved in sessionStorage, so refreshing the page or
 * visiting another screen mid-workout does not lose anything.
 * The function returns a cleanup callback that the router calls when
 * the user leaves the screen (stops the timers).
 */
import { api } from '../api.js';
import { html, render as paint, icon, openModal, confirmDialog, toast, withLoading, setTitle, titleCase, $, $$ } from '../ui.js';

const storageKey = (planId) => `pulseform-session-${planId}`;

/** "8-12" → 8, "10" → 10, "45 sec" → 0 (timed sets have no rep count) */
const defaultReps = (reps) => (/sec|min/i.test(reps) ? 0 : parseInt(reps, 10) || 0);

/** 3725 seconds → "1:02:05";  125 → "02:05" */
function formatClock(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export async function render({ el, params, isCurrent }) {
  const { plan } = await api.workouts.plan(params[0]);
  if (!isCurrent()) return;
  setTitle(`Live · ${plan.name}`, 'Workout Plans');

  // ---------------- state (restored from sessionStorage if present) ----------------
  const saved = JSON.parse(sessionStorage.getItem(storageKey(plan.id)) || 'null');
  const freshExercise = (e) => ({ done: Array(e.sets).fill(false), reps: defaultReps(e.reps), weight: 0 });
  // Editing a plan gives its rows new ids, so saved progress may not match the
  // plan any more: keep the entries that still fit, start the others fresh.
  const restoreExercise = (e) => {
    const old = saved?.ex?.[e.id];
    return old?.done?.length === e.sets ? old : freshExercise(e);
  };
  const state = {
    startedAt: saved?.startedAt ?? Date.now(),
    pausedAt: saved?.pausedAt ?? null,       // timestamp when paused, or null while running
    pausedTotal: saved?.pausedTotal ?? 0,    // ms spent paused so far
    ex: Object.fromEntries(plan.exercises.map((e) => [e.id, restoreExercise(e)])),
  };
  const persist = () => sessionStorage.setItem(storageKey(plan.id), JSON.stringify(state));
  persist();

  const elapsedSeconds = () =>
    ((state.pausedAt ?? Date.now()) - state.startedAt - state.pausedTotal) / 1000;

  const totalSets = plan.exercises.reduce((s, e) => s + e.sets, 0);
  const doneSets = () => Object.values(state.ex).reduce((s, x) => s + x.done.filter(Boolean).length, 0);

  // ---------------- markup ----------------
  paint(el, html`
    <a class="back-link" href="#/workouts/${plan.id}">${icon('arrowLeft', 16)} Back to plan</a>

    <section class="session-bar">
      <div>
        <small class="faint">Elapsed</small>
        <div class="session-time" id="clock">00:00</div>
      </div>
      <div class="session-progress">
        <div class="row-between"><strong id="progressText"></strong><small class="faint" id="progressPct"></small></div>
        <div class="progress-track"><div class="progress-fill" id="progressFill"></div></div>
      </div>
      <div class="session-actions">
        <button class="icon-btn" id="pauseBtn" aria-label="Pause timer"></button>
        <button class="btn btn-primary" id="finishBtn">${icon('check', 16)} Finish & save</button>
      </div>
    </section>

    <div class="stack" style="gap:16px">
      ${plan.exercises.map((ex, idx) => html`
        <article class="card session-ex" data-ex="${ex.id}">
          <div class="session-ex-head">
            <img src="${ex.image_url}" alt="" />
            <div class="list-main">
              <small class="faint">Exercise ${idx + 1} of ${plan.exercises.length}</small>
              <h3>${ex.name}</h3>
              <small class="faint">${titleCase(ex.category)} · Target ${ex.sets} × ${ex.reps} · ${ex.rest_seconds}s rest</small>
            </div>
            <span class="badge badge-accent done-badge" hidden>${icon('check', 12)} Done</span>
          </div>
          <div class="set-pills">
            ${Array.from({ length: ex.sets }, (_, i) => html`
              <button class="set-pill" data-set="${i}" aria-pressed="false">Set ${i + 1}<small>${ex.reps}</small></button>`)}
          </div>
          <div class="session-inputs">
            <div class="field"><label>Reps per set</label><input class="input" type="number" min="0" max="500" data-input="reps" /></div>
            <div class="field"><label>Weight (kg)</label><input class="input" type="number" min="0" max="1000" step="0.5" data-input="weight" /></div>
            <a class="link" style="align-self:center" href="#/exercises/${ex.exercise_id}">How to ${icon('arrowRight', 14)}</a>
          </div>
        </article>`)}
    </div>

    <div class="row" style="justify-content:center">
      <button class="btn btn-ghost" id="discardBtn">${icon('trash', 16)} Discard session</button>
    </div>`);

  // ---------------- paint state into the DOM ----------------
  const refresh = () => {
    for (const ex of plan.exercises) {
      const card = $(`[data-ex="${ex.id}"]`, el);
      const s = state.ex[ex.id];
      $$('.set-pill', card).forEach((pill, i) => {
        pill.classList.toggle('done', s.done[i]);
        pill.setAttribute('aria-pressed', String(s.done[i]));
      });
      const complete = s.done.every(Boolean);
      card.classList.toggle('done', complete);
      $('.done-badge', card).hidden = !complete;
    }
    const done = doneSets();
    const pct = Math.round((done / totalSets) * 100);
    $('#progressText', el).textContent = `${done} of ${totalSets} sets complete`;
    $('#progressPct', el).textContent = `${pct}%`;
    $('#progressFill', el).style.setProperty('--p', `${pct}%`);
    const paused = state.pausedAt !== null;
    paint($('#pauseBtn', el), paused ? icon('play') : icon('pause'));
    $('#pauseBtn', el).setAttribute('aria-label', paused ? 'Resume timer' : 'Pause timer');
  };

  // fill inputs from state once
  for (const ex of plan.exercises) {
    const card = $(`[data-ex="${ex.id}"]`, el);
    $('[data-input="reps"]', card).value = state.ex[ex.id].reps;
    $('[data-input="weight"]', card).value = state.ex[ex.id].weight;
  }

  // ---------------- timers ----------------
  const tick = () => { $('#clock', el).textContent = formatClock(elapsedSeconds()); };
  tick();
  const clockTimer = setInterval(tick, 1000);

  let restTimer = null;
  let restBox = null;
  const stopRest = () => { clearInterval(restTimer); restTimer = null; restBox?.remove(); restBox = null; };
  const startRest = (seconds, nextLabel) => {
    stopRest();
    if (!seconds) return;
    let left = seconds;
    restBox = document.createElement('div');
    restBox.className = 'rest-overlay';
    restBox.setAttribute('role', 'timer');
    paint(restBox, html`
      <small class="eyebrow">Rest</small>
      <div class="rest-time">${formatClock(left)}</div>
      <small class="faint">Next: ${nextLabel}</small>
      <div class="row" style="justify-content:center">
        <button class="btn btn-soft btn-sm" data-add>+15s</button>
        <button class="btn btn-primary btn-sm" data-skip>Skip rest</button>
      </div>`);
    document.body.append(restBox);
    $('[data-skip]', restBox).addEventListener('click', stopRest);
    $('[data-add]', restBox).addEventListener('click', () => { left += 15; $('.rest-time', restBox).textContent = formatClock(left); });
    restTimer = setInterval(() => {
      left -= 1;
      if (left <= 0) {
        stopRest();
        navigator.vibrate?.(200);
        toast('Rest over — next set!', { type: 'info', duration: 2000 });
        return;
      }
      $('.rest-time', restBox).textContent = formatClock(left);
    }, 1000);
  };

  // ---------------- events ----------------
  // #view is shared by all screens, so these listeners must be removed when we leave:
  // aborting the controller (in the cleanup below) detaches every listener registered with its signal.
  const listeners = new AbortController();
  const opts = { signal: listeners.signal };

  el.addEventListener('click', (e) => {
    const pill = e.target.closest('.set-pill');
    if (!pill) return;
    const card = pill.closest('[data-ex]');
    const exId = Number(card.dataset.ex);
    const i = Number(pill.dataset.set);
    const s = state.ex[exId];
    s.done[i] = !s.done[i];
    persist();
    refresh();

    if (s.done[i]) {
      // figure out what comes next for the rest overlay
      const exIndex = plan.exercises.findIndex((x) => x.id === exId);
      const ex = plan.exercises[exIndex];
      const nextSet = s.done.findIndex((d) => !d);
      const next = nextSet >= 0 ? `${ex.name} · set ${nextSet + 1}` : plan.exercises[exIndex + 1]?.name;
      if (next) startRest(ex.rest_seconds, next);
      else { stopRest(); toast('All sets done! 🎉', { message: 'Hit "Finish & save" to log your workout.' }); }
    }
  }, opts);

  el.addEventListener('input', (e) => {
    const input = e.target.closest('[data-input]');
    if (!input) return;
    const exId = Number(input.closest('[data-ex]').dataset.ex);
    state.ex[exId][input.dataset.input] = Number(input.value) || 0;
    persist();
  }, opts);

  $('#pauseBtn', el).addEventListener('click', () => {
    if (state.pausedAt === null) state.pausedAt = Date.now();
    else { state.pausedTotal += Date.now() - state.pausedAt; state.pausedAt = null; }
    persist();
    refresh();
    tick();
  });

  $('#discardBtn', el).addEventListener('click', async () => {
    const ok = await confirmDialog({ title: 'Discard this session?', message: 'Your progress in this session will be lost.', confirmText: 'Discard', danger: true });
    if (!ok) return;
    sessionStorage.removeItem(storageKey(plan.id));
    location.hash = `#/workouts/${plan.id}`;
  });

  $('#finishBtn', el).addEventListener('click', () => {
    if (!doneSets()) {
      toast('No sets completed yet', { type: 'error', message: 'Tap a set button when you finish a set.' });
      return;
    }
    const minutes = Math.max(1, Math.round(elapsedSeconds() / 60));
    const m = openModal({
      title: 'Save workout',
      body: html`
        <form class="stack" id="finishForm" novalidate>
          <div class="form-alert" hidden></div>
          <p class="muted">${doneSets()} of ${totalSets} sets completed. Nice work!</p>
          <div class="field"><label for="fin-title">Workout name</label><input class="input" id="fin-title" name="title" value="${plan.name}" maxlength="100" /></div>
          <div class="field"><label for="fin-min">Duration (minutes)</label><input class="input" id="fin-min" type="number" name="duration_minutes" min="1" max="600" value="${minutes}" /></div>
          <div class="field"><label for="fin-notes">Notes (optional)</label><textarea class="textarea" id="fin-notes" name="notes" maxlength="500" placeholder="How did it feel?"></textarea></div>
        </form>`,
      footer: html`<button class="btn btn-ghost" data-close>Keep training</button><button class="btn btn-primary" id="saveSession">Save workout</button>`,
    });
    $('#saveSession', m.el).addEventListener('click', async (ev) => {
      const f = $('#finishForm', m.el).elements;
      const payload = {
        title: f['title'].value,
        duration_minutes: f['duration_minutes'].value,
        notes: f['notes'].value,
        plan_id: plan.id,
        exercises: plan.exercises
          .map((ex) => ({ exercise_id: ex.exercise_id, sets: state.ex[ex.id].done.filter(Boolean).length, reps: state.ex[ex.id].reps, weight_kg: state.ex[ex.id].weight }))
          .filter((x) => x.sets > 0),
      };
      try {
        const res = await withLoading(ev.currentTarget, () => api.progress.createLog(payload));
        sessionStorage.removeItem(storageKey(plan.id));
        m.close();
        toast('Workout saved 🔥', { message: `${payload.duration_minutes} min · ${res.calories} kcal burned` });
        location.hash = '#/progress';
      } catch (err) {
        const alert = $('.form-alert', m.el);
        alert.textContent = err.message;
        alert.hidden = false;
      }
    });
  });

  refresh();

  // cleanup when leaving the screen
  return () => { clearInterval(clockTimer); stopRest(); listeners.abort(); };
}
