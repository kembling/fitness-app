/**
 * charts.js – lightweight charts with zero libraries.
 * Each function returns an html`` template that views drop into the page.
 * Animations (bars growing, line drawing) are done in CSS – see app.css §4.
 *
 *   barChart([{ label: 'Mon', value: 45, tip: '45 min', highlight: true }, …])
 *   ring(75)                                    → circular progress, 75 %
 *   lineChart([{ label: '2026-01-02', value: 80.4 }, …], { unit: 'kg' })
 *   donut([{ label: 'Legs', value: 24, color: '#b07cff' }, …])
 */
import { html, formatNumber } from './ui.js';

/* ---------------------------------------------------------------- BAR */
export function barChart(items) {
  const max = Math.max(...items.map((d) => d.value), 1);
  return html`
    <div class="bar-chart" style="--n:${items.length}" role="img"
         aria-label="${items.map((d) => `${d.label}: ${d.tip ?? d.value}`).join(', ')}">
      ${items.map((d, i) => html`
        <div class="bar-col">
          <div class="bar-track">
            <div class="bar ${d.value > 0 ? 'has-value' : ''} ${d.highlight ? 'today' : ''}"
                 style="--h:${Math.max((d.value / max) * 100, 3)}%; --i:${i}">
              ${d.value > 0 ? html`<span class="bar-tip">${d.tip ?? d.value}</span>` : ''}
            </div>
          </div>
          <span class="bar-label ${d.highlight ? 'today' : ''}">${d.label}</span>
        </div>`)}
    </div>`;
}

/* --------------------------------------------------------------- RING */
export function ring(percent, { size = 58, stroke = 6, label } = {}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;                       // circumference
  const p = Math.max(0, Math.min(percent, 100));
  return html`
    <div class="ring-wrap" style="width:${size}px;height:${size}px">
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
        <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--surface-3)" stroke-width="${stroke}"/>
        <circle class="ring-fg" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--accent)"
                stroke-width="${stroke}" stroke-linecap="round"
                stroke-dasharray="${c}" stroke-dashoffset="${c}" data-target="${c * (1 - p / 100)}"/>
      </svg>
      <span class="ring-label">${label ?? `${Math.round(p)}%`}</span>
    </div>`;
}

/** Rings start empty; call this after rendering to animate them to their value. */
export function animateRings(root) {
  requestAnimationFrame(() => requestAnimationFrame(() => {
    root.querySelectorAll('.ring-fg').forEach((c) => { c.style.strokeDashoffset = c.dataset.target; });
  }));
}

/* --------------------------------------------------------------- LINE */
export function lineChart(points, { width = 640, height = 230, unit = '', formatLabel = (l) => l } = {}) {
  if (points.length < 2) {
    return html`<p class="muted" style="padding:30px 0;text-align:center">Add at least two entries to see your trend.</p>`;
  }
  const pad = { top: 16, right: 12, bottom: 28, left: 40 };
  const values = points.map((p) => p.value);
  let min = Math.min(...values), max = Math.max(...values);
  const spread = Math.max(max - min, 1);
  min -= spread * 0.2; max += spread * 0.2;        // breathing room above/below

  const x = (i) => pad.left + (i / (points.length - 1)) * (width - pad.left - pad.right);
  const y = (v) => pad.top + (1 - (v - min) / (max - min)) * (height - pad.top - pad.bottom);

  const coords = points.map((p, i) => [x(i), y(p.value)]);
  const line = coords.map(([cx, cy], i) => `${i ? 'L' : 'M'}${cx.toFixed(1)},${cy.toFixed(1)}`).join(' ');
  const area = `${line} L${x(points.length - 1)},${height - pad.bottom} L${pad.left},${height - pad.bottom} Z`;
  // total line length – used by the CSS "draw" animation (stroke-dashoffset trick)
  const length = coords.reduce((sum, [cx, cy], i) => (i ? sum + Math.hypot(cx - coords[i - 1][0], cy - coords[i - 1][1]) : 0), 0);

  const ticks = [0, 0.5, 1].map((t) => min + (max - min) * t);
  const labelIdx = [...new Set([0, Math.floor((points.length - 1) / 2), points.length - 1])];

  return html`
    <div class="line-chart">
      <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Trend from ${points[0].value}${unit} to ${points[points.length - 1].value}${unit}">
        <defs>
          <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#d4ff3a" stop-opacity=".28"/><stop offset="1" stop-color="#d4ff3a" stop-opacity="0"/>
          </linearGradient>
        </defs>
        ${ticks.map((t) => html`
          <line class="grid-line" x1="${pad.left}" x2="${width - pad.right}" y1="${y(t)}" y2="${y(t)}"/>
          <text class="axis-label" x="${pad.left - 8}" y="${y(t) + 4}" text-anchor="end">${formatNumber(t, 1)}</text>`)}
        <path class="area" d="${area}"/>
        <path class="line" d="${line}" style="--len:${Math.ceil(length)}"/>
        ${coords.map(([cx, cy], i) => html`<circle class="dot" cx="${cx}" cy="${cy}" r="${i === coords.length - 1 ? 5 : 3}"><title>${formatLabel(points[i].label)}: ${points[i].value}${unit}</title></circle>`)}
        ${labelIdx.map((i) => html`<text class="axis-label" x="${x(i)}" y="${height - 6}" text-anchor="${i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle'}">${formatLabel(points[i].label)}</text>`)}
      </svg>
    </div>`;
}

/* -------------------------------------------------------------- DONUT */
export function donut(segments, { size = 170, stroke = 18, centerLabel = 'total' } = {}) {
  const total = segments.reduce((s, d) => s + d.value, 0);
  if (!total) return html`<p class="muted">No data yet – log a workout with exercises to see your muscle balance.</p>`;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  let offset = 0;
  const gap = segments.length > 1 ? 3 : 0; // small gap between slices

  const arcs = segments.map((d, i) => {
    const len = (d.value / total) * c;
    const arc = html`<circle class="seg" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${d.color}"
      stroke-width="${stroke}" stroke-dasharray="${Math.max(len - gap, 0.5)} ${c}" stroke-dashoffset="${-offset}"
      style="animation-delay:${i * 80}ms"><title>${d.label}: ${d.value}</title></circle>`;
    offset += len;
    return arc;
  });

  return html`
    <div class="donut-wrap">
      <div class="donut">
        <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${arcs}</svg>
        <div class="donut-center"><strong>${formatNumber(total)}</strong><span>${centerLabel}</span></div>
      </div>
      <ul class="legend">
        ${segments.map((d) => html`<li><span class="cat-dot" style="background:${d.color}"></span>${d.label}
          <b>${Math.round((d.value / total) * 100)}%</b></li>`)}
      </ul>
    </div>`;
}
