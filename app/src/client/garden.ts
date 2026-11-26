// The 3D garden: a low-poly garden at dusk. An enhancement over the plain site, never a requirement.
// Loaded lazily by site.ts on /garden only.
//
// Layout: the well in the middle of grove 0; groves of 24 corners on a honeycomb around it, joined by
// branching gravel paths (src/shared/layout.ts). A corner's place depends only on its `plot` number,
// which never changes, so a returning visitor finds it where they left it.
//
// Growth: only the groves around the visitor are built in detail (and fetched: /api/groves/<n>).
// Everything further away is three instanced draws: a point of light per lamp, a billboard per plant,
// a silhouette per tree. Models come from public/models (made by art/*.py); see LICENSES.md there.

import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, DirectionalLight, DoubleSide, DynamicDrawUsage, Euler,
  Float32BufferAttribute, FogExp2, HemisphereLight, InstancedMesh, Matrix4, MeshBasicMaterial, VSMShadowMap, PerspectiveCamera,
  PointLight, Points, Quaternion, Scene, ACESFilmicToneMapping, Vector3, WebGLRenderer,
} from 'three';
import {
  GROVE_SIZE, GROVE_SPACING, PLANT_IDS, cellAt, groveCenter, groveIndex, groveOfPlot, lampFor, lampLevel, plotPlace, seatOfSlot, unpackLamp, unpackSlot,
} from '../shared/layout';
import { Kit, loadKit, pieceGeometry } from './garden-kit';
import {
  BuildCtx, Chunk, CornerData, FEATURE_R, Placed, POND_R, TREES, TreeSpot, buildChunk, cellTrees, disposeChunk, featureOf, forestCells, glowOf,
  repaintLamp,
} from './garden-grove';
import { NameSigns } from './garden-signs';
import {
  FOG, MOON_LIGHT, QUALITY, Quality, TINT, U, WEST, addGround, addHills, addSky, dusk, glowMaterial, loadTextures, makeComposer, makeMaterials, rng,
} from './garden-world';

export type GardenCorner = CornerData;

interface Opts {
  stage: HTMLElement;
  strings: any;
  reducedMotion: boolean;
  at: string | null;
  quality?: string | null;
}

interface Summary { ok: boolean; groves: number; total: number; slots: string[]; plants: string[]; lamps?: string[] }

const EYE = 1.65;
const MAX_CRANES = 40; // circling + sent this visit; instanced, so the whole flock is two draw calls
const CIRCLING_MAX = 26;
// How a plant reads from far away: [colour, height, width].
const FAR_PLANT: Record<string, [number, number, number]> = {
  fern: [0x3f6b45, 0.6, 1.0], foxglove: [0x9a6f8d, 1.3, 0.6], rowan: [0x3a6347, 3.0, 2.2], moss: [0x4d7550, 0.45, 0.9],
  lavender: [0x7667a8, 0.7, 0.9], birch: [0x6f9460, 3.2, 1.7], jasmine: [0x2f5540, 1.2, 0.9], heather: [0x8a628f, 0.4, 1.0],
  ivy: [0x4a6a55, 1.2, 0.7], poppy: [0xa8483f, 0.8, 0.7], thistle: [0x7868a0, 1.2, 0.7], rose: [0x7d8f78, 1.0, 1.1],
};
const LEVEL_GLOW = [0, 0.16, 0.42, 0.72, 1];

