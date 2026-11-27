// Builds one grove: its clearing, round path, link path, corners, the woods around it. Everything that
// does not move is baked into one mesh (plus one for gravel, one for glowing glass, one for pools of
// light), so a grove costs four or five draw calls however many corners it holds.

import {
  BufferAttribute, BufferGeometry, CircleGeometry, Color, DynamicDrawUsage, Group, Matrix4, Mesh, Quaternion, Vector3,
} from 'three';
import {
  GROVE_SIZE, GROVE_SPACING, LAMP_IDS, RING_R, cellAt, groveCell, groveCenter, groveIndex, groveNeighbours, groveParent, hash01, lampFor, lampOf,
  parentDirection, plotPlace,
} from '../shared/layout';
import { FingerWords, fingerYaw } from './garden-fingers';
import { Builder, Glow, Kit, Piece } from './garden-kit';
import { Materials, TINT, Textures, makeWater, rng } from './garden-world';

export interface CornerData {
  slug: string;
  name: string;
  state: 'resting' | 'moving' | 'at_home';
  plant: string;
  plot: number;
  cranes: number;
  recent: boolean;
  /** The lamp its keeper chose, or null / absent when they chose none (then it follows from the plot). */
  lamp?: string | null;
}

export interface Placed extends CornerData {
  grove: number;
  x: number; z: number; // lamp foot
  vx: number; vz: number; // where a visitor stands
  lightY: number;
  perch: Vector3;
  b: number; // 0..1 brightness
  bump: number;
  pulse: number;
  chunk: Chunk | null;
  glassPiece: Piece | null;
  glassStart: number;
  poolAt: number;
  /** The painted face of its name board, in the world: bottom-left, bottom-right, top-right, top-left. */
  sign: Float32Array | null;
  /** How strongly its lamp lights that board, 0..1. */
  signLight: number;
}

export interface Chunk {
  n: number;
  lod: 0 | 1;
  group: Group;
  placed: Placed[];
  glass: Mesh | null;
  pool: Mesh | null;
  water: Mesh | null;
  triangles: number;
  feature: Feature;
}

export type Feature = 'well' | 'pond' | 'tree' | 'stones' | 'woods';

/** Keepers choose their lamp (round 4); a corner whose keeper chose none keeps the one that follows from its plot number. */
export const LAMPS = LAMP_IDS;
export { lampFor, lampOf };
export const MARKERS = ['marker_stone', 'marker_post', 'marker_bench', 'marker_books'] as const;
/** Until keepers can choose it, a corner's marker follows from its plot number, so it never changes. */
export const markerOf = (plot: number): string => MARKERS[Math.floor(hash01(plot, 202) * MARKERS.length)];

/**
 * The four corners of a board's painted face (bottom-left, bottom-right, top-right, top-left), from the
 * piece's own numbers (s0x … s3z, see art/props/pieces_c.py) and where the piece stands.
 */
export function signFace(extras: Record<string, number>, m: Matrix4): Float32Array | null {
  if (typeof extras.s0x !== 'number') return null;
  const out = new Float32Array(12);
  for (let i = 0; i < 4; i++) {
    _p.set(extras[`s${i}x`], extras[`s${i}y`], extras[`s${i}z`]).applyMatrix4(m);
    out[i * 3] = _p.x;
    out[i * 3 + 1] = _p.y;
    out[i * 3 + 2] = _p.z;
  }
  return out;
}

export const featureOf = (n: number, count: number): Feature =>
  n >= count ? 'woods' : n === 0 ? 'well' : n % 4 === 1 ? 'pond' : n % 4 === 3 ? 'stones' : 'tree';
export const FEATURE_R: Record<Feature, number> = { well: 3.7, pond: 5.0, tree: 3.3, stones: 3.0, woods: 0 };
export const POND_R = 4.05;

/** 0..1, log-scaled: one paper crane already makes the lamp glow; a thousand make it glow a little longer into the night. */
export const glowOf = (cranes: number): number => Math.min(1, Math.log10(cranes + 1) / 3);

const DEG = Math.PI / 180;
const _q = new Quaternion();
const _p = new Vector3();
const _s = new Vector3();
const _up = new Vector3(0, 1, 0);
const _m = new Matrix4();
function at(x: number, y: number, z: number, yaw = 0, s = 1): Matrix4 {
  return _m.compose(_p.set(x, y, z), _q.setFromAxisAngle(_up, yaw), _s.set(s, s, s));
}

// ---------- which directions carry a path ----------

/** Honeycomb directions (0..5) in which grove n has a path to a neighbour, given how far the garden has grown. */
export function linkDirs(n: number, count: number): number[] {
  if (n >= count) return [];
  const out: number[] = [];
  const nb = groveNeighbours(n);
  const pd = n > 0 ? parentDirection(n) : -1;
  for (let k = 0; k < 6; k++) {
    if (k === pd) out.push(k);
    else if (nb[k] > n && nb[k] < count && groveParent(nb[k]) === n) out.push(k);
  }
  return out;
}

// ---------- the woods ----------

export interface TreeSpot { x: number; z: number; kind: number; s: number; yaw: number }
export const TREES = ['tree_pine_a', 'tree_pine_b', 'tree_broad_a', 'tree_birch'] as const;

