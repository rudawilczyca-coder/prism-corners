// The words on the finger-posts. A finger-post stands in the well's clearing and in every glade of stones;
// its three arms used to point three ways and say nothing. Now each arm says what lies the way it points:
// the well, a pond, an old tree, stones, or the woods where no grove is yet. Nothing is counted on them.
//
// The words are painted once, into one small shared canvas (five words), with the same brush as the names on
// the corner boards (garden-signs.ts paintName). Each grove with a finger-post gets one tiny mesh: six quads
// (three arms, two faces) that lie a hair in front of the planks, exactly where the Blender piece says its
// arms are (art/props/pieces_c.py: w<arm><a|b><corner><xyz>). No per-visitor work: these never change.

import {
  BufferAttribute, BufferGeometry, CanvasTexture, LinearFilter, LinearMipmapLinearFilter, Material, Matrix4, Mesh, MeshBasicMaterial,
  SRGBColorSpace, Vector3,
} from 'three';
import { groveNeighbours } from '../shared/layout';
import type { Piece } from './garden-kit';
import { paintName } from './garden-signs';
import { dusk } from './garden-world';

/** What an arm can say, by what lies in the direction it points. */
export type FingerWord = 'well' | 'pond' | 'tree' | 'stones' | 'woods';
const WORDS: FingerWord[] = ['well', 'pond', 'tree', 'stones', 'woods'];
/** English, like the rest of v1 (src/worker/strings.ts); plain, warm, short. */
const TEXT: Record<FingerWord, string> = { well: 'The well', pond: 'The pond', tree: 'The old tree', stones: 'The stones', woods: 'The woods' };

const CELL_W = 512;
const CELL_H = 124; // the arms' lettering band is a little over four times as wide as it is tall
const DEG = Math.PI / 180;
/** Old cream paint, a little darker than fresh: these arms are out in the weather with no lamp of their own. */
const PAINT: [number, number, number] = [0.9 * 0.62, 0.84 * 0.62, 0.7 * 0.62];

let atlas: { tex: CanvasTexture; mat: Material } | null = null;

/** The one canvas with the five words, made the first time a finger-post is built. */
function words(): { tex: CanvasTexture; mat: Material } {
  if (atlas) return atlas;
  const canvas = document.createElement('canvas');
  canvas.width = CELL_W;
  canvas.height = CELL_H * WORDS.length;
  const g = canvas.getContext('2d')!;
  WORDS.forEach((w, i) => paintName(g, 0, i * CELL_H, CELL_W, CELL_H, TEXT[w]));
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.magFilter = LinearFilter;
  tex.anisotropy = 4;
  const mat = dusk(new MeshBasicMaterial({
    map: tex, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  }));
  atlas = { tex, mat };
  return atlas;
}

/** The four corners of one arm face, in the piece's own space, or null if the piece has no words to carry. */
function face(extras: Record<string, number>, arm: number, side: 'a' | 'b'): Vector3[] | null {
  const out: Vector3[] = [];
  for (let i = 0; i < 4; i++) {
    const x = extras[`w${arm}${side}${i}x`];
    const y = extras[`w${arm}${side}${i}y`];
    const z = extras[`w${arm}${side}${i}z`];
    if (typeof x !== 'number' || typeof y !== 'number' || typeof z !== 'number') return null;
    out.push(new Vector3(x, y, z));
  }
  return out;
}

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** Which way each arm points, as a bearing in the piece's own space (atan2 over x/z, the garden's convention). */
function armBearings(piece: Piece): number[] {
  const out: number[] = [];
  for (let k = 0; k < 3; k++) {
    const f = face(piece.extras, k, 'a');
    if (!f) break;
    out.push(Math.atan2(f[1].z - f[0].z, f[1].x - f[0].x));
  }
  return out;
}

/** What lies in honeycomb direction k from grove n. */
function wordFor(n: number, k: number, count: number, featureOf: (n: number, count: number) => string): FingerWord {
  const nb = groveNeighbours(n)[k];
  if (nb >= count) return 'woods';
  const f = featureOf(nb, count);
  return f === 'well' || f === 'pond' || f === 'tree' || f === 'stones' ? f : 'woods';
}