const getJson = async <T,>(url: string): Promise<T> => {
  const res = await fetch(url, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return (await res.json()) as T;
};

export async function mountGarden(o: Opts): Promise<{ goTo: (slug: string, focusCard?: boolean) => void }> {
  const stage = o.stage;
  const holder = stage.querySelector<HTMLElement>('#garden-canvas')!;
  const S = o.strings;

  const renderer = new WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.setClearColor(FOG);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.25;
  // Variance shadows: soft edges from a small blur. (Also the kind that works in software WebGL, which is where this was checked.)
  renderer.shadowMap.type = VSMShadowMap;
  renderer.info.autoReset = false;

  // Everything the first picture needs, in parallel: the model kit, the textures, the garden in brief,
  // and (when the visitor came from a corner page) where that corner is.
  const [kit, tex, summary, startPlace] = await Promise.all([
    loadKit(['/models/kit-props.glb', '/models/kit-plants.glb']),
    loadTextures(renderer),
    getJson<Summary>('/api/groves'),
    o.at ? getJson<{ ok: boolean; plot: number }>(`/api/groves/find/${encodeURIComponent(o.at)}`).catch(() => null) : Promise.resolve(null),
  ]);
  // The well's grove and the pond's glade are always there, even in a garden with a single corner.
  const count = Math.max(2, summary.groves);

  const canvas = renderer.domElement;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', S.canvasLabel || '');
  canvas.setAttribute('aria-describedby', 'garden-help');
  canvas.tabIndex = 0;
  holder.append(canvas);

  const scene = new Scene();
  scene.fog = new FogExp2(FOG, 0.0105);
  const camera = new PerspectiveCamera(62, 1, 0.25, 1300);
  camera.rotation.order = 'YXZ';

  // Light: the sky's violet, the low moon (the only shadow caster), and the last warmth from the west.
  scene.add(new HemisphereLight(0x8f8bd0, 0x232c2c, 1.25));
  const moon = new DirectionalLight(0xaebcff, 1.25);
  moon.shadow.camera.left = moon.shadow.camera.bottom = -46;
  moon.shadow.camera.right = moon.shadow.camera.top = 46;
  moon.shadow.camera.near = 1;
  moon.shadow.camera.far = 260;
  moon.shadow.bias = -0.0003;
  moon.shadow.normalBias = 0.05;
  moon.shadow.radius = 3.5;
  moon.shadow.blurSamples = 10;
  moon.shadow.camera.updateProjectionMatrix();
  scene.add(moon, moon.target);
  const west = new DirectionalLight(0xffa870, 0.55);
  west.position.copy(WEST).multiplyScalar(100).setY(26);
  scene.add(west);

  const glowMat = glowMaterial();
  addSky(scene, glowMat);
  addHills(scene);
  const mats = makeMaterials(tex);
  addGround(scene, mats.ground);

  // ---------- quality ----------

  const coarse = matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 700;
  const asked = o.quality === 'low' || o.quality === 'medium' || o.quality === 'high' ? o.quality : null;
  let quality: Quality = QUALITY[asked || (coarse ? 'medium' : 'high')];
  let post = makeComposer(renderer, scene, camera, quality, 2, 2);
  const lamps: { light: PointLight; home: Placed | null; k: number }[] = [];
  for (let i = 0; i < QUALITY.high.lights; i++) {
    const light = new PointLight(0xffffff, 0, 12, 1.7);
    scene.add(light);
    lamps.push({ light, home: null, k: 0 });
  }
  const ctx: BuildCtx = { kit, mats, tex, count, mirror: quality.mirror };

  // ---------- the garden in brief: every lamp as a point of light ----------

  const slotCount = count * GROVE_SIZE;
  const occupied = new Uint8Array(slotCount); // by plot - 1
  const tintOf = { resting: new Color(TINT.resting), moving: new Color(TINT.moving), at_home: new Color(TINT.at_home) };
  // The light a lamp throws on leaves and ground. The glass, halo and sign keep the full tint, but a yellow-green
  // light on green leaves reads as neon, so "at home" casts a softer, warmer version of its colour.
  const lightOf = { ...tintOf, at_home: new Color(TINT.at_home).lerp(new Color(0xfff0d6), 0.55) };
  const haloPos = new Float32Array(slotCount * 3);
  const haloTint = new Float32Array(slotCount * 3);
  const haloSize = new Float32Array(slotCount);
  const farPlants: { x: number; z: number; plant: string; grove: number }[] = [];
  function paintHalo(i: number, state: keyof typeof tintOf, e: number): void {
    const t = tintOf[state] || tintOf.resting;
    const k = 0.2 + 0.3 * e;
    haloTint[i * 3] = t.r * k;
    haloTint[i * 3 + 1] = t.g * k;
    haloTint[i * 3 + 2] = t.b * k;
    haloSize[i] = 2.0 + 2.6 * e;
  }
  for (let g = 0; g < count; g++) {
    const row = summary.slots[g] || '';
    const plantsRow = summary.plants?.[g] || '';
    const lampsRow = summary.lamps?.[g] || '';
    for (let s = 0; s < GROVE_SIZE; s++) {
      const u = unpackSlot(row[s] || '-');
      if (!u) continue;
      const plot = g * GROVE_SIZE + s + 1;
      const pl = plotPlace(plot);
      const i = plot - 1;
      occupied[i] = 1;
      haloPos[i * 3] = pl.x;
      haloPos[i * 3 + 1] = kit.get(lampFor(unpackLamp(lampsRow[s]), plot))?.extras.light_y ?? 1.9;
      haloPos[i * 3 + 2] = pl.z;
      paintHalo(i, u.state, LEVEL_GLOW[u.level]);
      farPlants.push({ x: pl.x + (pl.vz - pl.z) * 0.4, z: pl.z - (pl.vx - pl.x) * 0.4, plant: PLANT_IDS[plantsRow.charCodeAt(s) - 97] || 'fern', grove: g });
    }
  }
  const haloGeo = new BufferGeometry();
  haloGeo.setAttribute('position', new Float32BufferAttribute(haloPos, 3));
  const haloTintAttr = new Float32BufferAttribute(haloTint, 3);
  const haloSizeAttr = new Float32BufferAttribute(haloSize, 1);
  haloTintAttr.setUsage(DynamicDrawUsage);
  haloSizeAttr.setUsage(DynamicDrawUsage);
  haloGeo.setAttribute('tint', haloTintAttr);
  haloGeo.setAttribute('size', haloSizeAttr);
  const halos = new Points(haloGeo, glowMat);
  halos.frustumCulled = false;
  halos.renderOrder = 5;
  scene.add(halos);

  // ---------- far woods and far plants: instanced silhouettes ----------

  const cells = forestCells(count);
  const cellSpots = new Map<number, TreeSpot[]>();
  let treeTotal = 0;
  for (const n of cells) {
    const spots = cellTrees(n, count);
    cellSpots.set(n, spots);
    treeTotal += spots.length;
  }
  const treeSet = (suffix: string) =>
    TREES.map((name) => {
      const mesh = new InstancedMesh(pieceGeometry(kit.get(name + suffix)!), mats.far, treeTotal);
      mesh.frustumCulled = false;
      mesh.count = 0;
      scene.add(mesh);
      return mesh;
    });
  const farTrees = treeSet('_lod2'); // bare silhouettes, for the far woods
  const midTrees = treeSet('_lod1'); // the woods just beyond the detailed groves (not on the lightest setting)
  const blob = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d')!;
    const R = rng(77);
    x.fillStyle = '#fff';
    for (let i = 0; i < 26; i++) {
      const a = R() * 6.28;
      const r = R() * 17;
      x.beginPath();
      x.arc(32 + Math.cos(a) * r, 30 + Math.sin(a) * r * 0.9, 6 + R() * 9, 0, 6.3);
      x.fill();
    }
    x.fillRect(29, 40, 6, 24);
    return new CanvasTexture(c);
  })();
  const cross = (() => {
    const g = new BufferGeometry();
    const p: number[] = [];
    const uv: number[] = [];
    for (const a of [0, Math.PI / 2]) {
      const cx = Math.cos(a) * 0.5;
      const cz = Math.sin(a) * 0.5;
      p.push(-cx, 0, -cz, cx, 0, cz, cx, 1, cz, -cx, 0, -cz, cx, 1, cz, -cx, 1, -cz);
      uv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
    }
    g.setAttribute('position', new Float32BufferAttribute(p, 3));
    g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    return g;
  })();
  const farPlantMesh = new InstancedMesh(cross, dusk(new MeshBasicMaterial({ map: blob, alphaTest: 0.5, side: DoubleSide })), Math.max(1, farPlants.length));
  farPlantMesh.frustumCulled = false;
  farPlantMesh.count = 0;
  scene.add(farPlantMesh);

  // ---------- names on the boards of the corners close by: one canvas, one texture, one draw call ----------

  const signs = new NameSigns(TINT, quality.name === 'low' ? 256 : 512, Math.min(8, renderer.capabilities.getMaxAnisotropy()));
  scene.add(signs.mesh);

  // ---------- groves near the visitor ----------

  const chunks = new Map<number, Chunk>();
  const data = new Map<number, CornerData[]>();
  const asking = new Set<number>();
  const byPlot = new Map<number, Placed>();
  let nearDirty = true;
  let farDirty = true;
  let pendingCard: { plot: number; focus: boolean } | null = null;

  async function ask(list: number[]): Promise<void> {
    const need = list.filter((n) => n < count && !data.has(n) && !asking.has(n));
    if (!need.length) return;
    need.forEach((n) => asking.add(n));
    try {
      await Promise.all(
        need.map(async (n) => {
          const r = await getJson<{ corners: CornerData[] }>(`/api/groves/${n}`);
          data.set(n, r.corners || []);
        }),
      );
    } catch (e) {
      console.error(e); // the far view stays; nothing else breaks
    } finally {
      need.forEach((n) => asking.delete(n));
      nearDirty = true;
    }
  }

  function addChunk(n: number, lod: 0 | 1): void {
    const old = chunks.get(n);
    if (old) removeChunk(n);
    const ch = buildChunk(ctx, n, data.get(n) || [], lod);
    chunks.set(n, ch);
    scene.add(ch.group);
    for (const p of ch.placed) {
      byPlot.set(p.plot, p);
      const kept = sentHere.get(p.plot);
      if (kept) p.bump = kept;
      paintHalo(p.plot - 1, p.state, Math.min(1, p.b + p.bump));
      if (p.recent && !circlingPlots.has(p.plot)) addCircling(p);
    }
    if (ch.placed.length) {
      haloTintAttr.needsUpdate = true;
      haloSizeAttr.needsUpdate = true;
    }
    farDirty = true;
    // The visitor walked to a corner whose grove had not been built yet: here it is.
    if (pendingCard && !glide && byPlot.has(pendingCard.plot)) {
      const pc = pendingCard;
      pendingCard = null;
      openCard(byPlot.get(pc.plot)!, pc.focus);
    }
  }
  function removeChunk(n: number): void {
    const ch = chunks.get(n);
    if (!ch) return;
    for (const p of ch.placed) byPlot.delete(p.plot);
    scene.remove(ch.group);
    disposeChunk(ch);
    chunks.delete(n);
    farDirty = true;
  }

  /** Decides which cells are built in detail, and builds at most one a frame (so walking never hitches). */
  function tendNear(): void {
    const reach = quality.near;
    const c = cellAt(pos.x, pos.z);
    const want = new Map<number, 0 | 1>();
    const ring = Math.ceil(reach / (GROVE_SPACING * 0.86)) + 1;
    for (let dq = -ring; dq <= ring; dq++) {
      for (let dr = Math.max(-ring, -dq - ring); dr <= Math.min(ring, -dq + ring); dr++) {
        const n = groveIndex(c.q + dq, c.r + dr);
        if (!cellSpots.has(n)) continue;
        const g = groveCenter(n);
        const d = Math.hypot(g.x - pos.x, g.z - pos.z);
        const have = chunks.get(n);
        if (d > reach + (have ? 14 : 0)) continue;
        want.set(n, d < (have?.lod === 0 ? 38 : 31) ? 0 : 1);
      }
    }
    for (const n of [...chunks.keys()]) if (!want.has(n)) removeChunk(n);
    const missing: number[] = [];
    let build: { n: number; lod: 0 | 1; d: number } | null = null;
    for (const [n, lod] of want) {
      if (n < count && !data.has(n)) {
        missing.push(n);
        continue;
      }
      const have = chunks.get(n);
      if (have && have.lod === lod) continue;
      const g = groveCenter(n);
      const d = Math.hypot(g.x - pos.x, g.z - pos.z);
      if (!build || d < build.d) build = { n, lod, d };
    }
    if (missing.length) void ask(missing);
    if (build) {
      addChunk(build.n, build.lod);
      nearDirty = true; // there may be more to build next frame
    } else nearDirty = false; // ask() raises it again when the answers arrive
    pending = (build ? 1 : 0) + missing.length;
  }
  let pending = 1;

  /** Far trees and far plants: everything that is not built in detail right now. */
  function tendFar(): void {
    farDirty = false;
    const m = new Matrix4();
    const q = new Quaternion();
    const up = new Vector3(0, 1, 0);
    const p = new Vector3();
    const s = new Vector3();
    const counts = [0, 0, 0, 0];
    const mids = [0, 0, 0, 0];
    const midReach = quality.mid ? quality.mid + Math.max(0, pos.y - 10) * 1.5 : 0; // from above, more of the woods are in plain view
    for (const [n, spots] of cellSpots) {
      if (chunks.has(n)) continue;
      const g = groveCenter(n);
      const d = Math.hypot(g.x - pos.x, g.z - pos.z);
      if (d > 320) continue;
      const mid = d < midReach;
      for (const t of spots) {
        m.compose(p.set(t.x, 0, t.z), q.setFromAxisAngle(up, t.yaw), s.set(t.s, t.s, t.s));
        if (mid) midTrees[t.kind].setMatrixAt(mids[t.kind]++, m);
        else farTrees[t.kind].setMatrixAt(counts[t.kind]++, m);
      }
    }
    farTrees.forEach((mesh, k) => {
      mesh.count = counts[k];
      mesh.instanceMatrix.needsUpdate = true;
    });
    midTrees.forEach((mesh, k) => {
      mesh.count = mids[k];
      mesh.instanceMatrix.needsUpdate = true;
    });
    let k = 0;
    const col = new Color();
    for (const f of farPlants) {
      if (chunks.has(f.grove) && chunks.get(f.grove)!.placed.length) continue;
      const spec = FAR_PLANT[f.plant] || FAR_PLANT.fern;
      m.compose(p.set(f.x, 0, f.z), q.identity(), s.set(spec[2], spec[1], spec[2]));
      farPlantMesh.setMatrixAt(k, m);
      farPlantMesh.setColorAt(k, col.set(spec[0]).multiplyScalar(0.55));
      k++;
    }
    farPlantMesh.count = k;
    farPlantMesh.instanceMatrix.needsUpdate = true;
    if (farPlantMesh.instanceColor) farPlantMesh.instanceColor.needsUpdate = true;
    rehomeFlies();
  }

  // ---------- paper cranes ----------
  // A lamp that was sent a crane in the last hour has one or two slowly circling it. A crane sent from
  // here folds open in front of the visitor, flies to the lamp, circles once and settles on it;
  // the lamp brightens a little as it arrives. With reduced motion nothing flies: the lamp just brightens
  // and the crane is already sitting there.

  interface Crane {
    mode: 'circle' | 'fly' | 'once' | 'settle' | 'perched';
    plot: number;
    sent: boolean;
    t: number;
    a: number; // angle around the lamp
    a0: number;
    rad: number;
    h: number; // height above the lamp's perch
    speed: number;
    phase: number;
    from: Vector3;
    dur: number;
    x: number; y: number; z: number; yaw: number;
  }
  const cranes: Crane[] = [];
  const circlingPlots = new Set<number>();
  const sentHere = new Map<number, number>(); // plot → the little extra glow from cranes sent this visit
  const craneBodies = new InstancedMesh(pieceGeometry(kit.get('crane_body')!), mats.paper, MAX_CRANES);
  const craneWings = new InstancedMesh(pieceGeometry(kit.get('crane_wing')!), mats.paper, MAX_CRANES * 2);
  craneBodies.frustumCulled = false;
  craneWings.frustumCulled = false;
  craneBodies.count = 0;
  craneWings.count = 0;
  scene.add(craneBodies, craneWings);
  const cm = new Matrix4();
  const wm = new Matrix4();
  const hinge = new Matrix4();
  const mirror = new Matrix4().makeScale(-1, 1, 1);
  const cq = new Quaternion();
  const ce = new Euler(0, 0, 0, 'YXZ');
  const cp = new Vector3();
  const cs = new Vector3();
  /** A folded crane at rest holds its wings about 22° above level (art/props/pieces_b.py CRANE_REST_FLAP), and its keel hangs 0.034 below its origin, so a perched one sits this far above the perch point. */
  const REST_FLAP = 0.38;
  const PERCH_LIFT = 0.04;
  /** Writes one crane's body and both wings. `flap` is the wing angle above level, `fold` 0..1 is how far it has unfolded. */
  function putCrane(i: number, c: Crane, bank: number, nose: number, flap: number, fold: number): void {
    ce.set(nose, c.yaw, bank);
    cq.setFromEuler(ce);
    const k = 1.1; // a little larger than life, so it reads from the path
    cm.compose(cp.set(c.x, c.y, c.z), cq, cs.set(fold * k, (0.15 + 0.85 * fold) * k, fold * k));
    craneBodies.setMatrixAt(i, cm);
    wm.multiplyMatrices(cm, hinge.makeRotationZ(flap));
    craneWings.setMatrixAt(i * 2, wm);
    wm.multiplyMatrices(cm, hinge.makeRotationZ(-flap)).multiply(mirror);
    craneWings.setMatrixAt(i * 2 + 1, wm);
  }
  function perch(i: number, c: Crane, home: Placed): void {
    c.mode = 'perched';
    c.x = home.perch.x;
    c.y = home.perch.y + PERCH_LIFT;
    c.z = home.perch.z;
    putCrane(i, c, 0, 0, REST_FLAP, 1); // wings nearly level, the way a folded crane sits
  }
  function flushCranes(): void {
    craneBodies.count = cranes.length;
    craneWings.count = cranes.length * 2;
    craneBodies.instanceMatrix.needsUpdate = true;
    craneWings.instanceMatrix.needsUpdate = true;
  }
  const craneRand = rng(41);
  function addCircling(home: Placed): void {
    const R = craneRand;
    const n = home.cranes > 1 && home.plot % 2 === 0 ? 2 : 1;
    for (let k = 0; k < n; k++) {
      if (cranes.filter((c) => !c.sent).length >= CIRCLING_MAX || cranes.length >= MAX_CRANES) return;
      circlingPlots.add(home.plot);
      const crane: Crane = {
        mode: 'circle', plot: home.plot, sent: false, t: 0, a: R() * 6.28 + k * 3.1, a0: 0, rad: 0.95 + R() * 0.5 + k * 0.25, h: 0.45 + R() * 0.5 + k * 0.3,
        speed: (0.38 + R() * 0.18) * (k ? -1 : 1), phase: R() * 6.28, from: new Vector3(), dur: 0, x: home.x, y: home.perch.y + 0.6, z: home.z, yaw: R() * 6.28,
      };
      cranes.push(crane);
      if (o.reducedMotion) perch(cranes.length - 1, crane, home);
      else moveCrane(cranes.length - 1, crane, home, 0, 0);
    }
    flushCranes();
  }

  function moveCrane(i: number, c: Crane, home: Placed, dt: number, time: number): void {
    if (c.mode === 'perched') {
      perch(i, c, home); // its slot may have moved in the flock
      return;
    }
    c.t += dt;
    const top = home.perch.y;
    if (c.mode === 'circle') {
      c.a += c.speed * dt;
      const dir = Math.sign(c.speed);
      c.x = home.perch.x + Math.cos(c.a) * c.rad;
      c.z = home.perch.z + Math.sin(c.a) * c.rad;
      c.y = top + c.h + Math.sin(time * 0.7 + c.phase) * 0.14;
      c.yaw = Math.atan2(-Math.sin(c.a) * dir, Math.cos(c.a) * dir);
      putCrane(i, c, -0.28 * dir, 0, 0.2 + 0.42 * Math.sin(time * 3.6 + c.phase), 1);
      return;
    }
    let px = c.x;
    let py = c.y;
    let pz = c.z;
    let fold = 1;
    let flap = 0.2 + 0.5 * Math.sin(time * 5 + c.phase);
    if (c.mode === 'fly') {
      const k = Math.min(1, c.t / c.dur);
      const e = k * k * (3 - 2 * k);
      const ex = home.perch.x + Math.cos(c.a0) * c.rad;
      const ez = home.perch.z + Math.sin(c.a0) * c.rad;
      const lift = Math.sin(Math.PI * e) * 0.35;
      px = c.from.x + (ex - c.from.x) * e;
      pz = c.from.z + (ez - c.from.z) * e;
      py = c.from.y + (top + c.h - c.from.y) * e + lift;
      fold = Math.min(1, c.t / 0.9); // it folds open in front of you first
      if (fold < 1) flap = 1.35 - 0.9 * fold;
      if (k >= 1) {
        c.mode = 'once';
        c.t = 0;
        c.a = c.a0;
        arrive(home);
      }
    } else if (c.mode === 'once') {
      c.a += 1.05 * dt;
      const k = Math.min(1, (c.a - c.a0) / (Math.PI * 2));
      const rad = c.rad * (1 - (0.45 * Math.max(0, k - 0.6)) / 0.4);
      px = home.perch.x + Math.cos(c.a) * rad;
      pz = home.perch.z + Math.sin(c.a) * rad;
      py = top + c.h + Math.sin(c.t * 1.3) * 0.08;
      if (k >= 1) {
        c.mode = 'settle';
        c.t = 0;
        c.from.set(px, py, pz);
      }
    } else if (c.mode === 'settle') {
      const k = Math.min(1, c.t / 1.3);
      const e = k * k * (3 - 2 * k);
      px = c.from.x + (home.perch.x - c.from.x) * e;
      pz = c.from.z + (home.perch.z - c.from.z) * e;
      py = c.from.y + (top + PERCH_LIFT - c.from.y) * e;
      flap = flap * (1 - e) + REST_FLAP * e;
      if (k >= 1) {
        perch(i, c, home);
        return;
      }
    }
    const dx = px - c.x;
    const dz = pz - c.z;
    if (dx * dx + dz * dz > 1e-8) c.yaw += turn(c.yaw, Math.atan2(dx, dz)) * Math.min(1, dt * 8);
    c.x = px;
    c.y = py;
    c.z = pz;
    putCrane(i, c, 0, 0, flap, fold);
  }

  /** A crane has reached its lamp: the lamp brightens a little, and stays that little bit brighter. */
  function arrive(home: Placed): void {
    home.cranes += 1;
    const src = data.get(home.grove)?.find((d) => d.plot === home.plot);
    if (src) src.cranes = home.cranes;
    home.b = glowOf(home.cranes);
    home.bump = 0.06;
    sentHere.set(home.plot, 0.06);
    home.pulse = o.reducedMotion ? 0 : 1;
    paintLamp(home);
    if (shownPlot === home.plot) cardBody.textContent = S.lamp?.[lampLevel(home.cranes)] || '';
    cardBody.hidden = !cardBody.textContent;
  }
  function paintLamp(p: Placed): void {
    repaintLamp(p);
    paintHalo(p.plot - 1, p.state, Math.min(1, p.b + p.bump) + 0.3 * p.pulse);
    haloTintAttr.needsUpdate = true;
    haloSizeAttr.needsUpdate = true;
  }

  /** The visitor sent a crane to this corner (the server has already counted it). */
  function sendCrane(target: Placed): void {
    // Reuse the oldest crane sent this visit once the flock is full; circling ones keep their places.
    let i = cranes.length;
    if (i >= MAX_CRANES) {
      i = cranes.findIndex((c) => c.sent);
      if (i < 0) i = MAX_CRANES - 1;
    }
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    const a0 = Math.atan2(pos.z - target.perch.z, pos.x - target.perch.x);
    const from = new Vector3(pos.x + fx * 1.7, pos.y - 0.4, pos.z + fz * 1.7);
    const dist = Math.hypot(target.x - from.x, target.z - from.z);
    const crane: Crane = {
      mode: 'fly', plot: target.plot, sent: true, t: 0, a: a0, a0, rad: 1.05, h: 0.5, speed: 0, phase: clock, from,
      dur: Math.max(3.2, Math.min(6, dist / 2)), x: from.x, y: from.y, z: from.z, yaw: Math.atan2(fx, fz),
    };
    cranes[i] = crane;
    if (o.reducedMotion) {
      arrive(target);
      perch(i, crane, target);
    } else putCrane(i, crane, 0, 0, 1.35, 0.001);
    flushCranes();
  }

  function moveCranes(dt: number, time: number): void {
    let gone = false;
    for (let i = cranes.length - 1; i >= 0; i--) {
      if (byPlot.has(cranes[i].plot)) continue;
      if (!cranes[i].sent) circlingPlots.delete(cranes[i].plot);
      cranes.splice(i, 1); // its grove is out of sight now
      gone = true;
    }
    for (let i = 0; i < cranes.length; i++) {
      const c = cranes[i];
      if (c.mode === 'perched' && !gone) continue;
      moveCrane(i, c, byPlot.get(c.plot)!, dt, time);
    }
    if (cranes.length || gone) flushCranes();
    for (const p of byPlot.values()) {
      if (p.pulse <= 0) continue;
      p.pulse = Math.max(0, p.pulse - dt / 3.5);
      paintLamp(p);
    }
  }

  // ---------- fireflies: ambient life only. They drift around the lamps and mean nothing. ----------

  const FF = 110;
  const fly: { home: Placed | null; x: number; y: number; z: number; phase: number; orbit: number; h: number; speed: number }[] = [];
  const flyGeo = new BufferGeometry();
  const flyPos = new Float32BufferAttribute(new Float32Array(FF * 3), 3);
  const flyTint = new Float32BufferAttribute(new Float32Array(FF * 3), 3);
  flyPos.setUsage(DynamicDrawUsage);
  flyTint.setUsage(DynamicDrawUsage);
  flyGeo.setAttribute('position', flyPos);
  flyGeo.setAttribute('tint', flyTint);
  flyGeo.setAttribute('size', new Float32BufferAttribute(new Float32Array(FF).fill(0.11), 1));
  const flies = new Points(flyGeo, glowMat);
  flies.frustumCulled = false;
  flies.renderOrder = 6;
  scene.add(flies);
  {
    const R = rng(23);
    for (let i = 0; i < FF; i++) fly.push({ home: null, x: 0, y: -5, z: 0, phase: R() * 6.28, orbit: 0.6 + R() * 2.2, h: 0.5 + R() * 1.7, speed: 0.25 + R() * 0.35 });
  }
  function rehomeFlies(): void {
    const homes = [...byPlot.values()].filter((p) => (p.x - pos.x) ** 2 + (p.z - pos.z) ** 2 < 45 * 45);
    fly.forEach((f, i) => {
      const was = f.home;
      f.home = homes.length ? homes[(i * 7) % homes.length] : null;
      if (f.home && (!was || was.plot !== f.home.plot) && (f.y < 0 || (f.x - f.home.x) ** 2 + (f.z - f.home.z) ** 2 > 30 * 30)) {
        f.x = f.home.x + Math.cos(f.phase) * 4;
        f.y = f.h;
        f.z = f.home.z + Math.sin(f.phase) * 4;
      }
    });
  }
  function moveFlies(dt: number, time: number): void {
    for (let i = 0; i < fly.length; i++) {
      const f = fly[i];
      if (!f.home) {
        flyTint.setXYZ(i, 0, 0, 0);
        continue;
      }
      const a = time * f.speed + f.phase;
      const tx = f.home.x + Math.cos(a) * f.orbit;
      const tz = f.home.z + Math.sin(a * 0.9) * f.orbit;
      const ty = f.h + Math.sin(a * 1.7) * 0.35;
      const k = Math.min(1, dt * 0.35);
      f.x += (tx - f.x) * k + Math.sin(a * 2.3) * dt * 0.25;
      f.y += (ty - f.y) * k;
      f.z += (tz - f.z) * k + Math.cos(a * 2.1) * dt * 0.25;
      flyPos.setXYZ(i, f.x, f.y, f.z);
      const blink = 0.3 + 0.7 * Math.max(0, Math.sin(time * 1.3 + f.phase * 3));
      flyTint.setXYZ(i, 1.5 * blink, 1.6 * blink, 0.55 * blink);
    }
    flyPos.needsUpdate = true;
    flyTint.needsUpdate = true;
  }

  // ---------- the visitor ----------

  // The first view is an overlook, a little above head height: the well, the round path and the first
  // lamps, the next groves glowing through the trees. Any walk or glide brings the visitor down to eye level.
  const pos = new Vector3(13.5, 7.2, 9.2);
  let yaw = 0;
  let pitch = -0.27;
  let lastLook = -10;
  let glide: { from: Vector3; to: Vector3; yaw0: number; yaw1: number; t: number; dur: number; lift: number; done: () => void } | null = null;
  const keys = new Set<string>();
  let tourAt = 0; // plot the visitor last walked to

  const yawToward = (fromX: number, fromZ: number, toX: number, toZ: number) => Math.atan2(-(toX - fromX), -(toZ - fromZ));
  function turn(from: number, to: number): number {
    let d = (to - from) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  }
  yaw = yawToward(pos.x, pos.z, -2, -1);

  function glideTo(x: number, z: number, lookX: number, lookZ: number, done: () => void): void {
    const to = new Vector3(x, EYE, z);
    const yaw1 = yawToward(x, z, lookX, lookZ);
    const dist = pos.distanceTo(to);
    if (o.reducedMotion || dist < 0.05) {
      pos.copy(to);
      yaw = yaw1;
      pitch = REST_PITCH;
      nearDirty = true;
      done();
      return;
    }
    // A long way (another grove) is a slow flight over the lamps, never a teleport.
    glide = { from: pos.clone(), to, yaw0: yaw, yaw1: yaw + turn(yaw, yaw1), t: 0, dur: Math.min(6, 0.9 + dist / 28), lift: Math.min(9, Math.max(0, dist - 12) * 0.07), done };
  }

  // ---------- the card (plain HTML over the canvas) ----------

  const card = stage.querySelector<HTMLElement>('#garden-card')!;
  const cardTitle = card.querySelector<HTMLElement>('#garden-card-title')!;
  const cardMeta = card.querySelector<HTMLElement>('#garden-card-meta')!;
  const cardBody = card.querySelector<HTMLElement>('#garden-card-body')!;
  const cardLink = card.querySelector<HTMLAnchorElement>('#garden-card-link')!;
  const cardCrane = card.querySelector<HTMLButtonElement>('#garden-card-crane');
  const cardStatus = card.querySelector<HTMLElement>('#garden-card-status');
  let shownPlot = 0;
  function openCard(c: Placed | 'well' | 'pond' | 'walking', focus: boolean): void {
    const corner = typeof c === 'object' ? c : null;
    shownPlot = corner ? corner.plot : 0;
    if (cardStatus) cardStatus.textContent = '';
    if (cardCrane) cardCrane.hidden = !corner;
    if (corner) {
      cardTitle.textContent = corner.name;
      cardMeta.textContent = [S.states?.[corner.state], S.plants?.[corner.plant], S.lamps?.[lampFor(corner.lamp, corner.plot)]].filter(Boolean).join(' · ');
      cardBody.textContent = S.lamp?.[lampLevel(corner.cranes)] || '';
      cardLink.href = `/c/${corner.slug}`;
      cardLink.hidden = false;
    } else {
      cardTitle.textContent = (c === 'well' ? S.wellTitle : c === 'pond' ? S.pondTitle : S.walking) || '';
      cardMeta.textContent = (c === 'well' ? S.wellBody : c === 'pond' ? S.pondBody : '') || '';
      cardBody.textContent = '';
      cardLink.hidden = true;
    }
    cardBody.hidden = !cardBody.textContent;
    card.hidden = false;
    if (focus) cardTitle.focus();
  }
  const closeCard = () => {
    const had = card.contains(document.activeElement);
    card.hidden = true;
    if (had) canvas.focus();
  };
  card.querySelector('#garden-card-close')!.addEventListener('click', closeCard);
  cardCrane?.addEventListener('click', async () => {
    const c = byPlot.get(shownPlot);
    if (!c) return;
    cardCrane.disabled = true;
    try {
      const res = await fetch(`/api/corners/${c.slug}/crane`, { method: 'POST', headers: { accept: 'application/json' } });
      const r = (await res.json()) as { ok: boolean; error?: string };
      const now = byPlot.get(c.plot); // the grove may have been rebuilt meanwhile
      if (r.ok && now) sendCrane(now);
      if (cardStatus && shownPlot === c.plot) {
        cardStatus.textContent = (r.ok ? S.craneSent : r.error === 'already_sent_today' ? S.craneAlready : S.craneLimit) || '';
      }
    } catch {
      location.href = `/c/${c.slug}#cranes`; // the corner page has the plain form
    } finally {
      cardCrane.disabled = false;
    }
  });
  stage.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !card.hidden) closeCard();
  });

  /** Where to look when standing at a corner: a little to the right of the lamp, so lamp, marker and plant sit clear of the card. */
  function aimOf(pl: { x: number; z: number; vx: number; vz: number }): { x: number; z: number } {
    const fx = pl.vx - pl.x;
    const fz = pl.vz - pl.z;
    const l = Math.hypot(fx, fz) || 1;
    const k = canvas.clientWidth > 640 ? 0.85 : 0.1;
    return { x: pl.x + (fz / l) * k, z: pl.z - (fx / l) * k };
  }
  const REST_PITCH = -0.03;

  /** Walks to a corner by its plot number. Its grove is built on the way if it is not there yet. */
  function goToPlot(plot: number, focusCard: boolean): void {
    const pl = plotPlace(plot);
    card.hidden = true;
    tourAt = plot;
    pendingCard = { plot, focus: focusCard };
    void ask([pl.grove]);
    const aim = aimOf(pl);
    glideTo(pl.vx, pl.vz, aim.x, aim.z, () => {
      const c = byPlot.get(plot);
      if (c && pendingCard?.plot === plot) {
        pendingCard = null;
        openCard(c, focusCard);
      }
    });
  }
  function goTo(slug: string, focusCard = false): void {
    for (const p of byPlot.values()) {
      if (p.slug === slug) {
        goToPlot(p.plot, focusCard);
        return;
      }
    }
    // Somewhere further out: ask where it is, then walk there.
    openCard('walking', false);
    getJson<{ plot: number }>(`/api/groves/find/${encodeURIComponent(slug)}`)
      .then((r) => goToPlot(r.plot, focusCard))
      .catch(() => closeCard());
  }
  function goToFeature(n: number, focusCard = false): void {
    const g = groveCenter(n);
    const kind = featureOf(n, count);
    card.hidden = true;
    pendingCard = null;
    const r = FEATURE_R[kind] + 1.6;
    const a = Math.atan2(pos.z - g.z, pos.x - g.x);
    glideTo(g.x + Math.cos(a) * r, g.z + Math.sin(a) * r, g.x, g.z, () => openCard(kind === 'pond' ? 'pond' : 'well', focusCard));
  }

  // Walking on and back follows the lamps around each grove's round path, then on to the next grove.
  const tour: number[] = [];
  {
    const seatAngle = (seat: number): number => (seat < 18 ? 10 + 20 * seat : 30 + 60 * (seat - 18));
    for (let g = 0; g < count; g++) {
      const here: { plot: number; a: number }[] = [];
      for (let s = 0; s < GROVE_SIZE; s++) {
        const plot = g * GROVE_SIZE + s + 1;
        if (occupied[plot - 1]) here.push({ plot, a: seatAngle(seatOfSlot(s)) });
      }
      here.sort((a, b) => a.a - b.a);
      for (const h of here) tour.push(h.plot);
    }
  }
  function stepAlong(delta: number): void {
    if (!tour.length) return;
    let i = tour.indexOf(tourAt);
    if (i < 0) {
      // Start from the lamp nearest to where the visitor stands.
      let best = Infinity;
      tour.forEach((plot, k) => {
        if (groveOfPlot(plot) !== groveIndex(cellAt(pos.x, pos.z).q, cellAt(pos.x, pos.z).r) && best < Infinity) return;
        const pl = plotPlace(plot);
        const d = (pl.vx - pos.x) ** 2 + (pl.vz - pos.z) ** 2;
        if (d < best) {
          best = d;
          i = k;
        }
      });
      if (delta > 0) i -= 1;
    }
    i = Math.max(0, Math.min(tour.length - 1, i + delta));
    goToPlot(tour[i], false);
  }

  // ---------- picking: nearest lamp to the pointer, in screen space ----------

  const v = new Vector3();
  type Hit = Placed | { feature: number };
  function pick(clientX: number, clientY: number, radius: number): Hit | null {
    const rect = canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    let best: Hit | null = null;
    let bestScore = Infinity;
    const test = (x: number, y: number, z: number, target: Hit, reach: number) => {
      const dx = x - pos.x;
      const dz = z - pos.z;
      const dist2 = dx * dx + dz * dz;
      if (dist2 > 110 * 110) return;
      v.set(x, y, z).project(camera);
      if (v.z > 1 || v.z < -1) return;
      const sx = (v.x * 0.5 + 0.5) * rect.width;
      const sy = (-v.y * 0.5 + 0.5) * rect.height;
      const d = Math.hypot(sx - px, sy - py);
      // Near lamps are bigger on screen, so they get a wider reach.
      const r = Math.max(reach, Math.min(120, (reach * 14) / Math.sqrt(dist2 + 1)));
      if (d > r) return;
      const score = d + Math.sqrt(dist2) * 0.4;
      if (score < bestScore) {
        bestScore = score;
        best = target;
      }
    };
    for (const c of byPlot.values()) test(c.x, c.lightY * 0.8, c.z, c, radius);
    for (const ch of chunks.values()) {
      if (ch.feature !== 'well' && ch.feature !== 'pond') continue;
      const g = groveCenter(ch.n);
      test(g.x, ch.feature === 'well' ? 1.4 : 0.2, g.z, { feature: ch.n }, radius);
    }
    return best;
  }

  // ---------- input ----------

  let drag: { id: number; x: number; y: number; moved: number; touch: boolean } | null = null;
  canvas.addEventListener('pointerdown', (e) => {
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, touch: e.pointerType === 'touch' };
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {}
  });
  canvas.addEventListener('pointermove', (e) => {
    if (drag && drag.id === e.pointerId) {
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      drag.moved += Math.abs(dx) + Math.abs(dy);
      drag.x = e.clientX;
      drag.y = e.clientY;
      if (drag.moved > 6) {
        yaw += dx * 0.005;
        if (!drag.touch) pitch = Math.max(-0.7, Math.min(0.6, pitch + dy * 0.004));
        lastLook = clock;
        if (glide) {
          glide = null; // the visitor took over; stay where the glide had got to
          nearDirty = true;
        }
      }
    } else if (e.pointerType === 'mouse') {
      canvas.classList.toggle('over-lamp', !!pick(e.clientX, e.clientY, 26));
    }
  });
  const endDrag = (e: PointerEvent) => {
    if (!drag || drag.id !== e.pointerId) return;
    const wasClick = drag.moved <= 6;
    const touch = drag.touch;
    drag = null;
    if (!wasClick || e.type === 'pointercancel') return;
    const hit = pick(e.clientX, e.clientY, touch ? 44 : 28);
    if (!hit) return;
    if ('feature' in hit) goToFeature(hit.feature);
    else goToPlot(hit.plot, false);
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  canvas.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
      keys.add(e.key);
      e.preventDefault();
    }
  });
  canvas.addEventListener('keyup', (e) => keys.delete(e.key));
  canvas.addEventListener('blur', () => keys.clear());

  stage.querySelector('#garden-forward')?.addEventListener('click', () => stepAlong(1));
  stage.querySelector('#garden-backward')?.addEventListener('click', () => stepAlong(-1));
  stage.querySelector('#garden-well')?.addEventListener('click', () => goToFeature(0, true));

  // ---------- name labels for the corners close by ----------

  const labels: HTMLElement[] = [];
  for (let i = 0; i < 6; i++) {
    const el = document.createElement('div');
    el.className = 'garden-label';
    el.setAttribute('aria-hidden', 'true'); // the same names are in the list under the canvas
    el.hidden = true;
    stage.append(el);
    labels.push(el);
  }
  const _bn = new Vector3();
  const _bc = new Vector3();
  const _bt = new Vector3();
  /** Is this corner's painted board close, facing the visitor, and in view? */
  function boardReadable(c: Placed): boolean {
    const s = c.sign;
    if (!s || signs.shown(c.plot) < 0.6) return false;
    _bc.set((s[0] + s[6]) / 2, (s[1] + s[7]) / 2, (s[2] + s[8]) / 2);
    if (_bc.distanceTo(pos) > 7.5) return false;
    // the board's normal: (bottom-right − bottom-left) × (top-left − bottom-left)
    _bn.set(s[3] - s[0], s[4] - s[1], s[5] - s[2]).cross(_bt.set(s[9] - s[0], s[10] - s[1], s[11] - s[2])).normalize();
    const facing = _bn.dot(_bt.copy(pos).sub(_bc).normalize());
    if (facing < 0.35) return false;
    _bt.copy(_bc).project(camera);
    if (!(_bt.z > -1 && _bt.z < 1 && Math.abs(_bt.x) < 0.98 && Math.abs(_bt.y) < 0.98)) return false;
    // … and large enough on this screen to be read: about 150 px across, whatever the window or the phone.
    const ax = _bt.set(s[0], s[1], s[2]).project(camera).x;
    const bx = _bn.set(s[3], s[4], s[5]).project(camera).x;
    return Math.abs(bx - ax) * 0.5 * canvas.clientWidth >= 150;
  }
  function placeLabels(): void {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const near: { c: Placed; d: number }[] = [];
    for (const c of byPlot.values()) {
      const d = (c.x - pos.x) ** 2 + (c.z - pos.z) ** 2;
      if (d < 20 * 20) near.push({ c, d });
    }
    near.sort((a, b) => a.d - b.d);
    let used = 0;
    for (const { c } of near) {
      if (used >= labels.length) break;
      v.set(c.perch.x, c.perch.y + 0.5, c.perch.z).project(camera);
      if (v.z > 1 || v.z < -1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05) continue;
      const el = labels[used++];
      if (el.textContent !== c.name) el.textContent = c.name;
      el.hidden = false;
      // Up close the name is on the board; the floating label steps back (it returns as soon as the board is
      // out of reach, edge-on, or behind the visitor).
      el.classList.toggle('at-board', boardReadable(c));
      el.style.transform = `translate(-50%, -100%) translate(${((v.x * 0.5 + 0.5) * w).toFixed(1)}px, ${((-v.y * 0.5 + 0.5) * h).toFixed(1)}px)`;
    }
    for (let i = used; i < labels.length; i++) labels[i].hidden = true;
  }

  /** The corners whose boards may carry a painted name: those of the groves built in full detail. */
  function* signHomes(): Generator<Placed> {
    for (const ch of chunks.values()) if (ch.lod === 0) yield* ch.placed;
  }

  // ---------- lamplight: real lights for the few lamps nearest the visitor ----------

  function tendLights(dt: number): void {
    const want: { p: Placed; d: number }[] = [];
    for (const p of byPlot.values()) {
      const d = (p.x - pos.x) ** 2 + (p.z - pos.z) ** 2;
      if (d < 34 * 34) want.push({ p, d });
    }
    want.sort((a, b) => a.d - b.d);
    const n = quality.lights;
    const chosen = new Set(want.slice(0, n).map((w) => w.p.plot));
    const lit = new Set<number>();
    for (let i = 0; i < lamps.length; i++) {
      const L = lamps[i];
      L.light.visible = i < n;
      if (i >= n) continue;
      const home = L.home ? byPlot.get(L.home.plot) || null : null;
      const keep = !!home && chosen.has(home.plot);
      if (keep) {
        L.home = home;
        lit.add(home!.plot);
      }
      L.k += ((keep ? 1 : 0) - L.k) * Math.min(1, dt * 3.5);
      if (!keep && L.k < 0.03) L.home = null;
    }
    for (const L of lamps.slice(0, n)) {
      if (L.home) continue;
      const next = want.find((w) => chosen.has(w.p.plot) && !lit.has(w.p.plot));
      if (!next) break;
      L.home = next.p;
      L.k = 0;
      lit.add(next.p.plot);
    }
    for (const L of lamps.slice(0, n)) {
      const h = L.home;
      if (!h) {
        L.light.intensity = 0;
        continue;
      }
      const e = Math.min(1, h.b + h.bump) + 0.3 * h.pulse;
      L.light.color.copy(lightOf[h.state] || lightOf.resting);
      L.light.position.set(h.x, h.lightY + 0.1, h.z);
      L.light.intensity = (5 + 9 * e) * L.k;
    }
  }

  // ---------- quality, size, stats ----------

  let w = 800;
  let h = 500;
  function applyQuality(q: Quality): void {
    const changedMirror = q.mirror !== ctx.mirror;
    quality = q;
    ctx.mirror = q.mirror;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatio));
    renderer.shadowMap.enabled = q.shadows > 0;
    moon.castShadow = q.shadows > 0;
    if (q.shadows) {
      moon.shadow.mapSize.set(q.shadows, q.shadows);
      moon.shadow.map?.dispose();
      moon.shadow.map = null as any;
    }
    post.dispose();
    post = makeComposer(renderer, scene, camera, q, w, h);
    if (changedMirror) for (const n of [...chunks.keys()]) removeChunk(n);
    nearDirty = true;
    resize();
  }
  function resize(): void {
    w = holder.clientWidth || 800;
    h = holder.clientHeight || 500;
    renderer.setSize(w, h, false);
    post.composer.setPixelRatio(renderer.getPixelRatio());
    post.composer.setSize(w, h);
    camera.aspect = w / h;
    camera.fov = w < h ? 74 : 62;
    camera.updateProjectionMatrix();
    glowMat.uniforms.scale.value = (h * renderer.getPixelRatio()) / (2 * Math.tan((camera.fov * Math.PI) / 360));
  }
  new ResizeObserver(resize).observe(holder);
  applyQuality(quality);

  // ---------- frame loop ----------

  let clock = 0;
  let frames = 0;
  let readyAt = -1;
  let lastCell = '';
  const stat = { frame: 0, cpu: 0, calls: 0, triangles: 0, n: 0, slow: 0 };
  function update(dt: number): void {
    clock += dt;
    if (glide) {
      glide.t = Math.min(1, glide.t + dt / glide.dur);
      const k = glide.t * glide.t * (3 - 2 * glide.t);
      pos.lerpVectors(glide.from, glide.to, k);
      pos.y += Math.sin(Math.PI * k) * glide.lift;
      yaw = glide.yaw0 + (glide.yaw1 - glide.yaw0) * k;
      pitch += (REST_PITCH + (glide.lift > 1 ? -0.2 * Math.sin(Math.PI * k) : 0) - pitch) * Math.min(1, dt * 3);
      if (glide.t >= 1) {
        const done = glide.done;
        glide = null;
        done();
      }
    } else {
      let moving = 0;
      if (keys.has('ArrowUp')) moving += 1;
      if (keys.has('ArrowDown')) moving -= 1;
      if (keys.has('ArrowLeft')) { yaw += 1.7 * dt; lastLook = clock; }
      if (keys.has('ArrowRight')) { yaw -= 1.7 * dt; lastLook = clock; }
      if (moving) {
        if (!card.hidden) card.hidden = true;
        pendingCard = null;
        const step = moving * (o.reducedMotion ? 4 : 5) * dt;
        pos.x += -Math.sin(yaw) * step;
        pos.z += -Math.cos(yaw) * step;
        const kk = Math.min(1, dt * 6);
        pos.y += (EYE - pos.y) * kk;
        pitch += (0 - pitch) * Math.min(1, dt * 2);
        // Keep out of the well, the ponds and the old trees, and inside the woods' edge.
        for (const ch of chunks.values()) {
          if (ch.feature === 'woods') continue;
          const g = groveCenter(ch.n);
          const r = ch.feature === 'pond' ? POND_R + 0.9 : ch.feature === 'well' ? 2.3 : 1.7;
          const dx = pos.x - g.x;
          const dz = pos.z - g.z;
          const d = Math.hypot(dx, dz);
          if (d < r && d > 1e-4) {
            pos.x = g.x + (dx / d) * r;
            pos.z = g.z + (dz / d) * r;
          }
        }
        const edge = (Math.sqrt(count / 3) + 1.2) * GROVE_SPACING;
        const d0 = Math.hypot(pos.x, pos.z);
        if (d0 > edge) {
          pos.x *= edge / d0;
          pos.z *= edge / d0;
        }
      }
    }
    camera.position.copy(pos);
    camera.rotation.set(pitch, yaw, 0);
    // The haze lies in the garden; seen from above (the opening overlook, a long glide) there is less of it in the way.
    const up = Math.min(1, Math.max(0, (pos.y - 4) / 50));
    (scene.fog as FogExp2).density = 0.0105 * (1 - 0.52 * up * up * (3 - 2 * up));

    // The moon's shadow follows the visitor.
    const sx = Math.round(pos.x / 2) * 2;
    const sz = Math.round(pos.z / 2) * 2;
    moon.target.position.set(sx, 0, sz);
    moon.position.set(sx + MOON_LIGHT.x * 130, MOON_LIGHT.y * 130, sz + MOON_LIGHT.z * 130);

    const cell = cellAt(pos.x, pos.z);
    const key = `${cell.q},${cell.r},${Math.round(pos.x / 6)},${Math.round(pos.z / 6)}`;
    if (key !== lastCell) {
      lastCell = key;
      nearDirty = true;
      farDirty = true;
    }
    if (nearDirty) tendNear();
    if (farDirty) tendFar();
    tendLights(dt);
    signs.update(signHomes(), pos, dt, clock);
    if (!o.reducedMotion) {
      U.uTime.value = clock;
      moveFlies(dt, clock);
      moveCranes(dt, clock);
    } else if (cranes.length) moveCranes(0, 0);
  }

  let raf = 0;
  let last = performance.now();
  function frame(now: number): void {
    raf = requestAnimationFrame(frame);
    const real = now - last;
    const dt = Math.min(0.05, real / 1000);
    last = now;
    const t0 = performance.now();
    renderer.info.reset();
    update(dt);
    post.composer.render(dt);
    if (frames++ % 3 === 0) placeLabels();
    // Numbers for tuning (and for the screenshots script): a short running average.
    const cpu = performance.now() - t0;
    stat.n = Math.min(stat.n + 1, 30);
    stat.frame += (real - stat.frame) / stat.n;
    stat.cpu += (cpu - stat.cpu) / stat.n;
    stat.calls = renderer.info.render.calls;
    stat.triangles = renderer.info.render.triangles;
    if (pending === 0 && readyAt < 0) readyAt = frames + 3;
    if (frames === readyAt) document.documentElement.dataset.garden = 'ready';
    // A device that cannot keep up gets a lighter garden, once, rather than a slideshow.
    if (!asked && readyAt > 0 && frames > readyAt + 20 && !glide) {
      stat.slow = real > 45 ? stat.slow + 1 : Math.max(0, stat.slow - 2);
      if (stat.slow > 45 && quality.name !== 'low') {
        stat.slow = 0;
        applyQuality(QUALITY[quality.name === 'high' ? 'medium' : 'low']);
      }
    }
  }
  document.addEventListener('visibilitychange', () => {
    cancelAnimationFrame(raf);
    if (!document.hidden) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  });

  if (startPlace?.plot) {
    const pl = plotPlace(startPlace.plot);
    pos.set(pl.vx, EYE, pl.vz);
    const aim = aimOf(pl);
    yaw = yawToward(pl.vx, pl.vz, aim.x, aim.z);
    pitch = REST_PITCH;
    tourAt = startPlace.plot;
    pendingCard = { plot: startPlace.plot, focus: false };
  }
  // Fetch the first groves before the first frame, so the garden does not open empty.
  {
    const c = cellAt(pos.x, pos.z);
    const here = groveIndex(c.q, c.r);
    await ask([here < count ? here : 0]);
  }
  raf = requestAnimationFrame(frame);

  // For tuning and for scripts/garden-shots.mjs. Read-only numbers and the same moves the buttons make.
  (window as any).__garden = {
    stats: () => ({
      quality: quality.name, frameMs: +stat.frame.toFixed(1), cpuMs: +stat.cpu.toFixed(1), calls: stat.calls, triangles: stat.triangles,
      groves: count, corners: summary.total, chunks: [...chunks.values()].map((c) => `${c.n}:${c.lod}`), chunkTriangles: [...chunks.values()].reduce((s, c) => s + c.triangles, 0),
      farTrees: farTrees.reduce((s, m) => s + m.count, 0), midTrees: midTrees.reduce((s, m) => s + m.count, 0), farPlants: farPlantMesh.count, cranes: cranes.length, pending, pixelRatio: renderer.getPixelRatio(), size: [w, h],
      geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, signs: signs.stats(),
    }),
    view: (x: number, y: number, z: number, lookX: number, lookZ: number, p = 0) => {
      glide = null;
      pos.set(x, y, z);
      yaw = yawToward(x, z, lookX, lookZ);
      pitch = p;
      nearDirty = true;
    },
    quality: (name: Quality['name']) => applyQuality(QUALITY[name]),
    goTo,
    goToPlot,
    place: (plot: number) => plotPlace(plot),
  };

  return { goTo };
}