/** The trees of one honeycomb cell: a ring of woods around a grove, or solid woods where no grove is yet. */
export function cellTrees(n: number, count: number): TreeSpot[] {
  const cell = groveCell(n);
  const c = groveCenter(n);
  const exists = n < count;
  const R = rng(n * 7919 + 13);
  const want = exists ? 30 : 46;
  const inner = exists ? 17.6 : 0;
  const links = linkDirs(n, count).map((k) => k * 60 * DEG);
  // A grove that does not exist yet still leaves room for the path that reaches into it from an existing neighbour.
  if (!exists) {
    const nb = groveNeighbours(n);
    for (let k = 0; k < 6; k++) if (nb[k] < count) links.push(k * 60 * DEG);
  }
  const out: TreeSpot[] = [];
  for (let tries = 0; tries < want * 14 && out.length < want; tries++) {
    const a = R() * Math.PI * 2;
    const r = Math.sqrt(inner * inner + R() * (27 * 27 - inner * inner));
    const x = c.x + Math.cos(a) * r;
    const z = c.z + Math.sin(a) * r;
    const kindRoll = R();
    const s = 0.82 + R() * 0.5;
    const yaw = R() * Math.PI * 2;
    const got = cellAt(x, z);
    if (got.q !== cell.q || got.r !== cell.r) continue;
    let clear = true;
    for (const th of links) {
      // distance from the ray leaving the middle in direction th
      const along = (x - c.x) * Math.cos(th) + (z - c.z) * Math.sin(th);
      const across = Math.abs(-(x - c.x) * Math.sin(th) + (z - c.z) * Math.cos(th));
      if (along > 0 && across < (exists ? 3.6 : 4.6)) { clear = false; break; }
    }
    if (!clear) continue;
    for (const t of out) if ((t.x - x) ** 2 + (t.z - z) ** 2 < 3.1 * 3.1) { clear = false; break; }
    if (!clear) continue;
    out.push({ x, z, kind: kindRoll < 0.42 ? 0 : kindRoll < 0.6 ? 1 : kindRoll < 0.84 ? 2 : 3, s, yaw });
  }
  return out;
}

// ---------- gravel ----------

