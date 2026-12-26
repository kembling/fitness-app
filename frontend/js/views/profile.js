/**
 * views/profile.js – user profile management:  #/profile
 *
 *  • profile card with avatar, member-since date, lifetime stats and BMI
 *  • edit personal details & training preferences   PUT /api/users/me
 *  • change password                                 PUT /api/users/me/password
 *  • log out                                         POST /api/auth/logout
 *  • delete account (password required)              DELETE /api/users/me
 */
import { api } from '../api.js';
import { store } from '../store.js';
import {
  html, render as paint, icon, openModal, confirmDialog, toast, showFieldErrors, withLoading,
  initials, formatDate, formatNumber, GOAL_LABELS, $,
} from '../ui.js';

/** BMI = weight(kg) / height(m)²  with the standard WHO categories. */
function bmiInfo(heightCm, weightKg) {
  if (!heightCm || !weightKg) return null;
  const bmi = weightKg / (heightCm / 100) ** 2;
  const label = bmi < 18.5 ? 'Underweight' : bmi < 25 ? 'Healthy range' : bmi < 30 ? 'Overweight' : 'Obese range';
  return { value: bmi.toFixed(1), label };
}

export async function render({ el, isCurrent }) {
  const { user, stats } = await api.users.profile();
  if (!isCurrent()) return;
  store.setUser(user);
  const bmi = bmiInfo(user.height_cm, user.weight_kg);

  paint(el, html`
    <div class="profile-grid">
      <!-- Left: summary card -->
      <aside class="card profile-card">
        <span class="avatar avatar-xl">${initials(user.name)}</span>
        <div>
          <h2>${user.name}</h2>
          <small class="faint">${user.email}</small>
        </div>
        <div class="row wrap" style="justify-content:center">
          <span class="badge badge-${user.fitness_level}">${user.fitness_level}</span>
          <span class="badge">${GOAL_LABELS[user.goal]}</span>
        </div>
        ${user.bio ? html`<p class="muted" style="font-size:14px">${user.bio}</p>` : ''}
        <small class="faint">Member since ${formatDate(user.created_at.slice(0, 10), { month: 'long', year: 'numeric' })}</small>
        <div class="profile-stats">
          <div><strong>${stats.total_workouts}</strong><small>Workouts</small></div>
          <div><strong>${formatNumber(stats.total_minutes / 60, 1)}</strong><small>Hours</small></div>
          <div><strong>${formatNumber(stats.total_calories / 1000, 1)}k</strong><small>kcal</small></div>
        </div>
        ${bmi ? html`<div class="bmi"><small class="faint">Body Mass Index</small><strong>${bmi.value}</strong><small class="muted">${bmi.label}</small></div>` : ''}
        <button class="btn btn-ghost btn-block" id="logoutBtn2">${icon('logout', 16)} Log out</button>
      </aside>

      <div class="stack" style="gap:20px">
        <!-- Personal details -->
        <article class="card">
          <div class="card-head"><div><h2>Personal details</h2><small class="faint">Used to personalise your plans and stats</small></div></div>
          <div class="form-alert" id="profileAlert" hidden></div>
          <form id="profileForm" class="form-grid" novalidate>
            <div class="field"><label for="pf-name">Full name</label><input class="input" id="pf-name" name="name" maxlength="80" value="${user.name}" /></div>
            <div class="field"><label for="pf-email">Email</label><input class="input" id="pf-email" type="email" name="email" value="${user.email}" /></div>
            <div class="field">
              <label for="pf-goal">Main goal</label>
              <select class="select" id="pf-goal" name="goal">
                ${Object.entries(GOAL_LABELS).map(([v, l]) => html`<option value="${v}" ${user.goal === v ? 'selected' : ''}>${l}</option>`)}
              </select>
            </div>
            <div class="field">
              <label for="pf-level">Experience level</label>
              <select class="select" id="pf-level" name="fitness_level">
                ${['beginner', 'intermediate', 'advanced'].map((l) => html`<option value="${l}" ${user.fitness_level === l ? 'selected' : ''}>${l[0].toUpperCase() + l.slice(1)}</option>`)}
              </select>
            </div>
            <div class="field"><label for="pf-height">Height (cm)</label><input class="input" id="pf-height" type="number" name="height_cm" min="50" max="260" step="0.1" value="${user.height_cm ?? ''}" placeholder="175" /></div>
            <div class="field"><label for="pf-weight">Weight (kg)</label><input class="input" id="pf-weight" type="number" name="weight_kg" min="20" max="400" step="0.1" value="${user.weight_kg ?? ''}" placeholder="72.5" /></div>
            <div class="field"><label for="pf-weekly">Weekly workout goal</label><input class="input" id="pf-weekly" type="number" name="weekly_goal" min="1" max="14" value="${user.weekly_goal}" /></div>
            <div class="field span-2"><label for="pf-bio">Bio (optional)</label><textarea class="textarea" id="pf-bio" name="bio" maxlength="280" placeholder="What are you training for?">${user.bio ?? ''}</textarea></div>
            <div class="span-2 row" style="justify-content:flex-end"><button class="btn btn-primary" type="submit">Save changes</button></div>
          </form>
        </article>

        <!-- Password -->
        <article class="card">
          <div class="card-head"><div><h2>Change password</h2><small class="faint">Use 8+ characters with letters and numbers</small></div>${icon('lock', 20)}</div>
          <form id="passwordForm" class="form-grid" novalidate>
            <div class="field span-2"><label for="pw-current">Current password</label><input class="input" id="pw-current" type="password" name="currentPassword" autocomplete="current-password" /></div>
            <div class="field"><label for="pw-new">New password</label><input class="input" id="pw-new" type="password" name="newPassword" autocomplete="new-password" /></div>
            <div class="field"><label for="pw-confirm">Confirm new password</label><input class="input" id="pw-confirm" type="password" name="confirmPassword" autocomplete="new-password" /></div>
            <div class="span-2 row" style="justify-content:flex-end"><button class="btn btn-soft" type="submit">Update password</button></div>
          </form>
        </article>

        <!-- Danger zone -->
        <article class="card danger-zone">
          <div class="row-between wrap">
            <div><h3>Delete account</h3><p class="muted" style="font-size:14px">Permanently remove your account, plans, workouts and measurements.</p></div>
            <button class="btn btn-danger" id="deleteAccount">${icon('trash', 16)} Delete account</button>
          </div>
        </article>
      </div>
    </div>`);

  /* ---------------- save profile ---------------- */
  const profileForm = $('#profileForm', el);
  profileForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const alert = $('#profileAlert', el);
    alert.hidden = true;
    const f = profileForm.elements;
    const data = {
      name: f['name'].value, email: f['email'].value, goal: f['goal'].value, fitness_level: f['fitness_level'].value,
      height_cm: f['height_cm'].value, weight_kg: f['weight_kg'].value, weekly_goal: f['weekly_goal'].value, bio: f['bio'].value,
    };
    showFieldErrors(profileForm, {});
    try {
      const res = await withLoading(e.submitter, () => api.users.update(data));
      store.setUser(res.user);           // sidebar + top bar update instantly
      toast('Profile saved');
      render({ el, isCurrent });         // refresh BMI, badges, etc.
    } catch (err) {
      alert.textContent = err.message;
      alert.hidden = false;
      showFieldErrors(profileForm, err.details);
    }
  });

  /* ---------------- change password ---------------- */
  const pwForm = $('#passwordForm', el);
  pwForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = pwForm.elements;
    const errors = {};
    if (!f['currentPassword'].value) errors.currentPassword = 'Enter your current password';
    if (f['newPassword'].value.length < 8) errors.newPassword = 'At least 8 characters';
    if (f['newPassword'].value !== f['confirmPassword'].value) errors.confirmPassword = 'Passwords do not match';
    showFieldErrors(pwForm, errors);
    if (Object.keys(errors).length) return;
    try {
      await withLoading(e.submitter, () => api.users.changePassword({ currentPassword: f['currentPassword'].value, newPassword: f['newPassword'].value }));
      pwForm.reset();
      toast('Password updated', { message: 'Use your new password next time you log in.' });
    } catch (err) {
      showFieldErrors(pwForm, err.details);
      toast('Password not changed', { type: 'error', message: err.message });
    }
  });

  /* ---------------- log out ---------------- */
  $('#logoutBtn2', el).addEventListener('click', async () => {
    if (!(await confirmDialog({ title: 'Log out?', message: 'You will need to sign in again to access your training data.', confirmText: 'Log out' }))) return;
    await api.auth.logout().catch(() => {});
    location.href = '/login.html';
  });

  /* ---------------- delete account ---------------- */
  $('#deleteAccount', el).addEventListener('click', () => {
    const m = openModal({
      title: 'Delete your account?',
      body: html`
        <form id="delForm" class="stack" novalidate>
          <p class="muted">This cannot be undone. All your workouts, custom plans and measurements will be permanently deleted.</p>
          <div class="field"><label for="del-pw">Enter your password to confirm</label><input class="input" type="password" id="del-pw" name="password" autocomplete="current-password" /></div>
        </form>`,
      footer: html`<button class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-danger" id="confirmDelete">Delete forever</button>`,
    });
    $('#confirmDelete', m.el).addEventListener('click', async (ev) => {
      const form = $('#delForm', m.el);
      try {
        await withLoading(ev.currentTarget, () => api.users.deleteAccount(form.elements['password'].value));
        location.href = '/?deleted=1';
      } catch (err) {
        showFieldErrors(form, err.details && Object.keys(err.details).length ? err.details : { password: err.message });
      }
    });
  });
}
