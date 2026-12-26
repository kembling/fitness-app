/**
 * landing.js – small enhancements for the public home page.
 *  1. Solid nav bar after scrolling
 *  2. Mobile menu toggle
 *  3. Fade-in sections as they scroll into view
 *  4. If the visitor is already logged in, show "Open dashboard"
 */
import { api } from './api.js';

// 1. Nav background on scroll
const nav = document.getElementById('siteNav');
const onScroll = () => nav.classList.toggle('scrolled', window.scrollY > 10);
window.addEventListener('scroll', onScroll, { passive: true });
onScroll();

// 2. Mobile menu
const toggle = document.getElementById('navToggle');
const links = document.getElementById('navLinks');
toggle.addEventListener('click', () => {
  const open = links.classList.toggle('open');
  toggle.setAttribute('aria-expanded', String(open));
});
links.addEventListener('click', (e) => {
  if (e.target.closest('a')) { links.classList.remove('open'); toggle.setAttribute('aria-expanded', 'false'); }
});

// 3. Reveal on scroll – IntersectionObserver fires when an element becomes visible.
const observer = new IntersectionObserver((entries) => {
  entries.forEach((entry, i) => {
    if (!entry.isIntersecting) return;
    // small stagger so cards in the same row appear one after another
    setTimeout(() => entry.target.classList.add('visible'), i * 80);
    observer.unobserve(entry.target);
  });
}, { threshold: 0.12 });
document.querySelectorAll('.reveal').forEach((el) => observer.observe(el));

// 4. Logged-in visitors get a shortcut to their dashboard.
api.auth.me()
  .then(() => {
    document.querySelector('[data-guest]').hidden = true;
    document.querySelector('[data-member]').hidden = false;
  })
  .catch(() => { /* not logged in – keep the default buttons */ });

document.getElementById('year').textContent = new Date().getFullYear();
