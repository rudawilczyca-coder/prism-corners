// The model kit: every prop and plant in the garden, made in Blender (art/*.py) and shipped as two
// meshopt-compressed GLBs. Nothing here draws; it turns the files into plain arrays ("pieces") and
// offers a Builder that bakes many placed pieces into one mesh, so a whole grove is a handful of draw calls.

import { BufferAttribute, BufferGeometry, Matrix4, Mesh, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export interface Piece {
  name: string;
  pos: Float32Array; // xyz per vertex, in metres, origin at the ground
  nor: Float32Array;
  col: Float32Array; // linear rgb per vertex: painted albedo × baked ambient occlusion
  wind: Float32Array; // 0 = rigid … 1 = sways fully
  idx: Uint32Array;
  extras: Record<string, number>;
  top: number; // highest y
}

export type Kit = Map<string, Piece>;

function pieceOf(mesh: Mesh): Piece {
  mesh.updateWorldMatrix(true, false);
  const g = mesh.geometry;
  const m = mesh.matrixWorld;
  const P = g.attributes.position;
  const N = g.attributes.normal;
  const C = g.attributes.color;
  const n = P.count;
  const pos = new Float32Array(n * 3);
  const nor = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const wind = new Float32Array(n);
  const v = new Vector3();
  let top = 0;
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(P, i).applyMatrix4(m); // quantised kits keep their scale in the node
    pos[i * 3] = v.x;
    pos[i * 3 + 1] = v.y;
    pos[i * 3 + 2] = v.z;
    if (v.y > top) top = v.y;
    if (N) {
      v.fromBufferAttribute(N, i).transformDirection(m);
      nor[i * 3] = v.x;
      nor[i * 3 + 1] = v.y;
      nor[i * 3 + 2] = v.z;
    } else nor[i * 3 + 1] = 1;
    if (C) {
      col[i * 3] = C.getX(i);
      col[i * 3 + 1] = C.getY(i);
      col[i * 3 + 2] = C.getZ(i);
      wind[i] = C.itemSize > 3 ? Math.max(0, 1 - C.getW(i)) : 0; // alpha 1 = rigid
    } else col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 0.6;
  }
  let idx: Uint32Array;
  if (g.index) idx = Uint32Array.from(g.index.array as ArrayLike<number>);
  else {
    idx = new Uint32Array(n);
    for (let i = 0; i < n; i++) idx[i] = i;
  }
  return { name: mesh.name, pos, nor, col, wind, idx, extras: (mesh.userData || {}) as Record<string, number>, top };
}

export async function loadKit(urls: string[]): Promise<Kit> {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const kit: Kit = new Map();
  const files = await Promise.all(urls.map((u) => loader.loadAsync(u)));
  for (const f of files) {
    f.scene.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      // A node's name lands on the mesh, or on its parent when the exporter wrapped it.
      const name = mesh.name && !kit.has(mesh.name) ? mesh.name : mesh.parent?.name || mesh.name;
      const p = pieceOf(mesh);
      p.name = name;
      if (!Object.keys(p.extras).length && mesh.parent?.userData) p.extras = mesh.parent.userData as Record<string, number>;
      kit.set(name, p);
      mesh.geometry.dispose();
    });
  }
  return kit;
}

/** A piece as a geometry of its own (for instanced things: cranes, far trees). */
export function pieceGeometry(p: Piece, withWind = false): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(p.pos, 3));
  g.setAttribute('normal', new BufferAttribute(p.nor, 3));
  g.setAttribute('color', new BufferAttribute(p.col, 3));
  if (withWind) g.setAttribute('wind', new BufferAttribute(p.wind, 1));
  g.setIndex(new BufferAttribute(p.idx, 1));
  return g;
}

export interface Glow {
  x: number; y: number; z: number; r: number; g: number; b: number; k: number;
  /**
   * Where the lamp's real light sits, and how close is "too close". A real point light grows without bound
   * toward its own position, so whatever hangs within `hr` of it (a lantern's cap, its cord, the tip of its
   * pole) would burn out to a white spike. Those vertices are darkened by the same law the light brightens
   * them, which leaves them lit evenly, as dark fittings against the glow.
   */
  hx?: number; hy?: number; hz?: number; hr?: number;
}

