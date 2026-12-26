/**
 * views/log-workout.js – the "Log workout" dialog.
 *
 * Lets the user record a workout done outside a guided session:
 * title, date, duration, optional calories, notes and any number of
 * exercises (sets × reps @ weight). Saved with POST /api/progress/logs.
 * If calories are left blank, the server estimates them.
 */
import { api } from '../api.js';
import { html, render, icon, openModal, toast, showFieldErrors, withLoading, todayISO, $, $$ } from '../ui.js';
import { allExercises, exerciseSelect } from './shared.js';

export async function openLogWorkoutModal({ onSaved, preset = {} } = {}) {
  let exercises = [];
  try { exercises = await allExercises(); } catch (err) { toast('Could not load exercises', { type: 'error', message: err.message }); return; }

  const m = openModal({
    title: 'Log a workout',
    wide: true,
    body: html`
      <form id="logForm" class="stack" novalidate>
        <div class="form-alert" hidden></div>
        <div class="form-grid">
          <div class="field span-2">
            <label for="lw-title">Workout name</label>
            <input class="input" id="lw-title" name="title" maxlength="100" placeholder="e.g. Morning push session" value="${preset.title || ''}" required />
          </div>
          <div class="field">
            <label for="lw-date">Date</label>
            <input class="input" id="lw-date" type="date" name="performed_on" value="${todayISO()}" max="${todayISO()}" required />
          </div>
          <div class="field">
            <label for="lw-duration">Duration (minutes)</label>
            <input class="input" id="lw-duration" type="number" name="duration_minutes" min="1" max="600" placeholder="45" required />
          </div>
          <div class="field">
            <label for="lw-cal">Calories (optional)</label>
            <input class="input" id="lw-cal" type="number" name="calories" min="0" max="10000" placeholder="Auto-estimate" />
          </div>
          <div class="field">
            <label for="lw-notes">Notes (optional)</label>
            <input class="input" id="lw-notes" name="notes" maxlength="500" placeholder="How did it feel?" />
          </div>
        </div>

        <div class="builder-head">
          <strong>Exercises</strong>
          <button type="button" class="btn btn-soft btn-sm" id="addRow">${icon('plus', 16)} Add exercise</button>
        </div>
        <div class="builder-rows" id="rows"></div>
      </form>`,
    footer: html`<button class="btn btn-ghost" data-close>Cancel</button>
                 <button class="btn btn-primary" id="saveLog">Save workout</button>`,
  });

  const form = $('#logForm', m.el);
  const rows = $('#rows', m.el);

  /** Add one exercise row: exercise | sets | reps | kg | remove */
  const addRow = (exerciseId = '') => {
    const row = document.createElement('div');
    row.className = 'builder-row';
    render(row, html`
      <div class="field"><label>Exercise</label>${exerciseSelect(exercises, { selected: exerciseId })}</div>
      <div class="field"><label>Sets</label><input class="input" type="number" name="sets" min="1" max="50" value="3" /></div>
      <div class="field"><label>Reps</label><input class="input" type="number" name="reps" min="0" max="500" value="10" /></div>
      <div class="field"><label>Kg</label><input class="input" type="number" name="weight_kg" min="0" max="1000" step="0.5" value="0" /></div>
      <button type="button" class="icon-btn" aria-label="Remove exercise" data-remove>${icon('trash', 16)}</button>`);
    rows.append(row);
  };
  rows.addEventListener('click', (e) => { if (e.target.closest('[data-remove]')) e.target.closest('.builder-row').remove(); });
  $('#addRow', m.el).addEventListener('click', () => addRow());
  addRow(preset.exerciseId || '');

  $('#saveLog', m.el).addEventListener('click', async (e) => {
    const alert = $('.form-alert', form);
    alert.hidden = true;

    // NOTE: form.elements['title'] – plain form.title would return the form's own title attribute!
    const f = form.elements;
    const data = {
      title: f['title'].value,
      performed_on: f['performed_on'].value,
      duration_minutes: f['duration_minutes'].value,
      calories: f['calories'].value,
      notes: f['notes'].value,
      // rows with no exercise chosen are ignored
      exercises: $$('.builder-row', rows)
        .map((r) => ({
          exercise_id: $('[name="exercise_id"]', r).value,
          sets: $('[name="sets"]', r).value,
          reps: $('[name="reps"]', r).value,
          weight_kg: $('[name="weight_kg"]', r).value,
        }))
        .filter((x) => x.exercise_id),
    };

    // quick client-side checks
    const errors = {};
    if (data.title.trim().length < 2) errors.title = 'Give your workout a name';
    if (!(Number(data.duration_minutes) >= 1)) errors.duration_minutes = 'Enter the duration in minutes';
    showFieldErrors(form, errors);
    if (Object.keys(errors).length) return;

    try {
      const res = await withLoading(e.currentTarget, () => api.progress.createLog(data));
      m.close();
      toast('Workout logged 💪', { message: `${data.duration_minutes} min · ${res.calories} kcal` });
      onSaved?.();
    } catch (err) {
      alert.textContent = err.message;
      alert.hidden = false;
      showFieldErrors(form, err.details);
    }
  });
}