class Gravel {
  pos: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  idx: number[] = [];
  private R = rng(5);
  private vert(x: number, z: number, a: number, shade: number): number {
    this.pos.push(x, 0.03, z);
    this.uv.push(x / 2.4, z / 2.4);
    this.col.push(shade, shade, shade, a);
    return this.pos.length / 3 - 1;
  }
  /** A ribbon along some points, feathered at both edges. */
  strip(pts: { x: number; z: number }[], hw: number, closed = false): void {
    const n = pts.length;
    let prev: number[] | null = null;
    let first: number[] | null = null;
    for (let i = 0; i < n; i++) {
      const a = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)];
      const b = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
      let tx = b.x - a.x;
      let tz = b.z - a.z;
      const l = Math.hypot(tx, tz) || 1;
      tx /= l;
      tz /= l;
      const nx = tz;
      const nz = -tx;
      const w = hw * (0.94 + this.R() * 0.14);
      const f = 0.3;
      const p = pts[i];
      const sh = () => 0.86 + this.R() * 0.2;
      const row = [
        this.vert(p.x + nx * (w + f), p.z + nz * (w + f), 0, 0.8),
        this.vert(p.x + nx * w, p.z + nz * w, 1, sh() * 0.92),
        this.vert(p.x, p.z, 1, sh()),
        this.vert(p.x - nx * w, p.z - nz * w, 1, sh() * 0.92),
        this.vert(p.x - nx * (w + f), p.z - nz * (w + f), 0, 0.8),
      ];
      if (prev) this.band(prev, row);
      else first = row;
      prev = row;
    }
    if (closed && prev && first) this.band(prev, first);
  }
  private band(a: number[], b: number[]): void {
    for (let k = 0; k < a.length - 1; k++) this.idx.push(a[k], a[k + 1], b[k], a[k + 1], b[k + 1], b[k]);
  }
  disc(cx: number, cz: number, r: number, seg = 28): void {
    const c = this.vert(cx, cz, 1, 0.96);
    let prev: number[] | null = null;
    let first: number[] | null = null;
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const rr = r * (0.96 + this.R() * 0.08);
      const row = [
        this.vert(cx + Math.cos(a) * rr * 0.55, cz + Math.sin(a) * rr * 0.55, 1, 0.88 + this.R() * 0.18),
        this.vert(cx + Math.cos(a) * rr, cz + Math.sin(a) * rr, 1, 0.82 + this.R() * 0.12),
        this.vert(cx + Math.cos(a) * (rr + 0.45), cz + Math.sin(a) * (rr + 0.45), 0, 0.8),
      ];
      if (prev) {
        this.idx.push(c, row[0], prev[0]);
        this.band(row, prev);
      } else first = row;
      prev = row;
    }
    if (prev && first) {
      this.idx.push(c, first[0], prev[0]);
      this.band(first, prev);
    }
  }
  build(): BufferGeometry | null {
    if (!this.idx.length) return null;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 4));
    const nrm = new Float32Array(this.pos.length);
    for (let i = 1; i < nrm.length; i += 3) nrm[i] = 1;
    g.setAttribute('normal', new BufferAttribute(nrm, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

// ---------- pools of lamplight ----------

class Pools {
  pos: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  idx: number[] = [];
  add(x: number, z: number, r: number, c: Color, k: number): number {
    const i = this.pos.length / 3;
    this.pos.push(x - r, 0.05, z - r, x + r, 0.05, z - r, x + r, 0.05, z + r, x - r, 0.05, z + r);
    this.uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    for (let v = 0; v < 4; v++) this.col.push(c.r * k, c.g * k, c.b * k);
    this.idx.push(i, i + 2, i + 1, i, i + 3, i + 2);
    return i;
  }
  build(): BufferGeometry | null {
    if (!this.idx.length) return null;
    const g = new BufferGeometry();
    const p = new BufferAttribute(new Float32Array(this.pos), 3);
    const c = new BufferAttribute(new Float32Array(this.col), 3);
    p.setUsage(DynamicDrawUsage);
    c.setUsage(DynamicDrawUsage);
    g.setAttribute('position', p);
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute('color', c);
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

// ---------- a grove ----------

export interface BuildCtx { kit: Kit; mats: Materials; tex: Textures; count: number; mirror: number }

const TREE_PLANTS = new Set(['rowan', 'birch']);
const _tint = new Color();

export function buildChunk(ctx: BuildCtx, n: number, corners: CornerData[], lod: 0 | 1): Chunk {
  const { kit } = ctx;
  const piece = (name: string, detail = true): Piece => (lod === 1 || !detail ? kit.get(name + '_lod1') : undefined) || kit.get(name)!;
  const c = groveCenter(n);
  const feature = featureOf(n, ctx.count);
  const R = rng(n * 104729 + 7);
  const B = new Builder(lod === 0 ? 70000 : 30000, lod === 0 ? 200000 : 90000);
  const G = new Builder(2048, 6144); // glass
  const gravel = new Gravel();
  const pools = new Pools();
  const fingers = new FingerWords();
  const group = new Group();
  const placed: Placed[] = [];
  let water: Mesh | null = null;
  const edgeStones = ['edge_stone_a', 'edge_stone_b', 'edge_stone_c'].map((k) => kit.get(k)!);
  const tufts = ['grass_tuft_a', 'grass_tuft_b', 'grass_tuft_c'].map((k) => kit.get(k)!);
  /** Edging stones: a little darker and warmer than the kit's cool grey, so they sit in the grass instead of shining out of it. */
  const stone = (): [number, number, number] => {
    const v = 0.62 + R() * 0.3;
    return [v, v * 0.95, v * 0.86];
  };
  const shade = (lo = 0.86, hi = 1.1): [number, number, number] => {
    const v = lo + R() * (hi - lo);
    return [v, v * (0.97 + R() * 0.06), v];
  };

  // Woods first: they are there whether or not a grove is.
  for (const t of cellTrees(n, ctx.count)) {
    B.add(piece(TREES[t.kind]), at(t.x, 0, t.z, t.yaw, t.s), shade(0.8, 1.05));
    if (lod === 0 && R() < 0.5) {
      const a = R() * 6.28;
      B.add(kit.get(R() < 0.6 ? 'fern_small' : 'bush_a')!, at(t.x + Math.cos(a) * 1.3, 0, t.z + Math.sin(a) * 1.3, R() * 6.28, 0.9 + R() * 0.9), shade(0.75, 1));
    }
  }
  {
    const bushes = feature === 'woods' ? 10 : 7;
    for (let i = 0; i < bushes; i++) {
      const a = R() * Math.PI * 2;
      const r = feature === 'woods' ? R() * 24 : 17.2 + R() * 4;
      B.add(kit.get(i % 2 ? 'bush_a' : 'bush_b')!, at(c.x + Math.cos(a) * r, 0, c.z + Math.sin(a) * r, R() * 6.28, 0.9 + R() * 0.8), shade(0.78, 1.02));
    }
  }

  if (feature !== 'woods') {
    const links = linkDirs(n, ctx.count);
    const linkAngles = links.map((k) => k * 60 * DEG);
    const spokes = [0, 120 * DEG, 240 * DEG];
    const fr = FEATURE_R[feature];

    /** Edging stones along a line of points, on one side, skipping stretches so it reads as laid by hand. */
    const edging = (pts: { x: number; z: number }[], side: number, off: number, skip: (i: number, p: { x: number; z: number }) => boolean): void => {
      let run = 0;
      for (let i = 0; i < pts.length; i++) {
        if (run <= 0 && R() < 0.2) run = -Math.floor(1 + R() * 3); // a gap
        if (run < 0) { run++; continue; }
        const a = pts[Math.max(0, i - 1)];
        const b = pts[Math.min(pts.length - 1, i + 1)];
        const tx = b.x - a.x;
        const tz = b.z - a.z;
        const l = Math.hypot(tx, tz) || 1;
        const p = pts[i];
        if (skip(i, p) || (lod === 1 && i % 2)) continue;
        const o = off + (R() - 0.5) * 0.14;
        B.add(edgeStones[Math.floor(R() * 3)], at(p.x + (tz / l) * o * side, -0.04, p.z - (tx / l) * o * side, Math.atan2(tx, tz) + (R() - 0.5) * 0.8, 0.8 + R() * 0.45), stone());
      }
    };
    const nearAngle = (a: number, list: number[], tol: number): boolean => {
      for (const th of list) {
        let d = Math.abs(a - th) % (Math.PI * 2);
        if (d > Math.PI) d = Math.PI * 2 - d;
        if (d < tol) return true;
      }
      return false;
    };

    // The round path.
    const ring: { x: number; z: number; a: number }[] = [];
    const ringSeg = 132;
    for (let i = 0; i < ringSeg; i++) {
      const a = (i / ringSeg) * Math.PI * 2;
      const r = RING_R + 0.28 * Math.sin(a * 3 + n * 1.7) + 0.14 * Math.sin(a * 7 + n);
      ring.push({ x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r, a });
    }
    gravel.strip(ring.filter((_, i) => i % 2 === 0), 1.02, true);
    edging(ring, 1, 1.2, (i) => nearAngle(ring[i].a, linkAngles, 0.16)); // outside
    edging(ring, -1, 1.2, (i) => nearAngle(ring[i].a, spokes, 0.19)); // inside

    // Spokes from the middle to the round path.
    for (const th of spokes) {
      const pts: { x: number; z: number }[] = [];
      const steps = 14;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const r = fr + (RING_R - fr) * t;
        const bend = Math.sin(t * Math.PI) * 0.55 * (th > 2 ? -1 : 1);
        pts.push({ x: c.x + Math.cos(th) * r - Math.sin(th) * bend, z: c.z + Math.sin(th) * r + Math.cos(th) * bend });
      }
      gravel.strip(pts, 0.72);
      if (lod === 0) {
        edging(pts, 1, 0.9, (i) => i < 1 || i > steps - 3);
        edging(pts, -1, 0.9, (i) => i < 1 || i > steps - 3);
      }
    }

    // The path to the grove this one branched from. (The child lays it, so it appears with the child.)
    if (n > 0) {
      const th = parentDirection(n) * 60 * DEG;
      const len = GROVE_SPACING - RING_R * 2;
      const pts: { x: number; z: number }[] = [];
      const steps = 30;
      const wob = (hash01(n, 5) > 0.5 ? 1 : -1) * (1.2 + hash01(n, 6) * 1.2);
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const r = RING_R + len * t;
        const bend = Math.sin(t * Math.PI * 2) * wob;
        pts.push({ x: c.x + Math.cos(th) * r - Math.sin(th) * bend, z: c.z + Math.sin(th) * r + Math.cos(th) * bend });
      }
      gravel.strip(pts, 0.9);
      const fine: { x: number; z: number }[] = [];
      for (let i = 0; i < pts.length - 1; i++) {
        fine.push(pts[i], { x: (pts[i].x + pts[i + 1].x) / 2, z: (pts[i].z + pts[i + 1].z) / 2 });
      }
      edging(fine, 1, 1.08, (i) => i < 3 || i > fine.length - 4);
      edging(fine, -1, 1.08, (i) => i < 3 || i > fine.length - 4);
      if (lod === 0) {
        // A little life along the way.
        for (let i = 4; i < pts.length - 4; i += 3) {
          const side = R() < 0.5 ? 1 : -1;
          const o = 1.6 + R() * 1.4;
          const tx = pts[i + 1].x - pts[i].x;
          const tz = pts[i + 1].z - pts[i].z;
          const l = Math.hypot(tx, tz) || 1;
          const x = pts[i].x + (tz / l) * o * side;
          const z = pts[i].z - (tx / l) * o * side;
          const roll = R();
          const name = roll < 0.4 ? 'fern_small' : roll < 0.62 ? 'flower_small_a' : roll < 0.8 ? 'flower_small_b' : roll < 0.9 ? 'mushrooms' : 'rock_a';
          B.add(kit.get(name)!, at(x, 0, z, R() * 6.28, 0.9 + R() * 0.7), shade());
        }
      }
    }

    // The middle of the clearing.
    if (feature === 'well') {
      gravel.disc(c.x, c.z, fr);
      B.add(piece('well'), at(c.x, 0, c.z, 0.5, 1));
      for (let i = 0; i < 26; i++) {
        const a = (i / 26) * Math.PI * 2;
        if (nearAngle(a, spokes, 0.26) || R() < 0.12) continue;
        B.add(edgeStones[i % 3], at(c.x + Math.cos(a) * (fr + 0.22), -0.015, c.z + Math.sin(a) * (fr + 0.22), -a + (R() - 0.5), 0.9 + R() * 0.5), stone());
      }
      {
        // The finger-post: turned so its arms follow the paths out, lettered with what lies each way (garden-fingers.ts).
        const sp = kit.get('signpost')!;
        const fm = at(c.x + Math.cos(0.62) * (fr + 0.7), 0, c.z + Math.sin(0.62) * (fr + 0.7), fingerYaw(sp, n, links), 1).clone();
        B.add(piece('signpost'), fm);
        fingers.add(sp, fm, n, ctx.count, featureOf);
      }
      B.add(kit.get('rock_b')!, at(c.x + Math.cos(2.9) * (fr + 0.9), 0, c.z + Math.sin(2.9) * (fr + 0.9), 1, 1), shade());
      B.add(kit.get('fern_small')!, at(c.x + Math.cos(2.7) * (fr + 1.5), 0, c.z + Math.sin(2.7) * (fr + 1.5), 1, 1.6), shade());
    } else if (feature === 'pond') {
      B.add(kit.get('pond_rim')!, at(c.x, 0.01, c.z, n * 0.7, 1), shade(0.95, 1.1));
      const geo = new CircleGeometry(POND_R + 0.25, 40).rotateX(-Math.PI / 2);
      water = makeWater(geo, ctx.tex, lod === 0 && ctx.mirror > 0, ctx.mirror || 256);
      water.position.set(c.x, 0.045, c.z);
      group.add(water);
      for (let i = 0; i < 9; i++) {
        const a = R() * 6.28;
        const r = 0.8 + R() * 2.7;
        B.add(kit.get(i % 4 === 0 ? 'lily_flower' : 'lily_pad')!, at(c.x + Math.cos(a) * r, 0.05, c.z + Math.sin(a) * r, R() * 6.28, 0.8 + R() * 0.6), shade(0.9, 1.15));
      }
      for (let i = 0; i < 7; i++) {
        const a = 0.6 + i * 0.9 + R() * 0.3;
        if (nearAngle(a % 6.283, spokes, 0.3)) continue;
        B.add(kit.get('reed')!, at(c.x + Math.cos(a) * (POND_R - 0.15 - R() * 0.3), 0, c.z + Math.sin(a) * (POND_R - 0.15 - R() * 0.3), R() * 6.28, 0.8 + R() * 0.5), shade(0.85, 1.05));
      }
      // Cranes resting: on the rim stones, and a few afloat. Paper is unlit and a touch brighter than white, so it glows softly.
      const rest = kit.get('crane_rest')!;
      for (let i = 0; i < 9; i++) {
        const a = R() * 6.28;
        const onRim = i < 5;
        const r = onRim ? POND_R + 0.32 + R() * 0.2 : 0.6 + R() * 2.6;
        G.add(rest, at(c.x + Math.cos(a) * r, onRim ? 0.15 : 0.05, c.z + Math.sin(a) * r, R() * 6.28, 0.8 + R() * 0.25), [1.0, 0.97, 0.9], null, 1.12);
      }
      const lf = kit.get('lantern_float')!;
      const lfg = kit.get('lantern_float_glass')!;
      for (let i = 0; i < 3; i++) {
        const a = 1 + i * 2.2 + R();
        const r = 1 + R() * 1.8;
        const m = at(c.x + Math.cos(a) * r, 0.045, c.z + Math.sin(a) * r, R() * 6.28, 1.1);
        B.add(lf, m);
        G.add(lfg, m, [1.0, 0.72, 0.38], null, 2.6);
        pools.add(c.x + Math.cos(a) * r, c.z + Math.sin(a) * r, 1.3, _tint.set(0xffb060), 0.22);
      }
      B.add(kit.get('rock_c')!, at(c.x + Math.cos(4.2) * (POND_R + 1.4), 0, c.z + Math.sin(4.2) * (POND_R + 1.4), 2, 1), shade());
      B.add(piece('marker_bench'), at(c.x + Math.cos(1.05) * (POND_R + 1.5), 0, c.z + Math.sin(1.05) * (POND_R + 1.5), -1.05 - Math.PI / 2, 1.25));
    } else if (feature === 'tree') {
      B.add(piece('great_tree'), at(c.x, 0, c.z, n * 1.3, 0.95 + hash01(n, 9) * 0.25), shade(0.85, 1));
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2 + R() * 0.2;
        B.add(kit.get('stepping_stone')!, at(c.x + Math.cos(a) * (fr + 0.1), 0, c.z + Math.sin(a) * (fr + 0.1), R() * 6.28, 0.9 + R() * 0.3), shade(0.9, 1.15));
      }
      B.add(piece('marker_bench'), at(c.x + Math.cos(1.05) * 2.5, 0, c.z + Math.sin(1.05) * 2.5, -1.05 + Math.PI / 2, 1.25));
      if (lod === 0) {
        for (let i = 0; i < 8; i++) {
          const a = R() * 6.28;
          const r = 1.4 + R() * 2.4;
          B.add(kit.get(i < 3 ? 'mushrooms' : i < 6 ? 'fern_small' : 'leaf_litter')!, at(c.x + Math.cos(a) * r, 0, c.z + Math.sin(a) * r, R() * 6.28, 1 + R() * 0.8), shade());
        }
      }
    } else {
      gravel.disc(c.x, c.z, fr);
      const rocks = ['rock_c', 'rock_b', 'rock_c', 'rock_a', 'rock_b'];
      rocks.forEach((name, i) => {
        const a = i * 1.26 + n;
        const r = i === 0 ? 0 : 1.25 + R() * 0.5;
        B.add(kit.get(name)!, at(c.x + Math.cos(a) * r, 0, c.z + Math.sin(a) * r, R() * 6.28, i === 0 ? 1.25 : 0.9 + R() * 0.4), shade(0.9, 1.1));
      });
      // An old stone lantern, kept lit.
      const a = n * 2.1;
      const m = at(c.x + Math.cos(a) * 2.2, 0, c.z + Math.sin(a) * 2.2, -a + Math.PI / 2, 1.05);
      B.add(piece('lamp_stone'), m, null, null);
      G.add(kit.get('lamp_stone_glass')!, m, [1.0, 0.86, 0.6], null, 1.9);
      pools.add(c.x + Math.cos(a) * 2.2, c.z + Math.sin(a) * 2.2, 2.4, _tint.set(0xffc880), 0.2);
      {
        R(); // the yaw used to be random; the draw stays so nothing after it in this grove moves
        const sp = kit.get('signpost')!;
        const fm = at(c.x + Math.cos(a + 2.4) * 2.5, 0, c.z + Math.sin(a + 2.4) * 2.5, fingerYaw(sp, n, links), 1).clone();
        B.add(piece('signpost'), fm);
        fingers.add(sp, fm, n, ctx.count, featureOf);
      }
      B.add(kit.get('fern_small')!, at(c.x + Math.cos(a + 4) * 1.9, 0, c.z + Math.sin(a + 4) * 1.9, 0, 1.7), shade());
    }

    // The corners.
    for (const d of corners) {
      const pl = plotPlace(d.plot);
      if (pl.grove !== n) continue;
      const Rc = rng(d.plot * 977 + 3);
      let fx = pl.vx - pl.x;
      let fz = pl.vz - pl.z;
      const fl = Math.hypot(fx, fz) || 1;
      fx /= fl;
      fz /= fl;
      const sx = fz;
      const sz = -fx;
      const face = Math.atan2(fx, fz);
      const lampName = lampFor(d.lamp, d.plot);
      const lamp = kit.get(lampName)!;
      const b = glowOf(d.cranes);
      const tint = _tint.set(TINT[d.state] || TINT.resting).clone();
      const lightY = lamp.extras.light_y ?? 1.9;
      const glow: Glow = {
        x: pl.x + fx * 0.25, y: lightY, z: pl.z + fz * 0.25, r: 0.4 + 0.6 * tint.r, g: 0.4 + 0.6 * tint.g, b: 0.4 + 0.6 * tint.b, k: 0.9 + 1.5 * b,
        hx: pl.x, hy: lightY + 0.1, hz: pl.z, hr: 0.9, // where garden.ts puts this lamp's real light
      };
      const lampYaw = face + (Rc() - 0.5) * 0.3;
      const lm = at(pl.x, 0, pl.z, lampYaw, 1).clone();
      B.add(piece(lampName), lm, null, glow);
      const gp = kit.get(lampName + '_glass')!;
      const glassStart = G.add(gp, lm, [tint.r, tint.g, tint.b], null, lampGain(b, tint));
      const poolAt = pools.add(pl.x, pl.z, 2.5 + 2.6 * b, tint, 0.05 + 0.11 * b);
      const px = lamp.extras.perch_x || 0;
      const pz = lamp.extras.perch_z || 0;
      const perch = new Vector3(px, lamp.extras.perch_y ?? lamp.top, pz).applyMatrix4(lm);

      // The marker: in front and to one side, turned a little toward whoever stands on the path.
      const markerName = markerOf(d.plot);
      const wide = markerName === 'marker_bench';
      const mo = wide ? 1.35 : markerName === 'marker_post' ? 1.12 : 0.98;
      const mm = at(pl.x + fx * (wide ? -0.05 : 0.1) - sx * (mo + 0.12), 0, pl.z + fz * (wide ? -0.05 : 0.1) - sz * (mo + 0.12), face + 0.3 + (Rc() - 0.5) * 0.25, 1.05).clone();
      B.add(piece(markerName), mm, null, glow);

      // The name board. Where the marker is the post with its hanging board, that is the board; everywhere
      // else a low board stands in front of the lamp, to the right of the stepping stones, turned to the path.
      // Far groves get the same boards, blank: the name is painted on for the corners near the visitor (garden-signs.ts).
      let signAt = mm;
      let signPiece = kit.get(markerName)!;
      if (markerName !== 'marker_post') {
        const bx = pl.x + fx * 0.92 + sx * 0.66;
        const bz = pl.z + fz * 0.92 + sz * 0.66;
        signAt = at(bx, 0, bz, Math.atan2(pl.vx - bx, pl.vz - bz) * 0.6 + face * 0.4 + (Rc() - 0.5) * 0.16, 1).clone();
        signPiece = kit.get('name_board')!;
        B.add(piece('name_board'), signAt, null, glow);
      }
      const sign = signFace(signPiece.extras, signAt);
      let signLight = 0;
      if (sign) {
        // the same falloff the Builder bakes into the board itself, so the paint and the wood stay in step
        const dx = glow.x - (sign[0] + sign[6]) / 2;
        const dy = glow.y - (sign[1] + sign[7]) / 2;
        const dz = glow.z - (sign[2] + sign[8]) / 2;
        signLight = Math.min(1, (glow.k / (1 + (dx * dx + dy * dy + dz * dz) * 0.5)) / 1.1);
      }

      // The plant: the corner's signature.
      const tree = TREE_PLANTS.has(d.plant);
      const ps = 0.95 + Rc() * 0.22;
      const pxo = tree ? 1.45 : 1.05;
      const pfo = tree ? -1.25 : -0.05;
      const plant = piece('plant_' + (kit.has('plant_' + d.plant) ? d.plant : 'fern'));
      B.add(plant, at(pl.x + fx * pfo + sx * pxo, 0, pl.z + fz * pfo + sz * pxo, Rc() * 6.28, ps), null, glow);

      // A low arc of stones behind, so each corner is a small kept bed.
      const bedR = 1.95;
      for (let k = 0; k <= 12; k++) {
        if (Rc() < 0.16 || (lod === 1 && k % 2)) continue;
        const phi = (96 + k * 14) * DEG;
        const bx = Math.cos(phi) * fx - Math.sin(phi) * sx;
        const bz = Math.cos(phi) * fz - Math.sin(phi) * sz;
        const rr = bedR + (Rc() - 0.5) * 0.16;
        B.add(edgeStones[Math.floor(Rc() * 3)], at(pl.x + bx * rr, -0.045, pl.z + bz * rr, Rc() * 6.28, 0.85 + Rc() * 0.5), stone(), glow);
      }
      // Stepping stones from the path.
      for (const dist of [1.15, 1.85]) {
        if (dist > fl - 0.9) continue;
        B.add(kit.get('stepping_stone')!, at(pl.x + fx * dist + sx * (Rc() - 0.5) * 0.3, 0, pl.z + fz * dist + sz * (Rc() - 0.5) * 0.3, Rc() * 6.28, 0.85 + Rc() * 0.25), shade(0.9, 1.1), glow);
      }
      if (lod === 0) {
        const spot = (rmin: number, rmax: number): [number, number] => {
          const a = Rc() * Math.PI * 2;
          const r = rmin + Rc() * (rmax - rmin);
          return [pl.x + Math.cos(a) * r, pl.z + Math.sin(a) * r];
        };
        for (let k = 0; k < 11; k++) {
          const [x, z] = spot(0.45, 2.1);
          B.add(tufts[k % 3], at(x, 0, z, Rc() * 6.28, 0.85 + Rc() * 0.8), shade(0.8, 1.1), glow);
        }
        for (let k = 0; k < 3; k++) {
          const [x, z] = spot(0.7, 1.8);
          B.add(kit.get(Rc() < 0.5 ? 'flower_small_a' : 'flower_small_b')!, at(x, 0, z, Rc() * 6.28, 0.9 + Rc() * 0.5), null, glow);
        }
        for (let k = 0; k < 4; k++) {
          const [x, z] = spot(0.3, 1.7);
          B.add(kit.get(k % 2 ? 'pebble_a' : 'pebble_b')!, at(x, 0, z, Rc() * 6.28, 1 + Rc() * 1.2), shade(0.9, 1.2), glow);
        }
        if (Rc() < 0.4) B.add(kit.get('rock_a')!, at(pl.x - fx * 1.25 - sx * 0.7, 0, pl.z - fz * 1.25 - sz * 0.7, Rc() * 6.28, 0.9 + Rc() * 0.6), shade(), glow);
        if (Rc() < 0.35) B.add(kit.get('fern_small')!, at(pl.x - fx * 0.9 + sx * 0.2, 0, pl.z - fz * 0.9 + sz * 0.2, Rc() * 6.28, 1.2 + Rc() * 0.8), shade(), glow);
        if (Rc() < 0.22) B.add(kit.get('mushrooms')!, at(pl.x + sx * 1.6 + fx * 0.7, 0, pl.z + sz * 1.6 + fz * 0.7, Rc() * 6.28, 0.8 + Rc() * 0.5), null, glow);
        if (Rc() < 0.45) B.add(kit.get('leaf_litter')!, at(pl.x + fx * 0.9 + sx * 0.5, 0, pl.z + fz * 0.9 + sz * 0.5, Rc() * 6.28, 1.2), null, glow);
      }
      placed.push({
        ...d, grove: n, x: pl.x, z: pl.z, vx: pl.vx, vz: pl.vz, lightY, perch, b, bump: 0, pulse: 0, chunk: null,
        glassPiece: gp, glassStart, poolAt, sign, signLight,
      });
    }

    // The meadow between: tufts, wildflowers, fallen leaves. Close groves only.
    if (lod === 0) {
      const clearOfPath = (x: number, z: number): boolean => {
        const dx = x - c.x;
        const dz = z - c.z;
        const r = Math.hypot(dx, dz);
        if (r < fr + 0.5) return false;
        if (Math.abs(r - RING_R) < 1.6) return false;
        const a = Math.atan2(dz, dx);
        if (r < RING_R && nearAngle((a + Math.PI * 2) % (Math.PI * 2), spokes, 1.3 / Math.max(r, 1))) return false;
        if (r > RING_R && nearAngle((a + Math.PI * 2) % (Math.PI * 2), linkAngles, 2.4 / r)) return false;
        return true;
      };
      for (let i = 0; i < 330; i++) {
        const a = R() * Math.PI * 2;
        const r = Math.sqrt(R()) * 19;
        const x = c.x + Math.cos(a) * r;
        const z = c.z + Math.sin(a) * r;
        const roll = R();
        const s = 0.8 + R() * 0.9;
        const yaw = R() * 6.28;
        if (!clearOfPath(x, z)) continue;
        if (roll < 0.8) B.add(tufts[i % 3], at(x, 0, z, yaw, s), shade(0.72, 1.05));
        else if (roll < 0.88) B.add(kit.get(i % 2 ? 'flower_small_a' : 'flower_small_b')!, at(x, 0, z, yaw, s), null);
        else if (roll < 0.95) B.add(kit.get('leaf_litter')!, at(x, 0, z, yaw, 1.1), null);
        else if (roll < 0.985) B.add(kit.get(i % 2 ? 'pebble_a' : 'pebble_b')!, at(x, 0, z, yaw, 1.5 + s), shade(0.9, 1.2));
        else B.add(kit.get('rock_a')!, at(x, 0, z, yaw, s), shade());
      }
      // Tufts creeping onto the path's edge soften the line between gravel and grass.
      for (let i = 0; i < ring.length; i += 2) {
        if (R() < 0.45) continue;
        const side = R() < 0.5 ? 1 : -1;
        const r = RING_R + side * (1.25 + R() * 0.5);
        B.add(tufts[i % 3], at(c.x + Math.cos(ring[i].a) * r, 0, c.z + Math.sin(ring[i].a) * r, R() * 6.28, 0.7 + R() * 0.6), shade(0.75, 1.05));
      }
    }
  }

  const mesh = new Mesh(B.build(), ctx.mats.kit);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  let triangles = B.triangles;
  const gg = gravel.build();
  if (gg) {
    const m = new Mesh(gg, ctx.mats.path);
    m.receiveShadow = true;
    m.renderOrder = 1;
    group.add(m);
    triangles += gg.index!.count / 3;
  }
  let glass: Mesh | null = null;
  if (G.nv) {
    const geo = G.build(false);
    (geo.attributes.color as BufferAttribute).setUsage(DynamicDrawUsage);
    glass = new Mesh(geo, ctx.mats.glass);
    group.add(glass);
    triangles += G.triangles;
  }
  let pool: Mesh | null = null;
  const pg = pools.build();
  if (pg) {
    pool = new Mesh(pg, ctx.mats.pool);
    pool.renderOrder = 2;
    group.add(pool);
    triangles += pg.index!.count / 3;
  }
  const fw = fingers.build();
  if (fw) {
    group.add(fw);
    triangles += fw.geometry.index!.count / 3;
  }
  const chunk: Chunk = { n, lod, group, placed, glass, pool, water, triangles, feature };
  for (const p of placed) p.chunk = chunk;
  return chunk;
}

/** How bright the glass is, relative to white. Above 1 is what the bloom pass picks up. */
export const lampGain = (e: number, tint?: Color): number => {
  // Pale tints (the blue-white of "moving") carry more light than amber at the same strength; even them out,
  // or the lantern burns out to a white blob and its ribs and glazing bars are lost.
  const lum = tint ? 0.2126 * tint.r + 0.7152 * tint.g + 0.0722 * tint.b : 0.55;
  return (1.2 + 1.35 * e) * Math.min(1, 0.56 / Math.max(0.3, lum));
};

/** A lamp's brightness changed (a crane arrived): repaint its glass and its pool of light. */
export function repaintLamp(p: Placed): void {
  const ch = p.chunk;
  if (!ch) return;
  const e = Math.min(1, p.b + p.bump) + 0.3 * p.pulse;
  const tint = _tint.set(TINT[p.state] || TINT.resting);
  if (ch.glass && p.glassPiece) {
    const col = ch.glass.geometry.attributes.color as BufferAttribute;
    const src = p.glassPiece.col;
    const k = lampGain(e, tint);
    const arr = col.array as Float32Array;
    for (let i = 0; i < src.length / 3; i++) {
      const o = (p.glassStart + i) * 3;
      arr[o] = src[i * 3] * tint.r * k;
      arr[o + 1] = src[i * 3 + 1] * tint.g * k;
      arr[o + 2] = src[i * 3 + 2] * tint.b * k;
    }
    col.needsUpdate = true;
  }
  if (ch.pool) {
    const pos = ch.pool.geometry.attributes.position as BufferAttribute;
    const col = ch.pool.geometry.attributes.color as BufferAttribute;
    const r = 2.5 + 2.6 * e;
    const k = 0.05 + 0.11 * e;
    const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let v = 0; v < 4; v++) {
      pos.setXYZ(p.poolAt + v, p.x + q[v][0] * r, 0.05, p.z + q[v][1] * r);
      col.setXYZ(p.poolAt + v, tint.r * k, tint.g * k, tint.b * k);
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
  }
}

export function disposeChunk(ch: Chunk): void {
  ch.group.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    m.geometry.dispose();
    const rt = (m as any).getRenderTarget?.();
    if (rt) {
      rt.dispose();
      (m.material as any).dispose?.();
    }
  });
  for (const p of ch.placed) p.chunk = null;
}

/** All honeycomb cells out to one ring beyond the garden: where far trees stand. */
export function forestCells(count: number): number[] {
  const last = groveCell(Math.max(0, count - 1));
  const k = Math.max(Math.abs(last.q), Math.abs(last.r), Math.abs(last.q + last.r)) + 1;
  const total = 1 + 3 * k * (k + 1);
  return Array.from({ length: total }, (_, i) => i);
}

export { GROVE_SIZE, groveIndex };
