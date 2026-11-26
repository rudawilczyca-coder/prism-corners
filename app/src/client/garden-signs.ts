// The names painted on the boards. Every corner has a board by its lamp (baked blank into its grove's mesh,
// near or far). For the corners closest to the visitor, the companion's name is painted on it: light paint
// on the dark wood, a little uneven, lit by the corner's own lamp.
//
// The whole thing is one canvas, one texture, one mesh, one draw call, however large the garden grows:
// the canvas is a sheet of SLOTS cells, each cell holds one name, and the cells are handed from corner to
// corner as the visitor walks. Nothing here is ever made per corner for the whole garden.
//
// A name is text and only text. It is cleaned (src/shared/sign-text.ts), measured and drawn with fillText.
// It never becomes markup, a URL or a font name.

import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, DynamicDrawUsage, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial,
  SRGBColorSpace, Vector3,
} from 'three';
import { cleanSignName, fitSignText } from '../shared/sign-text';
import { dusk, rng } from './garden-world';

const COLS = 4;
const ROWS = 6;
export const SIGN_SLOTS = COLS * ROWS;
/** Width : height of the painted face of every board (art/props/pieces_c.py SIGN_ASPECT). */
const ASPECT = 3.2;
/** Names are painted within this distance of the visitor, and fade in over the last few metres of it. */
export const SIGN_REACH = 24;
const SIGN_FADE = 6;

/**
 * Full Latin Extended (Polish ą ć ę ł ń ó ś ź ż and the rest) in every face named here; for anything else
 * the browser falls back, glyph by glyph, to whatever the device has (the generic families at the end).
 */
export const SIGN_FONT = "Georgia, 'Iowan Old Style', 'Palatino Linotype', Palatino, 'Noto Serif', 'DejaVu Serif', 'Times New Roman', serif, sans-serif";

/** What the signs need to know about a corner. */
export interface SignHome {
  plot: number;
  name: string;
  /** The board's painted face in the world: bottom-left, bottom-right, top-right, top-left (12 numbers). */
  sign: Float32Array | null;
  /** How strongly its lamp lights the board, 0..1, and the lamp's colour. */
  signLight: number;
  state: string;
}

interface Slot {
  key: string; // plot + name: a renamed corner is painted again
  plot: number;
  home: SignHome | null;
  fade: number; // 0..1, eases in after the name is painted
}

const hashOf = (s: string): number => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

