/**
 * barbell.js – works out which plates go on a 20 kg bar and draws them.
 * Colours follow competition plates: 25 red, 20 blue, 15 yellow, 10 green, 5 white.
 *
 *   platesFor(100)    → [25, 15]   (per side)
 *   barbell(100)      → html`` template with the loaded bar
 *   platesText(100)   → "25 + 15 on each side"
 */
import { html } from './ui.js';

const BAR_KG = 20;
const PLATES = [
  { kg: 25, color: '#c5282f', height: 176, width: 24 },
  { kg: 20, color: '#1f56a6', height: 176, width: 21 },
  { kg: 15, color: '#efb21a', height: 156, width: 18 },
  { kg: 10, color: '#1f7a4a', height: 130, width: 16 },
  { kg: 5, color: '#ffffff', height: 98, width: 12 },
  { kg: 2.5, color: '#26332c', height: 78, width: 9 },
  { kg: 1.25, color: '#98a49d', height: 62, width: 7 },
];

/** Plates for ONE side, heaviest first. Weights between plate sizes round down. */
export function platesFor(totalKg) {
  let left = (totalKg - BAR_KG) / 2;
  const out = [];
  for (const { kg } of PLATES) while (left >= kg) { out.push(kg); left -= kg; }
  return out;
}

export function platesText(totalKg) {
  const plates = platesFor(totalKg);
  return plates.length ? `${plates.join(' + ')} on each side` : 'just the bar';
}

export function barbell(totalKg) {
  const cy = 100;
  let offset = 0;
  const drawn = platesFor(totalKg).map((kg) => {
    const p = PLATES.find((x) => x.kg === kg);
    const at = offset;
    offset += p.width + 2;
    const plate = (x) => html`<rect x="${x}" y="${cy - p.height / 2}" width="${p.width}" height="${p.height}" rx="3" fill="${p.color}" stroke="#16241d" stroke-width="1.5"/>`;
    return html`${plate(208 - at - p.width)}${plate(432 + at)}`;
  });
  return html`
    <svg class="barbell" viewBox="0 0 640 200" role="img" aria-label="Barbell loaded to ${totalKg} kg: ${platesText(totalKg)}">
      <rect x="20" y="93" width="190" height="14" rx="3" fill="#b4beb8"/><rect x="430" y="93" width="190" height="14" rx="3" fill="#b4beb8"/>
      <rect x="210" y="96" width="220" height="8" fill="#8b9790"/>
      <rect x="210" y="86" width="9" height="28" rx="2" fill="#5f6b65"/><rect x="421" y="86" width="9" height="28" rx="2" fill="#5f6b65"/>
      ${drawn}
    </svg>`;
}
