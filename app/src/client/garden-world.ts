// The things that are the same wherever you stand: sky, moon, far hills, ground, the shared materials
// (with wind and low-lying fog patched in), the water, and the post-processing chain.

import {
  AdditiveBlending, BackSide, BufferGeometry, CanvasTexture, Color, DoubleSide, Float32BufferAttribute, HalfFloatType,
  IcosahedronGeometry, Material, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, Points,
  RepeatWrapping, SRGBColorSpace, Scene, ShaderMaterial, SphereGeometry, Texture, TextureLoader, Vector2, Vector3,
  WebGLRenderTarget, WebGLRenderer,
} from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const FOG = 0x3a3157;
export const WEST = new Vector3(-60, 0, -40).normalize(); // where the last warm light is
export const MOON_DIR = new Vector3(-0.42, 0.3, -0.8).normalize();
// The moonlight comes from the moon's side of the sky but from higher up than the moon hangs, or the woods
// around each grove would keep every clearing in shade.
export const MOON_LIGHT = new Vector3(-0.345, 0.67, -0.658).normalize();
export const TINT: Record<string, number> = { resting: 0xffb454, moving: 0xcfe2ff, at_home: 0xcfe07a };

/** Shared by every patched material. */
export const U = {
  uTime: { value: 0 },
  uWarm: { value: new Color(0xf0a070) },
  uWest: { value: WEST.clone() },
  uMoon: { value: MOON_DIR.clone() },
};

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- wind + low fog, patched into three's own materials ----------

const NOISE = `
float gHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float gNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(gHash(i), gHash(i + vec2(1.0, 0.0)), f.x), mix(gHash(i + vec2(0.0, 1.0)), gHash(i + vec2(1.0, 1.0)), f.x), f.y);
}`;

// Fog that lies low: thicker near the ground, thinner above the lamps, and warm toward the west.
const FOG_FRAGMENT = `
#ifdef USE_FOG
  float gH = exp(-max(vWPos.y, 0.0) * 0.14);
  float gD = vFogDepth * fogDensity;
  float fogFactor = 1.0 - exp(-gD * gD * (0.55 + 1.15 * gH));
  fogFactor = clamp(fogFactor + gH * 0.07 * smoothstep(10.0, 70.0, vFogDepth), 0.0, 1.0);
  vec3 gView = normalize(vWPos - cameraPosition);
  float gToward = max(0.0, dot(normalize(gView.xz + vec2(1e-5)), uWest.xz));
  vec3 gFog = mix(fogColor, uWarm, pow(gToward, 3.0) * 0.3);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, gFog, fogFactor);
#endif`;

export interface DuskOpts { wind?: boolean; ground?: boolean }