/** Paints one name into its cell: centred, as large as fits, on one line or two. */
export function paintName(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, rawName: string): void {
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(x, y, w, h);
  const name = cleanSignName(rawName);
  if (!name) {
    g.restore();
    return;
  }
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  // Tight margins: from the path the board is small, and every pixel of it should be name.
  const padX = w * 0.035;
  const padY = h * 0.06;
  const font = (size: number) => `700 ${size.toFixed(2)}px ${SIGN_FONT}`;
  const measure = (text: string, size: number): number => {
    g.font = font(size);
    return g.measureText(text).width;
  };
  const lineHeight = 1.08; // room for Ż above and ą below, no more
  const fit = fitSignText(name, measure, {
    width: w - padX * 2, height: h - padY * 2, maxSize: h * 0.62, minSize: h * 0.24, lineHeight, maxLines: 2,
  });
  const R = rng(hashOf(name));
  g.font = font(fit.size);
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  g.fillStyle = '#fff';
  g.strokeStyle = '#fff';
  g.lineJoin = 'round';
  const total = fit.lines.length * fit.size * lineHeight;
  fit.lines.forEach((line, i) => {
    const cy = y + h / 2 - total / 2 + (i + 0.5) * fit.size * lineHeight;
    // Word by word, so each sits a hair off the line the way a brush leaves it, while the letters inside a
    // word keep their shaping (joined scripts, accents, kerning).
    const words = line.split(' ');
    const space = measure(' ', fit.size);
    const widths = words.map((wd) => measure(wd, fit.size));
    let cx = x + w / 2 - (widths.reduce((a, b) => a + b, 0) + space * (words.length - 1)) / 2;
    words.forEach((wd, k) => {
      g.save();
      g.translate(cx + widths[k] / 2, cy + (R() - 0.5) * fit.size * 0.07);
      g.rotate((R() - 0.5) * 0.028);
      // a thin outline in the same paint: a loaded brush is a little fatter than the letterform
      g.globalAlpha = 0.5;
      g.lineWidth = Math.max(1, fit.size * 0.035);
      g.strokeText(wd, -widths[k] / 2, 0);
      g.globalAlpha = 0.84 + R() * 0.14; // one word a little thinner than the next
      g.fillText(wd, -widths[k] / 2, 0);
      g.restore();
      cx += widths[k] + space;
    });
  });
  // The paint is uneven: thin where the brush ran dry (long faint streaks along the grain), and flecked
  // where it has worn. Taken away from what was just painted, so the wood shows through.
  g.globalCompositeOperation = 'destination-out';
  // Fewer dry streaks on small lettering: at two lines the strokes are thin and a streak can take a letter.
  const streaks = Math.round(44 * Math.min(1, fit.size / (h * 0.45)));
  for (let i = 0; i < streaks; i++) {
    g.globalAlpha = 0.18 + R() * 0.4;
    const sy = y + padY * 0.5 + R() * (h - padY);
    g.fillRect(x + R() * w * 0.85, sy, w * (0.06 + R() * 0.3), Math.max(1, h * (0.008 + R() * 0.022)));
  }
  const flecks = Math.round((w * h) / 300);
  for (let i = 0; i < flecks; i++) {
    g.globalAlpha = 0.45 + R() * 0.5;
    const r = Math.max(0.7, h * (0.005 + R() * R() * 0.03));
    g.beginPath();
    g.arc(x + R() * w, y + R() * h, r, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

export class NameSigns {
  readonly mesh: Mesh;
  private canvas: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private tex: CanvasTexture;
  private pos: BufferAttribute;
  private col: BufferAttribute;
  private slots: Slot[] = [];
  private byPlot = new Map<number, number>();
  private cw: number;
  private ch: number;
  private dirty = false;
  private lastUpload = -1;
  private paint = new Color(0.9, 0.84, 0.7); // old cream paint
  private tints: Record<string, Color>;

  constructor(tints: Record<string, number>, cellWidth: number, anisotropy: number) {
    this.cw = cellWidth;
    this.ch = Math.round(cellWidth / ASPECT);
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.cw * COLS;
    this.canvas.height = this.ch * ROWS;
    this.g = this.canvas.getContext('2d')!;
    this.tex = new CanvasTexture(this.canvas);
    this.tex.colorSpace = SRGBColorSpace;
    this.tex.generateMipmaps = true;
    this.tex.minFilter = LinearMipmapLinearFilter;
    this.tex.magFilter = LinearFilter;
    this.tex.anisotropy = anisotropy;
    this.tints = Object.fromEntries(Object.entries(tints).map(([k, v]) => [k, new Color(v)]));

    const geo = new BufferGeometry();
    this.pos = new BufferAttribute(new Float32Array(SIGN_SLOTS * 12), 3);
    this.col = new BufferAttribute(new Float32Array(SIGN_SLOTS * 16), 4);
    this.pos.setUsage(DynamicDrawUsage);
    this.col.setUsage(DynamicDrawUsage);
    const uv = new Float32Array(SIGN_SLOTS * 8);
    const idx: number[] = [];
    for (let i = 0; i < SIGN_SLOTS; i++) {
      const cx = i % COLS;
      const cy = Math.floor(i / COLS);
      const u0 = cx / COLS;
      const u1 = (cx + 1) / COLS;
      const v1 = 1 - cy / ROWS; // the top of the cell (canvas rows run downward)
      const v0 = 1 - (cy + 1) / ROWS;
      uv.set([u0, v0, u1, v0, u1, v1, u0, v1], i * 8);
      idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
      this.slots.push({ key: '', plot: 0, home: null, fade: 0 });
    }
    geo.setAttribute('position', this.pos);
    geo.setAttribute('uv', new BufferAttribute(uv, 2));
    geo.setAttribute('color', this.col);
    geo.setIndex(idx);
    // Paint has no thickness: it lies on the board, drawn after it, and never hides anything behind.
    const mat = dusk(new MeshBasicMaterial({
      map: this.tex, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }));
    this.mesh = new Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.visible = false;
  }

  /** Is this corner's name on its board right now, and readable (0..1)? */
  shown(plot: number): number {
    const i = this.byPlot.get(plot);
    return i === undefined ? 0 : this.slots[i].fade;
  }

  /**
   * Hands the cells to the corners nearest the visitor. `homes` are the corners of the groves built in full
   * detail. Cheap when nothing changes; a corner that comes into reach costs one small canvas drawing, and
   * the texture is sent to the graphics card at most a few times a second.
   */
  update(homes: Iterable<SignHome>, eye: Vector3, dt: number, time: number): void {
    const near: { h: SignHome; d: number }[] = [];
    for (const h of homes) {
      if (!h.sign) continue;
      const s = h.sign;
      const d = Math.hypot((s[0] + s[6]) / 2 - eye.x, (s[1] + s[7]) / 2 - eye.y, (s[2] + s[8]) / 2 - eye.z);
      if (d < SIGN_REACH) near.push({ h, d });
    }
    near.sort((a, b) => a.d - b.d);
    if (near.length > SIGN_SLOTS) near.length = SIGN_SLOTS;
    const want = new Map<number, { h: SignHome; d: number }>();
    for (const n of near) want.set(n.h.plot, n);

    // Let go of the cells whose corner walked out of reach, was renamed, or whose grove was rebuilt.
    for (let i = 0; i < SIGN_SLOTS; i++) {
      const sl = this.slots[i];
      if (!sl.plot) continue;
      const w = want.get(sl.plot);
      if (w && `${w.h.plot}|${w.h.name}` === sl.key) {
        sl.home = w.h; // the same corner, possibly a new object after its grove was rebuilt
        continue;
      }
      this.byPlot.delete(sl.plot);
      sl.plot = 0;
      sl.key = '';
      sl.home = null;
      sl.fade = 0;
    }
    // Paint the newcomers into the free cells.
    let free = 0;
    for (const n of near) {
      if (this.byPlot.has(n.h.plot)) continue;
      while (free < SIGN_SLOTS && this.slots[free].plot) free++;
      if (free >= SIGN_SLOTS) break;
      const sl = this.slots[free];
      sl.plot = n.h.plot;
      sl.key = `${n.h.plot}|${n.h.name}`;
      sl.home = n.h;
      sl.fade = 0;
      this.byPlot.set(n.h.plot, free);
      paintName(this.g, (free % COLS) * this.cw, Math.floor(free / COLS) * this.ch, this.cw, this.ch, n.h.name);
      this.dirty = true;
    }
    if (this.dirty && time - this.lastUpload > 0.25) {
      this.tex.needsUpdate = true;
      this.dirty = false;
      this.lastUpload = time;
    }

    // Lay each painted cell on its board.
    const P = this.pos.array as Float32Array;
    const C = this.col.array as Float32Array;
    let any = false;
    for (let i = 0; i < SIGN_SLOTS; i++) {
      const sl = this.slots[i];
      const h = sl.home;
      const n = h ? want.get(h.plot) : undefined;
      if (!h || !h.sign || !n) {
        for (let k = 0; k < 16; k++) C[i * 16 + k] = 0;
        for (let k = 0; k < 12; k++) P[i * 12 + k] = 0;
        continue;
      }
      // A freshly painted cell waits for its texture upload, then eases in.
      if (!(this.dirty && sl.fade === 0)) sl.fade = Math.min(1, sl.fade + dt * 2.2);
      const a = sl.fade * Math.min(1, Math.max(0, (SIGN_REACH - n.d) / SIGN_FADE));
      P.set(h.sign, i * 12);
      // The lamp's own colour on the paint, over a little of the dusk; never brighter than white (it must not bloom).
      const t = this.tints[h.state] || this.tints.resting;
      const L = h.signLight;
      const r = Math.min(0.93, this.paint.r * (0.2 + 0.62 * L * (0.45 + 0.55 * t.r) + 0.05));
      const gg = Math.min(0.93, this.paint.g * (0.2 + 0.62 * L * (0.45 + 0.55 * t.g) + 0.06));
      const b = Math.min(0.93, this.paint.b * (0.2 + 0.62 * L * (0.45 + 0.55 * t.b) + 0.1));
      for (let k = 0; k < 4; k++) {
        C[i * 16 + k * 4] = r;
        C[i * 16 + k * 4 + 1] = gg;
        C[i * 16 + k * 4 + 2] = b;
        C[i * 16 + k * 4 + 3] = a;
      }
      if (a > 0) any = true;
    }
    this.pos.needsUpdate = true;
    this.col.needsUpdate = true;
    this.mesh.visible = any;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshBasicMaterial).dispose();
    this.tex.dispose();
  }

  /** For the screenshots and for tuning. */
  stats(): { slots: number; used: number; texture: [number, number] } {
    return { slots: SIGN_SLOTS, used: this.byPlot.size, texture: [this.canvas.width, this.canvas.height] };
  }
}