/**
 * The yaw that turns the post so its arms best follow the paths out of this grove. Arms are matched to the six
 * honeycomb directions one each; a direction with a path counts for more than one without. A yaw is only
 * ever as good as a leaning post with three arms allows; the words then say what is there, path or not.
 */
export function fingerYaw(piece: Piece, n: number, links: number[]): number {
  const arms = armBearings(piece);
  if (arms.length < 3) return 0;
  const linked = new Set(links);
  let best = 0;
  let bestCost = Infinity;
  for (let step = 0; step < 72; step++) {
    const yaw = step * 5 * DEG;
    const taken = new Set<number>();
    let cost = 0;
    // nearest arm first, so the arm that fits a path best keeps it
    const pairs: { arm: number; k: number; d: number }[] = [];
    for (let a = 0; a < 3; a++) {
      for (let k = 0; k < 6; k++) {
        const d = Math.abs(wrap(arms[a] - yaw - k * 60 * DEG));
        pairs.push({ arm: a, k, d: linked.has(k) ? d : d + 40 * DEG });
      }
    }
    pairs.sort((p, q) => p.d - q.d);
    const done = new Set<number>();
    for (const p of pairs) {
      if (done.has(p.arm) || taken.has(p.k)) continue;
      done.add(p.arm);
      taken.add(p.k);
      cost += p.d;
      if (done.size === 3) break;
    }
    if (cost < bestCost - 1e-6) {
      bestCost = cost;
      best = yaw;
    }
  }
  return best;
}

/** Collects the lettered faces of a grove's finger-posts and builds them into one mesh. */
export class FingerWords {
  private pos: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];

  /**
   * One finger-post, already placed by `m` (its yaw from fingerYaw). Each arm is read in the world, matched to
   * the honeycomb direction it points down, and lettered with what is there.
   */
  add(piece: Piece, m: Matrix4, n: number, count: number, featureOf: (n: number, count: number) => string): void {
    const taken = new Set<number>();
    for (let k = 0; k < 3; k++) {
      const fa = face(piece.extras, k, 'a');
      const fb = face(piece.extras, k, 'b');
      if (!fa || !fb) return;
      const a = fa.map((q) => q.clone().applyMatrix4(m));
      const b = fb.map((q) => q.clone().applyMatrix4(m));
      const bearing = Math.atan2(a[1].z - a[0].z, a[1].x - a[0].x);
      let dir = -1;
      let bestD = Infinity;
      for (let d = 0; d < 6; d++) {
        if (taken.has(d)) continue;
        const diff = Math.abs(wrap(bearing - d * 60 * DEG));
        if (diff < bestD) {
          bestD = diff;
          dir = d;
        }
      }
      if (dir < 0) return;
      taken.add(dir);
      const word = wordFor(n, dir, count, featureOf);
      this.quad(a, word);
      this.quad(b, word);
    }
  }

  private quad(p: Vector3[], word: FingerWord): void {
    const row = WORDS.indexOf(word);
    const v1 = 1 - row / WORDS.length;
    const v0 = 1 - (row + 1) / WORDS.length;
    const i = this.pos.length / 3;
    for (const q of p) this.pos.push(q.x, q.y, q.z);
    this.uv.push(0, v0, 1, v0, 1, v1, 0, v1);
    for (let v = 0; v < 4; v++) this.col.push(PAINT[0], PAINT[1], PAINT[2], 1);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }

  build(): Mesh | null {
    if (!this.pos.length) return null;
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    geo.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2));
    geo.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 4));
    geo.setIndex(this.idx);
    geo.computeBoundingSphere();
    const mesh = new Mesh(geo, words().mat);
    mesh.renderOrder = 3;
    return mesh;
  }
}

/** For scripts and tests: the painted text of a word. */
export const fingerText = (w: FingerWord): string => TEXT[w];
