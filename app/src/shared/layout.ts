// Where things are in the garden. Pure maths, shared by the Worker (which answers "which groves are
// near here?") and the browser (which draws them). No DOM, no Workers types.
//
// The garden is made of groves. A grove holds GROVE_SIZE corners around a small clearing. Grove 0 has
// the well in the middle; grove 1, 2, 3 … are added outward, ring by ring, on a honeycomb. A corner's
// `plot` number (given once, at its first approval, and never changed) fixes its grove and its slot in
// that grove, and so its place in the world: nothing here depends on how many corners exist.

export const GROVE_SIZE = 24;
/** Distance between the middles of neighbouring groves, in metres. */
export const GROVE_SPACING = 46;
/** Radius of the round path inside each grove. */
export const RING_R = 10.5;
const OUTER = 18; // slots outside the round path
const OUTER_R = 13.7;
const INNER_R = 7.1;
const SQRT3_2 = Math.sqrt(3) / 2;

// The six honeycomb directions (axial q, r). Direction k points at an angle of k * 60°.
const DIRS: ReadonlyArray<readonly [number, number]> = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];

export interface Cell { q: number; r: number }

/** Grove index → honeycomb cell. Index 0 is the middle; ring k holds 6k groves, indices 3k(k−1)+1 … 3k(k+1). */
export function groveCell(n: number): Cell {
  n = Math.max(0, Math.floor(n));
  if (n === 0) return { q: 0, r: 0 };
  const k = Math.ceil((Math.sqrt(12 * n + 9) - 3) / 6); // the ring this index is in
  let i = n - (3 * k * (k - 1) + 1);
  // Start at the corner in direction 4, then walk the six sides.
  let q = DIRS[4][0] * k;
  let r = DIRS[4][1] * k;
  for (let side = 0; side < 6 && i > 0; side++) {
    const step = Math.min(i, k);
    q += DIRS[side][0] * step;
    r += DIRS[side][1] * step;
    i -= step;
  }
  return { q, r };
}

/** Honeycomb cell → grove index (the inverse of groveCell). */
export function groveIndex(q: number, r: number): number {
  const k = Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
  if (k === 0) return 0;
  let cq = DIRS[4][0] * k;
  let cr = DIRS[4][1] * k;
  let i = 3 * k * (k - 1) + 1;
  for (let side = 0; side < 6; side++) {
    for (let step = 0; step < k; step++) {
      if (cq === q && cr === r) return i;
      cq += DIRS[side][0];
      cr += DIRS[side][1];
      i++;
    }
  }
  return i; // not reached
}

export function cellCenter(q: number, r: number): { x: number; z: number } {
  return { x: GROVE_SPACING * (q + r / 2), z: GROVE_SPACING * SQRT3_2 * r };
}

export function groveCenter(n: number): { x: number; z: number } {
  const c = groveCell(n);
  return cellCenter(c.q, c.r);
}

/** The honeycomb cell a point is in. */
export function cellAt(x: number, z: number): Cell {
  const rf = z / (GROVE_SPACING * SQRT3_2);
  const qf = x / GROVE_SPACING - rf / 2;
  // cube rounding
  const sf = -qf - rf;
  let q = Math.round(qf);
  let r = Math.round(rf);
  const s = Math.round(sf);
  const dq = Math.abs(q - qf);
  const dr = Math.abs(r - rf);
  const ds = Math.abs(s - sf);
  if (dq > dr && dq > ds) q = -r - s;
  else if (dr > ds) r = -q - s;
  return { q, r };
}

/** The six neighbours of a grove, in direction order (k * 60°). */
export function groveNeighbours(n: number): number[] {
  const c = groveCell(n);
  return DIRS.map(([dq, dr]) => groveIndex(c.q + dq, c.r + dr));
}

/**
 * The grove a new grove's path branches from: its oldest neighbour. Every grove except the first has
 * exactly one, so the paths form a tree that grows outward and never has to be re-laid.
 */
export function groveParent(n: number): number {
  if (n <= 0) return -1;
  return Math.min(...groveNeighbours(n));
}

/** Direction (0..5, times 60°) from grove n toward its parent. */
export function parentDirection(n: number): number {
  const nb = groveNeighbours(n);
  let best = 0;
  for (let k = 1; k < 6; k++) if (nb[k] < nb[best]) best = k;
  return best;
}

export const groveOfPlot = (plot: number): number => Math.floor((Math.max(1, plot) - 1) / GROVE_SIZE);
export const slotOfPlot = (plot: number): number => (Math.max(1, plot) - 1) % GROVE_SIZE;
export const grovesFor = (maxPlot: number): number => (maxPlot > 0 ? groveOfPlot(maxPlot) + 1 : 1);

/** A small, stable hash → 0..1. */
export function hash01(a: number, b = 0): number {
  let h = (Math.imul(a | 0, 0x9e3779b1) ^ Math.imul((b | 0) + 0x7f4a7c15, 0x85ebca6b)) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d) >>> 0;
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39) >>> 0;
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

export interface Place {
  grove: number;
  slot: number;
  /** Where in the grove's two rows this slot is (0..17 outside the round path, 18..23 inside it). */
  seat: number;
  /** The lamp's foot. */
  x: number;
  z: number;
  /** Where a visitor stands to look at it (on the round path). */
  vx: number;
  vz: number;
  /** Angle around the grove's middle, radians. */
  angle: number;
}

