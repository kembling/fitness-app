/**
 * auth-page.js – behaviour for BOTH login.html and register.html.
 * It detects which form is on the page and wires it up.
 *
 * Flow:  user submits → quick browser-side checks → api.auth.login/register
 *        → server sets the httpOnly cookie → redirect to /app.html
 *        If the server rejects, show its message (and per-field errors).
 */
import { api } from './api.js';
import { showFieldErrors, formValues, withLoading, render } from './ui.js';
import { barbell } from './barbell.js';

const alertBox = document.getElementById('formAlert');
const loginForm = document.getElementById('loginForm');
const registerForm = document.getElementById('registerForm');
const params = new URLSearchParams(location.search);

function showAlert(message) {
  alertBox.textContent = message;
  alertBox.hidden = false;
  // restart the shake animation even if the alert was already visible
  alertBox.style.animation = 'none';
  void alertBox.offsetWidth;
  alertBox.style.animation = '';
}
const hideAlert = () => { alertBox.hidden = true; };

/** Where to go after logging in (keeps a deep link like #/workouts/3). */
const nextUrl = () => '/app.html' + (params.get('next') ? `#${params.get('next')}` : '#/dashboard');

// A loaded bar on the green panel
const authBar = document.getElementById('authBar');
if (authBar) render(authBar, barbell(Number(authBar.dataset.kg)));

// ---- Show / hide password -------------------------------------------
document.querySelectorAll('[data-toggle-pw]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const input = btn.previousElementSibling;
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    btn.textContent = show ? 'Hide' : 'Show';
  });
});

// ---- Simple browser-side checks (the server checks again – never trust the client)
function validate(values, isRegister) {
  const errors = {};
  if (isRegister && (!values.name || values.name.trim().length < 2)) errors.name = 'Please enter your name';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(values.email || '')) errors.email = 'Please enter a valid email address';
  if (!values.password) errors.password = 'Password is required';
  else if (isRegister && (values.password.length < 8 || !/[A-Za-z]/.test(values.password) || !/\d/.test(values.password))) {
    errors.password = 'Use 8+ characters with letters and numbers';
  }
  return errors;
}

async function handleSubmit(form, isRegister) {
  hideAlert();
  const values = formValues(form);
  const errors = validate(values, isRegister);
  showFieldErrors(form, errors);
  if (Object.keys(errors).length) return;

  const button = form.querySelector('[type="submit"]');
  try {
    await withLoading(button, () => (isRegister ? api.auth.register(values) : api.auth.login(values)));
    button.textContent = isRegister ? 'Account created' : 'Logged in';
    location.href = isRegister ? '/app.html#/dashboard?welcome=1' : nextUrl();
  } catch (err) {
    showAlert(err.message);
    showFieldErrors(form, err.details);
  }
}

// ---- LOGIN PAGE -------------------------------------------------------
if (loginForm) {
  loginForm.addEventListener('submit', (e) => { e.preventDefault(); handleSubmit(loginForm, false); });

  // One-click demo login
  const demoBtn = document.getElementById('demoBtn');
  const fillDemo = () => {
    loginForm.email.value = 'demo@pulseform.app';
    loginForm.password.value = 'Demo1234';
  };
  demoBtn.addEventListener('click', () => { fillDemo(); handleSubmit(loginForm, false); });
  if (params.get('demo')) fillDemo();

  if (params.get('expired')) {
    const note = document.createElement('div');
    note.className = 'info-banner';
    note.textContent = 'Your session ended. Please log in again.';
    alertBox.before(note);
  }
}

// ---- REGISTER PAGE ----------------------------------------------------
if (registerForm) {
  registerForm.addEventListener('submit', (e) => { e.preventDefault(); handleSubmit(registerForm, true); });

  // Password strength: one point each for length ≥ 8, letters+numbers, mixed case, symbol/length ≥ 12
  const meter = document.getElementById('pwMeter');
  const hint = document.getElementById('pwHint');
  const labels = ['Use 8+ characters with letters and numbers.', 'Weak', 'Okay', 'Strong', 'Excellent'];
  registerForm.password.addEventListener('input', (e) => {
    const pw = e.target.value;
    let score = 0;
    if (pw.length >= 8) score++;
    if (/[A-Za-z]/.test(pw) && /\d/.test(pw)) score++;
    if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
    if (/[^A-Za-z0-9]/.test(pw) || pw.length >= 12) score++;
    if (!pw) score = 0;
    meter.dataset.score = String(score);
    hint.textContent = pw ? `Strength: ${labels[score] || labels[1]}` : labels[0];
  });
}
