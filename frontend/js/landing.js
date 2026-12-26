/**
 * landing.js – the public home page.
 *  1. The example workout: choosing a lift loads the bar
 *  2. If the visitor is already logged in, show "Open my log"
 */
import { api } from './api.js';
import { render } from './ui.js';
import { barbell, platesText } from './barbell.js';

// 1. Example workout
const rows = document.getElementById('logRows');
function load(button) {
  rows.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
  const kg = Number(button.dataset.kg);
  render(document.getElementById('bar'), barbell(kg));
  document.getElementById('barText').textContent = `${kg} kg is ${platesText(kg)}`;
}
rows.addEventListener('click', (e) => { const button = e.target.closest('button'); if (button) load(button); });
load(rows.querySelector('button'));

// 2. Logged-in visitors get a shortcut to their dashboard.
api.auth.me()
  .then(() => {
    document.querySelector('[data-guest]').hidden = true;
    document.querySelector('[data-member]').hidden = false;
  })
  .catch(() => { /* not logged in – keep the default buttons */ });

document.getElementById('year').textContent = new Date().getFullYear();