/** Collects placed pieces into one big mesh. */
export class Builder {
  pos: Float32Array;
  nor: Float32Array;
  col: Float32Array;
  wind: Float32Array;
  idx: Uint32Array;
  nv = 0;
  ni = 0;
  constructor(v = 8192, i = 24576) {
    this.pos = new Float32Array(v * 3);
    this.nor = new Float32Array(v * 3);
    this.col = new Float32Array(v * 3);
    this.wind = new Float32Array(v);
    this.idx = new Uint32Array(i);
  }
  private room(v: number, i: number): void {
    if (this.nv + v > this.wind.length) {
      const cap = Math.max(this.wind.length * 2, this.nv + v);
      const grow = (a: Float32Array, k: number) => {
        const b = new Float32Array(cap * k);
        b.set(a.subarray(0, this.nv * k));
        return b;
      };
      this.pos = grow(this.pos, 3);
      this.nor = grow(this.nor, 3);
      this.col = grow(this.col, 3);
      this.wind = grow(this.wind, 1);
    }
    if (this.ni + i > this.idx.length) {
      const b = new Uint32Array(Math.max(this.idx.length * 2, this.ni + i));
      b.set(this.idx.subarray(0, this.ni));
      this.idx = b;
    }
  }
  /**
   * Adds a piece under matrix `m`. `tint` multiplies its colour; `glow` bakes the light of a nearby lamp
   * into it (so every corner is lit by its own lamp without a real light each). Returns the first vertex.
   */
  add(p: Piece, m: Matrix4, tint?: readonly [number, number, number] | null, glow?: Glow | null, gain = 1): number {
    const n = p.wind.length;
    this.room(n, p.idx.length);
    const e = m.elements;
    const s = Math.hypot(e[0], e[1], e[2]) || 1; // uniform scale assumed for normals
    const start = this.nv;
    const P = this.pos;
    const N = this.nor;
    const C = this.col;
    const tr = (tint ? tint[0] : 1) * gain;
    const tg = (tint ? tint[1] : 1) * gain;
    const tb = (tint ? tint[2] : 1) * gain;
    for (let i = 0; i < n; i++) {
      const x = p.pos[i * 3];
      const y = p.pos[i * 3 + 1];
      const z = p.pos[i * 3 + 2];
      const o = (start + i) * 3;
      const wx = e[0] * x + e[4] * y + e[8] * z + e[12];
      const wy = e[1] * x + e[5] * y + e[9] * z + e[13];
      const wz = e[2] * x + e[6] * y + e[10] * z + e[14];
      P[o] = wx;
      P[o + 1] = wy;
      P[o + 2] = wz;
      const nx = p.nor[i * 3];
      const ny = p.nor[i * 3 + 1];
      const nz = p.nor[i * 3 + 2];
      const ax = (e[0] * nx + e[4] * ny + e[8] * nz) / s;
      const ay = (e[1] * nx + e[5] * ny + e[9] * nz) / s;
      const az = (e[2] * nx + e[6] * ny + e[10] * nz) / s;
      N[o] = ax;
      N[o + 1] = ay;
      N[o + 2] = az;
      let r = p.col[i * 3] * tr;
      let g = p.col[i * 3 + 1] * tg;
      let b = p.col[i * 3 + 2] * tb;
      if (glow) {
        const lx = glow.x - wx;
        const ly = glow.y - wy;
        const lz = glow.z - wz;
        const d2 = lx * lx + ly * ly + lz * lz;
        const d = Math.sqrt(d2) || 1;
        const facing = Math.abs(ax * lx + ay * ly + az * lz) / d; // leaves are two-sided
        const a = (glow.k * (0.3 + 0.7 * facing)) / (1 + d2 * 0.5);
        r *= 1 + a * glow.r;
        g *= 1 + a * glow.g;
        b *= 1 + a * glow.b;
        if (glow.hr) {
          const qx = glow.hx! - wx;
          const qy = glow.hy! - wy;
          const qz = glow.hz! - wz;
          const q2 = (qx * qx + qy * qy + qz * qz) / (glow.hr * glow.hr);
          if (q2 < 1) {
            const damp = Math.max(0.03, Math.pow(q2, 0.85)); // (d / hr)^1.7: the lights' own falloff, turned round
            r *= damp;
            g *= damp;
            b *= damp;
          }
        }
      }
      C[o] = r;
      C[o + 1] = g;
      C[o + 2] = b;
      this.wind[start + i] = p.wind[i] * s;
    }
    const I = this.idx;
    for (let i = 0; i < p.idx.length; i++) I[this.ni + i] = p.idx[i] + start;
    this.nv += n;
    this.ni += p.idx.length;
    return start;
  }
  get triangles(): number {
    return this.ni / 3;
  }
  build(withWind = true): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.pos.slice(0, this.nv * 3), 3));
    g.setAttribute('normal', new BufferAttribute(this.nor.slice(0, this.nv * 3), 3));
    g.setAttribute('color', new BufferAttribute(this.col.slice(0, this.nv * 3), 3));
    if (withWind) g.setAttribute('wind', new BufferAttribute(this.wind.slice(0, this.nv), 1));
    g.setIndex(new BufferAttribute(this.nv > 65535 ? this.idx.slice(0, this.ni) : Uint16Array.from(this.idx.subarray(0, this.ni)), 1));
    g.computeBoundingSphere();
    return g;
  }
}
