// The twelve plants a keeper can choose from. The id is stored in D1 and shared with the 3D garden
// (src/client/garden.ts builds a low-poly prop for each id). Display names live in strings.ts.

import { Raw, raw } from './util';

import { PLANT_IDS } from '../shared/layout';

export { PLANT_IDS };
export type PlantId = (typeof PLANT_IDS)[number];

export const isPlant = (v: unknown): v is PlantId => typeof v === 'string' && (PLANT_IDS as readonly string[]).includes(v);

export const STATES = ['resting', 'moving', 'at_home'] as const;
export type CornerState = (typeof STATES)[number];
export const isState = (v: unknown): v is CornerState => typeof v === 'string' && (STATES as readonly string[]).includes(v);

const G = '#7fae7a'; // leaf
const D = '#4f7f5a'; // dark leaf
const S = '#8aa37b'; // stem

const stem = (d: string, w = 2) => `<path d="${d}" fill="none" stroke="${S}" stroke-width="${w}" stroke-linecap="round"/>`;
const leaf = (cx: number, cy: number, rx: number, ry: number, rot: number, fill = G) =>
  `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}" transform="rotate(${rot} ${cx} ${cy})"/>`;
const dot = (cx: number, cy: number, r: number, fill: string) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/>`;

const ART: Record<PlantId, string> = {
  fern:
    stem('M24 44 C24 30 22 16 28 6') +
    [0, 1, 2, 3, 4, 5].map((k) => leaf(17 - k * 0.2 + k, 38 - k * 6, 7 - k * 0.8, 2.4, 25, G) + leaf(31 - k * 0.3, 36 - k * 6, 7 - k * 0.8, 2.4, -25, D)).join(''),
  foxglove:
    stem('M24 44 V8') +
    leaf(17, 40, 7, 3, 20, D) + leaf(31, 40, 7, 3, -20, G) +
    [0, 1, 2, 3, 4].map((k) => `<path d="M24 ${10 + k * 6} q${k % 2 ? 9 : -9} 1 ${k % 2 ? 8 : -8} 7 q${k % 2 ? -5 : 5} 1 ${k % 2 ? -8 : 8} -3z" fill="${k % 2 ? '#d58bb8' : '#c377a6'}"/>`).join(''),
  rowan:
    `<path d="M22 44 L23 26 h2 L26 44z" fill="#8c7361"/>` +
    dot(24, 18, 12, D) + dot(16, 22, 7, G) + dot(32, 21, 7, G) +
    [[18, 16], [21, 19], [28, 14], [30, 22], [24, 24], [15, 24]].map(([x, y]) => dot(x, y, 1.8, '#e0564f')).join(''),
  moss:
    `<path d="M6 42 q4 -10 14 -8 q6 -8 14 -2 q8 0 8 10z" fill="#77808f"/>` +
    `<path d="M8 38 q3 -9 12 -7 q5 -7 12 -2 q7 0 8 8 q-16 4 -32 1z" fill="${D}"/>` +
    dot(16, 33, 4, G) + dot(26, 30, 5, G) + dot(34, 34, 3.5, G),
  lavender:
    stem('M24 44 V12') + stem('M24 44 C20 34 16 26 14 16') + stem('M24 44 C28 34 32 26 34 16') +
    [[24, 8], [13, 12], [35, 12]].map(([x, y]) => [0, 1, 2, 3].map((k) => dot(x, y + k * 4, 2.6 - k * 0.2, k % 2 ? '#a58bd6' : '#8f74c7')).join('')).join(''),
  birch:
    `<path d="M22 44 L23 12 h2 L26 44z" fill="#e9e6dc"/>` +
    `<path d="M22.6 36h2.4M23 28h2.6M23 20h2" stroke="#4a4458" stroke-width="1.4"/>` +
    dot(24, 12, 9, '#a9c98a') + dot(16, 17, 6, '#93b97a') + dot(32, 17, 6, '#93b97a') + dot(24, 6, 5, '#b9d49b'),
  jasmine:
    stem('M24 44 C22 34 28 26 22 14') +
    leaf(17, 34, 7, 3.2, 30, D) + leaf(31, 28, 7, 3.2, -30, D) + leaf(16, 20, 6, 3, 20, D) +
    [[28, 16], [20, 26], [30, 36], [22, 10]].map(([x, y]) =>
      [0, 72, 144, 216, 288].map((a) => `<ellipse cx="${x}" cy="${y - 3}" rx="1.5" ry="3" fill="#f6f1e4" transform="rotate(${a} ${x} ${y})"/>`).join('') + dot(x, y, 1.1, '#f2c861'),
    ).join(''),
  heather:
    [[-10, 14], [-4, 9], [0, 7], [5, 10], [10, 15]].map(([dx, top]) => stem(`M24 44 L${24 + dx} ${top}`, 1.6)).join('') +
    [[14, 16], [16, 23], [19, 12], [20, 20], [24, 9], [24, 17], [28, 13], [29, 21], [33, 17], [32, 25], [18, 29], [30, 30], [24, 26]]
      .map(([x, y], k) => dot(x, y, 2.3, k % 2 ? '#c98bc0' : '#a973b4')).join(''),
  ivy:
    stem('M10 44 C14 30 34 34 30 20 C28 12 20 12 18 6') +
    [[13, 36, 0], [24, 32, 40], [32, 24, -30], [26, 15, 20], [18, 9, -10]].map(([x, y, r], k) =>
      `<path d="M${x} ${y - 5} l4 2 l1 4 l-5 4 l-5 -4 l1 -4z" fill="${k % 2 ? G : D}" transform="rotate(${r} ${x} ${y})"/>`,
    ).join(''),
  poppy:
    stem('M24 44 C25 34 22 28 24 20') + leaf(17, 38, 7, 2.6, 25, D) + leaf(30, 34, 6, 2.4, -30, G) +
    dot(18, 15, 7, '#e0564f') + dot(30, 15, 7, '#e0564f') + dot(24, 10, 7, '#ea6a5c') + dot(24, 19, 7, '#cf4a45') + dot(24, 15, 3, '#2b2236'),
  thistle:
    stem('M24 44 V20') +
    `<path d="M24 38 l-10 -4 l6 0 l-5 -5 l9 5z M24 32 l10 -4 l-6 0 l5 -5 l-9 5z" fill="${D}"/>` +
    `<path d="M18 20 q6 6 12 0 l-1 -5 h-10z" fill="${G}"/>` +
    `<path d="M19 15 l-3 -9 l4 6 l1 -8 l3 8 l3 -8 l1 8 l4 -6 l-3 9z" fill="#a58bd6"/>`,
  rose:
    stem('M24 44 C23 36 25 30 24 22') + leaf(17, 36, 6, 3, 25, D) + leaf(31, 32, 6, 3, -25, G) +
    dot(24, 14, 9, '#f6f1e4') + dot(24, 14, 6, '#e9e0cf') + dot(24, 14, 3, '#f6f1e4') +
    `<path d="M18 12 q6 -6 12 0" fill="none" stroke="#d8cdb8" stroke-width="1.2"/>`,
};

/** Decorative icon; always paired with the plant's name in text, so it is hidden from screen readers. */
export function plantIcon(id: string, size = 48): Raw {
  const art = ART[(isPlant(id) ? id : 'fern') as PlantId];
  return raw(
    `<svg class="plant-icon" viewBox="0 0 48 48" width="${size}" height="${size}" aria-hidden="true" focusable="false">${art}</svg>`,
  );
}
