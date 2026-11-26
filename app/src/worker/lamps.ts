// The four lamps a keeper can choose from. The id is stored in D1 (`corners.lamp`) and is the name of the
// model in the 3D kit (art/props/pieces_a.py). Display names live in strings.ts.

import { LAMP_IDS, LampId, isLamp, lampFor, lampOf } from '../shared/layout';
import { Raw, raw } from './util';

export { LAMP_IDS, isLamp, lampFor, lampOf };
export type { LampId };

/**
 * What a planting or edit form sent for the lamp: '' (or nothing) means "none chosen", one of LAMP_IDS is a
 * choice, and anything else is not accepted.
 */
export function readLamp(value: unknown): { ok: true; lamp: LampId | null } | { ok: false } {
  if (value === null || value === undefined || value === '') return { ok: true, lamp: null };
  return isLamp(value) ? { ok: true, lamp: value } : { ok: false };
}

/** The lamp a corner shows, or null while that cannot be known (no choice, and no plot yet: it is still waiting). */
export const shownLamp = (c: { lamp: string | null; plot: number | null }): LampId | null =>
  isLamp(c.lamp) ? c.lamp : c.plot ? lampOf(c.plot) : null;

const M = '#a9a4c0'; // metal and stone, light enough to read on the night background
const D = '#6f6a8a'; // their shaded side
const B = '#b9a86a'; // bamboo
const GLOW = '#ffcf7a';
const HOT = '#fff1c9';

const ART: Record<LampId, string> = {
  // a post lantern: finial, roof, glazed cage, post, foot
  lamp_iron:
    `<path d="M24 3 v4" stroke="${M}" stroke-width="2" stroke-linecap="round"/>` +
    `<path d="M15 12 L24 6 L33 12z" fill="${M}"/>` +
    `<path d="M17 13 h14 l-2.5 11 h-9z" fill="${GLOW}"/><path d="M21 14 h6 l-1 8 h-4z" fill="${HOT}"/>` +
    `<path d="M17 13 h14 M24 13 v11 M18.4 19 h11.2" stroke="${D}" stroke-width="1.1" fill="none"/>` +
    `<path d="M19 24 h10 v2 h-10z" fill="${M}"/>` +
    `<path d="M23 26 h2 v15 h-2z" fill="${M}"/><path d="M18 30 h12" stroke="${M}" stroke-width="1.6" stroke-linecap="round"/>` +
    `<path d="M18 44 l2 -4 h8 l2 4z" fill="${D}"/>`,
  // a paper lantern hanging from a bent bamboo pole, with its tassel
  lamp_paper:
    `<path d="M35 45 C36 30 37 12 31 6 C28 3 23 4 21 7" fill="none" stroke="${B}" stroke-width="2.4" stroke-linecap="round"/>` +
    `<path d="M21 7 v5" stroke="${D}" stroke-width="1.2"/>` +
    `<ellipse cx="21" cy="23" rx="9" ry="11" fill="${GLOW}"/><ellipse cx="21" cy="24" rx="5" ry="7" fill="${HOT}"/>` +
    `<path d="M12.6 19 h16.8 M12 23.5 h18 M12.8 28 h16.4" stroke="#b98a4a" stroke-width="1" fill="none"/>` +
    `<path d="M17 12 h8 v2 h-8z M17 33 h8 v2 h-8z" fill="${D}"/>` +
    `<path d="M21 35 v3 l-1.6 6 h3.2 l-1.6 -6" fill="#c0626a" stroke="#c0626a" stroke-width="0.8"/>`,
  // a stone lantern: cap with upswept corners, lit window, pillar, base
  lamp_stone:
    `<path d="M24 5 q3 3 0 6 q-3 -3 0 -6z" fill="${M}"/>` +
    `<path d="M8 17 q8 -2 16 -7 q8 5 16 7 l-3 3 h-26z" fill="${M}"/>` +
    `<path d="M16 20 h16 v9 h-16z" fill="${D}"/><path d="M19.5 21.5 h9 v6 h-9z" fill="${GLOW}"/>` +
    `<path d="M24 21.5 v6 M19.5 24.5 h9" stroke="${D}" stroke-width="1"/>` +
    `<path d="M13 29 h22 v3 h-22z" fill="${M}"/><path d="M20 32 h8 v9 h-8z" fill="${D}"/>` +
    `<path d="M12 45 l3 -4 h18 l3 4z" fill="${M}"/>`,
  // a glass jar hanging from a shepherd's crook
  lamp_glass:
    `<path d="M33 45 V14 C33 6 22 6 22 13 v3" fill="none" stroke="${M}" stroke-width="2.2" stroke-linecap="round"/>` +
    `<path d="M33 40 h5 v5" fill="none" stroke="${M}" stroke-width="1.8" stroke-linecap="round"/>` +
    `<path d="M17 21 q5 -7 10 0" fill="none" stroke="${D}" stroke-width="1.3"/>` +
    `<path d="M17.5 20 h9 v3 h-9z" fill="${D}"/>` +
    `<path d="M16 23 h12 q1.5 1 1.5 3 v9 q0 3 -3 3 h-9 q-3 0 -3 -3 v-9 q0 -2 1.5 -3z" fill="${GLOW}"/>` +
    `<path d="M19.5 26 h5 q1 0 1 1.5 v6 q0 1.5 -1.5 1.5 h-4 q-1.5 0 -1.5 -1.5 v-6 q0 -1.5 1 -1.5z" fill="${HOT}"/>` +
    `<path d="M14.6 30 h14.8" stroke="${D}" stroke-width="1.2"/>`,
};

/** Decorative icon; always paired with the lamp's name in text, so it is hidden from screen readers. */
export function lampIcon(id: string, size = 48): Raw {
  const art = ART[isLamp(id) ? id : 'lamp_iron'];
  return raw(
    `<svg class="lamp-icon" viewBox="0 0 48 48" width="${size}" height="${size}" aria-hidden="true" focusable="false">${art}</svg>`,
  );
}