/** Adds wind sway (for geometry with a `wind` attribute) and the low fog to a built-in material. */
export function dusk<T extends Material>(mat: T, o: DuskOpts = {}): T {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = U.uTime;
    shader.uniforms.uWarm = U.uWarm;
    shader.uniforms.uWest = U.uWest;
    shader.uniforms.uMoon = U.uMoon;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTime;\nvarying vec3 vWPos;\n${o.wind ? 'attribute float wind;\nvarying float vLeaf;' : ''}`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        ${
          o.wind
            ? `vLeaf = wind;
        if (wind > 0.0) {
          float gPh = position.x * 0.31 + position.z * 0.23;
          float gGust = sin(uTime * 1.1 + gPh) + 0.45 * sin(uTime * 2.7 + gPh * 2.1) + 0.6 * sin(uTime * 0.37 + gPh * 0.21);
          float gAmp = wind * (1.0 + position.y * 0.22);
          transformed.x += gAmp * (0.03 * gGust + 0.015);
          transformed.z += gAmp * 0.02 * sin(uTime * 1.6 + gPh * 1.3);
          transformed.y -= gAmp * 0.006 * abs(gGust);
        }`
            : ''
        }`,
      )
      .replace(
        '#include <fog_vertex>',
        `#include <fog_vertex>
        vec4 gW = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          gW = instanceMatrix * gW;
        #endif
        vWPos = (modelMatrix * gW).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWPos;\nuniform vec3 uWarm;\nuniform vec3 uWest;\n${o.ground ? NOISE : ''}`)
      .replace('#include <fog_fragment>', FOG_FRAGMENT);
    if (o.wind) {
      // Leaves away from any lamp were near-black against the sky. Thin leaves at dusk are lit through, not
      // only on: a little of the sky's violet on every leaf, and real glow where the visitor looks up through
      // a canopy toward the moon or the last of the west. Trunks and stones have no sway, so they keep their dark.
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying float vLeaf;\nuniform vec3 uMoon;`)
        .replace(
          '#include <opaque_fragment>',
          `float gLeaf = smoothstep(0.12, 0.32, vLeaf);
          if (gLeaf > 0.0) {
            vec3 gV = normalize(vWPos - cameraPosition);
            float gMoon = pow(max(0.0, dot(gV, uMoon)), 6.0);
            float gWest = pow(max(0.0, dot(gV, normalize(vec3(uWest.x, 0.25, uWest.z)))), 3.0);
            float gUp = 0.16 + 0.62 * smoothstep(0.05, 0.75, gV.y);
            vec3 gThrough = vec3(0.34, 0.31, 0.62) * gUp + vec3(0.62, 0.72, 1.0) * gMoon * 0.6 + uWarm * gWest * 0.45;
            outgoingLight += diffuseColor.rgb * gThrough * gLeaf;
          }
          #include <opaque_fragment>`,
        );
    }
    if (o.ground) {
      // Break up the tiling: slow patches of lighter and darker turf, mossy here, worn there.
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float gA = gNoise(vWPos.xz * 0.06) * 0.6 + gNoise(vWPos.xz * 0.21 + 7.3) * 0.4;
        float gB = gNoise(vWPos.xz * 0.017 + 31.0);
        diffuseColor.rgb *= mix(vec3(0.62, 0.74, 0.70), vec3(1.12, 1.16, 0.96), gA) * (0.8 + 0.4 * gB);`,
      );
    }
  };
  mat.customProgramCacheKey = () => `dusk-${o.wind ? 1 : 0}-${o.ground ? 1 : 0}`;
  return mat;
}

// ---------- textures ----------

export interface Textures { gravel: Texture; gravelN: Texture; grass: Texture; grassN: Texture; waterN: Texture }

export async function loadTextures(renderer: WebGLRenderer): Promise<Textures> {
  const loader = new TextureLoader();
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const get = async (file: string, srgb: boolean): Promise<Texture> => {
    const t = await loader.loadAsync('/models/tex/' + file);
    t.wrapS = t.wrapT = RepeatWrapping;
    t.anisotropy = aniso;
    if (srgb) t.colorSpace = SRGBColorSpace;
    return t;
  };
  const [gravel, gravelN, grass, grassN, waterN] = await Promise.all([
    get('gravel_diff.webp', true), get('gravel_nor.webp', false), get('grass_diff.webp', true), get('grass_nor.webp', false), get('water_nor.webp', false),
  ]);
  return { gravel, gravelN, grass, grassN, waterN };
}

// ---------- materials ----------

export function makeMaterials(tex: Textures) {
  /** Every prop and plant: vertex colours only (albedo × baked AO), soft shading, wind. */
  const kit = dusk(new MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, side: DoubleSide }), { wind: true });
  kit.shadowSide = DoubleSide;
  /** The same, for instanced far trees (no wind attribute). */
  const far = dusk(new MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, side: DoubleSide }));
  const ground = dusk(
    new MeshStandardMaterial({ map: tex.grass, normalMap: tex.grassN, normalScale: new Vector2(0.7, 0.7), color: new Color(0.3, 0.5, 0.43), roughness: 1, metalness: 0 }),
    { ground: true },
  );
  /** Gravel. Vertex alpha feathers the edges into the grass. */
  const path = dusk(
    new MeshStandardMaterial({
      map: tex.gravel, normalMap: tex.gravelN, normalScale: new Vector2(0.9, 0.9), color: new Color(0.95, 0.86, 0.72), vertexColors: true,
      roughness: 0.95, metalness: 0, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }),
  );
  /** Lamp glass, paper lanterns, resting cranes: unlit, brighter than white, so the bloom pass finds them. */
  const glass = dusk(new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }));
  /** Pools of lamplight on the ground. */
  const pool = new MeshBasicMaterial({ map: radialTexture(), vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const paper = dusk(new MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0, side: DoubleSide, emissive: new Color(0xfff1dc), emissiveIntensity: 0.62 }));
  return { kit, far, ground, path, glass, pool, paper };
}
export type Materials = ReturnType<typeof makeMaterials>;

export function radialTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  grad.addColorStop(0.6, 'rgba(255,255,255,0.14)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new CanvasTexture(c);
}

/** Soft additive points: lamp halos near and far, stars, fireflies. */
export function glowMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { scale: { value: 600 } },
    vertexShader: `
      attribute float size;
      attribute vec3 tint;
      uniform float scale;
      varying vec3 vTint;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float d = -mv.z;
        vTint = tint * (0.3 + 0.7 * exp(-d * 0.007));
        gl_PointSize = clamp(size * scale / max(d, 0.1), 2.5, 220.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec3 vTint;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = pow(max(0.0, 1.0 - d), 2.6);
        gl_FragColor = vec4(vTint * a, 1.0);
      }`,
    blending: AdditiveBlending,
    depthWrite: false,
    transparent: true,
  });
}

// ---------- sky, stars, moon, hills, ground ----------

export function addSky(scene: Scene, glowMat: ShaderMaterial): void {
  const sky = new Mesh(
    new SphereGeometry(900, 48, 24),
    new ShaderMaterial({
      uniforms: {
        top: { value: new Color(0x15153a) }, mid: { value: new Color(0x4a3a6e) }, low: { value: new Color(FOG) }, warm: U.uWarm, west: U.uWest,
        uTime: U.uTime, moon: { value: MOON_DIR },
      },
      vertexShader: `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform vec3 top; uniform vec3 mid; uniform vec3 low; uniform vec3 warm; uniform vec3 west; uniform vec3 moon; uniform float uTime;
        varying vec3 vDir;
        ${NOISE}
        float fbm(vec2 p) { return gNoise(p) * 0.5 + gNoise(p * 2.03 + 11.0) * 0.28 + gNoise(p * 4.1 + 3.0) * 0.14 + gNoise(p * 8.3) * 0.08; }
        void main() {
          vec3 d = normalize(vDir);
          float h = max(d.y, 0.0);
          vec3 c = mix(low, mid, min(1.0, h * 3.2));
          c = mix(c, top, clamp((h - 0.22) * 1.7, 0.0, 1.0));
          float toward = max(0.0, dot(normalize(d.xz + vec2(1e-5)), west.xz));
          float glow = pow(toward, 3.0) * max(0.0, 1.0 - h * 4.2);
          c = mix(c, warm, glow * 0.85);
          // Long thin clouds, lit from below in the west and violet-grey elsewhere.
          vec2 cp = d.xz / (d.y + 0.16) * vec2(0.55, 1.5) + vec2(uTime * 0.004, 0.0);
          float cl = smoothstep(0.52, 0.8, fbm(cp)) * smoothstep(0.02, 0.14, d.y) * (1.0 - smoothstep(0.34, 0.7, d.y));
          vec3 cloud = mix(vec3(0.20, 0.17, 0.33), vec3(0.95, 0.56, 0.48), pow(toward, 2.0) * 0.8);
          c = mix(c, cloud, cl * 0.55);
          // A soft halo around the moon.
          float m = max(0.0, dot(d, moon));
          c += vec3(0.55, 0.6, 0.85) * (pow(m, 240.0) * 0.5 + pow(m, 24.0) * 0.07);
          gl_FragColor = vec4(c, 1.0);
        }`,
      side: BackSide, depthWrite: false, fog: false,
    }),
  );
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  scene.add(sky);

  const R = rng(11);
  const n = 520;
  const p = new Float32Array(n * 3);
  const t = new Float32Array(n * 3);
  const s = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = R() * Math.PI * 2;
    const e = 0.16 + R() * 1.35;
    p[i * 3] = Math.cos(a) * Math.cos(e) * 850;
    p[i * 3 + 1] = Math.sin(e) * 850;
    p[i * 3 + 2] = Math.sin(a) * Math.cos(e) * 850;
    const b = (0.35 + R() * R() * 1.5) * Math.min(1, e * 2.2);
    t[i * 3] = b * 2.6;
    t[i * 3 + 1] = b * 2.6;
    t[i * 3 + 2] = b * 3.1;
    s[i] = 3.5 + R() * 5;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(p, 3));
  g.setAttribute('tint', new Float32BufferAttribute(t, 3));
  g.setAttribute('size', new Float32BufferAttribute(s, 1));
  const stars = new Points(g, glowMat);
  stars.frustumCulled = false;
  stars.renderOrder = -9;
  scene.add(stars);

  // A thin waxing moon: a disc with a bite taken out, drawn once.
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d')!;
  x.fillStyle = '#fff';
  x.beginPath();
  x.arc(64, 64, 50, 0, Math.PI * 2);
  x.fill();
  x.globalCompositeOperation = 'destination-out';
  x.beginPath();
  x.arc(86, 54, 50, 0, Math.PI * 2);
  x.fill();
  const moon = new Mesh(
    new PlaneGeometry(58, 58),
    new MeshBasicMaterial({ map: new CanvasTexture(c), color: new Color(1.9, 1.8, 1.55), transparent: true, fog: false, depthWrite: false }),
  );
  moon.position.copy(MOON_DIR).multiplyScalar(820);
  moon.lookAt(0, 0, 0);
  moon.renderOrder = -8;
  scene.add(moon);
}

/** Far hills as three flat silhouettes, each a little closer to the colour of the haze. */
export function addHills(scene: Scene): Mesh[] {
  const out: Mesh[] = [];
  const R = rng(3);
  const base = new Color(0x1d2233);
  const haze = new Color(FOG);
  [0, 1, 2].forEach((layer) => {
    const parts: BufferGeometry[] = [];
    const n = 16 + layer * 4;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + R() * 0.35;
      const d = 430 + layer * 120 + R() * 60;
      const g = new IcosahedronGeometry(70 + R() * 70, 2);
      g.scale(1.9, 0.3 + R() * 0.32 + layer * 0.1, 1.2);
      g.rotateY(R() * 3);
      g.translate(Math.cos(a) * d, -10, Math.sin(a) * d);
      parts.push(g);
    }
    const m = new Mesh(mergeGeometries(parts, false)!, new MeshBasicMaterial({ color: base.clone().lerp(haze, 0.45 + layer * 0.22), fog: false }));
    m.renderOrder = -7 + layer * -0.1;
    m.frustumCulled = false;
    scene.add(m);
    out.push(m);
  });
  return out;
}

export function addGround(scene: Scene, mat: Material): Mesh {
  const g = new PlaneGeometry(2400, 2400, 1, 1).rotateX(-Math.PI / 2);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2400 / 5.5, uv.getY(i) * 2400 / 5.5);
  const ground = new Mesh(g, mat);
  ground.receiveShadow = true;
  ground.frustumCulled = false;
  scene.add(ground);
  return ground;
}

// ---------- water ----------

const WATER_VERT = `
  uniform mat4 textureMatrix;
  varying vec4 vUv;
  varying vec3 vW;
  void main() {
    vUv = textureMatrix * vec4(position, 1.0);
    vW = (modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
const WATER_FRAG = (mirror: boolean) => `
  uniform sampler2D tNormal;
  uniform float uTime;
  uniform vec3 deep;
  uniform vec3 sky;
  ${mirror ? 'uniform sampler2D tDiffuse;' : ''}
  varying vec4 vUv;
  varying vec3 vW;
  void main() {
    vec2 p = vW.xz * 0.16;
    vec3 n1 = texture2D(tNormal, p + vec2(uTime * 0.011, uTime * 0.007)).xyz * 2.0 - 1.0;
    vec3 n2 = texture2D(tNormal, p * 1.9 - vec2(uTime * 0.009, -uTime * 0.013)).xyz * 2.0 - 1.0;
    vec2 n = (n1.xy + n2.xy) * 0.5;
    vec3 view = normalize(cameraPosition - vW);
    float fres = pow(1.0 - max(0.0, view.y), 3.0);
    ${
      mirror
        ? 'vec4 uv = vUv; uv.xy += n * 0.035 * uv.w; vec3 refl = texture2DProj(tDiffuse, uv).rgb;'
        : 'vec3 refl = sky * (0.8 + 0.5 * n.y);'
    }
    vec3 c = mix(deep, refl, clamp(0.34 + 0.62 * fres, 0.0, 1.0));
    c += vec3(0.5, 0.55, 0.8) * pow(max(0.0, n.x * 0.5 + n.y * 0.5 + 0.02), 2.0) * 0.5 * fres;
    gl_FragColor = vec4(c, 1.0);
  }`;

/** A pond surface. With `mirror` it truly reflects the garden (one extra, small render); without, it reflects the sky's colour. */
export function makeWater(geometry: BufferGeometry, tex: Textures, mirror: boolean, size = 512): Mesh {
  const uniforms = {
    tNormal: { value: tex.waterN }, uTime: U.uTime, deep: { value: new Color(0x0b1024) }, sky: { value: new Color(0x3d3566) },
  };
  if (!mirror) {
    return new Mesh(geometry, new ShaderMaterial({ uniforms: { ...uniforms, textureMatrix: { value: null } }, vertexShader: WATER_VERT.replace('uniform mat4 textureMatrix;', '').replace('vUv = textureMatrix * vec4(position, 1.0);', 'vUv = vec4(0.0);'), fragmentShader: WATER_FRAG(false) }));
  }
  const water = new Reflector(geometry, {
    textureWidth: size, textureHeight: size, clipBias: 0.02,
    shader: { name: 'PondShader', uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, tNormal: { value: null }, uTime: { value: 0 }, deep: { value: null }, sky: { value: null } }, vertexShader: WATER_VERT, fragmentShader: WATER_FRAG(true) },
  });
  const u = (water.material as ShaderMaterial).uniforms;
  u.tNormal = uniforms.tNormal;
  u.uTime = U.uTime;
  u.deep = uniforms.deep;
  u.sky = uniforms.sky;
  // The mirror image is kept in linear, high-range colour, like the main picture.
  const rt = water.getRenderTarget();
  rt.texture.type = HalfFloatType;
  return water;
}

// ---------- post-processing ----------

export interface Quality { name: 'low' | 'medium' | 'high'; pixelRatio: number; msaa: number; bloom: boolean; shadows: number; lights: number; mirror: number; near: number; mid: number }
export const QUALITY: Record<Quality['name'], Quality> = {
  low: { name: 'low', pixelRatio: 1, msaa: 0, bloom: false, shadows: 0, lights: 3, mirror: 0, near: 40, mid: 75 },
  medium: { name: 'medium', pixelRatio: 1.25, msaa: 0, bloom: true, shadows: 1024, lights: 5, mirror: 256, near: 52, mid: 95 },
  high: { name: 'high', pixelRatio: 2, msaa: 4, bloom: true, shadows: 2048, lights: 8, mirror: 512, near: 74, mid: 130 },
};

const GRADE = {
  name: 'DuskGrade',
  uniforms: { tDiffuse: { value: null }, amount: { value: 1 } },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float amount; varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      // Split tone: violet in the shadows, a breath of amber in the lights; a gentle curve; a soft vignette.
      vec3 g = c + vec3(0.016, 0.006, 0.04) * (1.0 - smoothstep(0.0, 0.45, l)) + vec3(0.03, 0.012, -0.02) * smoothstep(0.55, 1.0, l);
      g = mix(g, g * g * (3.0 - 2.0 * g), 0.22);
      g = mix(vec3(dot(g, vec3(0.299, 0.587, 0.114))), g, 1.08);
      vec2 q = vUv - 0.5;
      g *= 1.0 - dot(q, q) * 0.62;
      gl_FragColor = vec4(mix(c, g, amount), 1.0);
    }`,
};

export function makeComposer(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, q: Quality, w: number, h: number) {
  const pr = renderer.getPixelRatio();
  const target = new WebGLRenderTarget(Math.max(2, w * pr), Math.max(2, h * pr), { type: HalfFloatType, samples: q.msaa });
  const composer = new EffectComposer(renderer, target);
  composer.setPixelRatio(pr);
  composer.setSize(w, h);
  composer.addPass(new RenderPass(scene, camera));
  let bloom: UnrealBloomPass | null = null;
  if (q.bloom) {
    // Only what is brighter than white blooms: lamp glass, paper lanterns, cranes, the moon. Nothing else in a dusk scene gets there.
    bloom = new UnrealBloomPass(new Vector2(w, h), 0.42, 0.7, 1.0);
    composer.addPass(bloom);
  }
  composer.addPass(new OutputPass()); // filmic tone mapping, then sRGB
  composer.addPass(new ShaderPass(GRADE));
  return { composer, bloom, dispose: () => { composer.dispose(); target.dispose(); } };
}