/**
 * Slots are filled in an order that spreads a half-full grove evenly around its clearing
 * (7 is coprime with 24, so every seat is used exactly once).
 */
export const seatOfSlot = (slot: number): number => (slot * 7) % GROVE_SIZE;

export function seatPlace(grove: number, seat: number): { x: number; z: number; vx: number; vz: number; angle: number } {
  const c = groveCenter(grove);
  const outer = seat < OUTER;
  // Outer seats sit at 10°, 30°, 50° …, which leaves the six honeycomb directions (0°, 60° …) free for paths.
  const base = outer ? (10 + 20 * seat) * (Math.PI / 180) : (30 + 60 * (seat - OUTER)) * (Math.PI / 180);
  const angle = base + (hash01(grove, seat * 3 + 1) - 0.5) * (outer ? 0.04 : 0.16);
  const r = (outer ? OUTER_R : INNER_R) + (hash01(grove, seat * 3 + 2) - 0.5) * 0.9;
  // The visitor stands on the far side of the round path, a few steps back, so the whole corner is in view.
  const rv = outer ? RING_R - 0.75 : RING_R + 0.75;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return { x: c.x + cos * r, z: c.z + sin * r, vx: c.x + cos * rv, vz: c.z + sin * rv, angle };
}

/** Where a corner is, from its plot number alone. */
export function plotPlace(plot: number): Place {
  const grove = groveOfPlot(plot);
  const slot = slotOfPlot(plot);
  const seat = seatOfSlot(slot);
  return { grove, slot, seat, ...seatPlace(grove, seat) };
}

/** Existing groves (index < count) whose middle is within `radius` of a point, nearest first. */
export function grovesNear(x: number, z: number, radius: number, count: number): number[] {
  const out: { n: number; d: number }[] = [];
  const c = cellAt(x, z);
  const reach = Math.ceil(radius / (GROVE_SPACING * SQRT3_2)) + 1;
  for (let dq = -reach; dq <= reach; dq++) {
    for (let dr = Math.max(-reach, -dq - reach); dr <= Math.min(reach, -dq + reach); dr++) {
      const n = groveIndex(c.q + dq, c.r + dr);
      if (n >= count) continue;
      const p = cellCenter(c.q + dq, c.r + dr);
      const d = Math.hypot(p.x - x, p.z - z);
      if (d <= radius) out.push({ n, d });
    }
  }
  out.sort((a, b) => a.d - b.d || a.n - b.n);
  return out.map((o) => o.n);
}

/** 0..4, log-scaled: the soft steps of lamp brightness used everywhere a number must not be shown. */
export const lampLevel = (cranes: number): number => (cranes <= 0 ? 0 : Math.min(4, 1 + Math.floor(Math.log10(cranes))));

/** The twelve plants, in the order their ids are packed for the far view. Append only. */
export const PLANT_IDS = [
  'fern', 'foxglove', 'rowan', 'moss', 'lavender', 'birch',
  'jasmine', 'heather', 'ivy', 'poppy', 'thistle', 'rose',
] as const;

export const STATE_ORDER = ['resting', 'moving', 'at_home'] as const;

/**
 * One character per slot for the far view of a grove: '-' for an empty slot, otherwise a letter that
 * packs the corner's state (3) and lamp level (5).
 */
export function packSlot(state: string, cranes: number): string {
  const s = Math.max(0, (STATE_ORDER as readonly string[]).indexOf(state));
  return String.fromCharCode(97 + s * 5 + lampLevel(cranes));
}
export function unpackSlot(ch: string): { state: (typeof STATE_ORDER)[number]; level: number } | null {
  const v = ch.charCodeAt(0) - 97;
  if (!(v >= 0 && v < 15)) return null;
  return { state: STATE_ORDER[Math.floor(v / 5)], level: v % 5 };
}

/**
 * The four lamps a keeper can choose from. The id is stored in D1 (`corners.lamp`) and is the name of the
 * model in the 3D kit. Append only; display names live in strings.ts.
 */
export const LAMP_IDS = ['lamp_iron', 'lamp_paper', 'lamp_stone', 'lamp_glass'] as const;
export type LampId = (typeof LAMP_IDS)[number];
export const isLamp = (v: unknown): v is LampId => typeof v === 'string' && (LAMP_IDS as readonly string[]).includes(v);

/** The lamp a corner has when its keeper chose none: it follows from the plot number, so it never changes. */
export const lampOf = (plot: number): LampId => LAMP_IDS[Math.floor(hash01(plot, 101) * LAMP_IDS.length)];

/**
 * The lamp a corner shows: the keeper's choice, or the plot's own when there is none (corners planted before
 * keepers could choose, or a value this build does not know).
 */
export const lampFor = (lamp: unknown, plot: number): LampId => (isLamp(lamp) ? lamp : lampOf(plot));

/** One character per slot for the far view: '-' when the keeper chose no lamp, otherwise 'a' + its index in LAMP_IDS. */
export const packLamp = (lamp: unknown): string => (isLamp(lamp) ? String.fromCharCode(97 + LAMP_IDS.indexOf(lamp)) : '-');
export const unpackLamp = (ch: string | undefined): LampId | null => LAMP_IDS[(ch || '-').charCodeAt(0) - 97] ?? null;
