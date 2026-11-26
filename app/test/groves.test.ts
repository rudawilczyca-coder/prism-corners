import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  GROVE_SIZE, GROVE_SPACING, cellAt, groveCell, groveCenter, groveIndex, groveNeighbours, groveOfPlot, groveParent,
  grovesNear, packSlot, plotPlace, unpackSlot,
} from '../src/shared/layout';
import { act, env, get, mockTurnstile, plant, plantLive } from './helpers';

// The grove layout (pure maths) and the grove API (over HTTP, local D1).

beforeEach(() => {
  vi.restoreAllMocks();
  mockTurnstile();
});

describe('grove layout', () => {
  it('numbers the honeycomb outward, ring by ring, and can find a cell again', () => {
    expect(groveCell(0)).toEqual({ q: 0, r: 0 });
    const seen = new Set<string>();
    for (let n = 0; n < 400; n++) {
      const c = groveCell(n);
      const key = `${c.q},${c.r}`;
      expect(seen.has(key), `grove ${n} reuses a cell`).toBe(false);
      seen.add(key);
      expect(groveIndex(c.q, c.r)).toBe(n);
      const ring = Math.max(Math.abs(c.q), Math.abs(c.r), Math.abs(c.q + c.r));
      // ring k holds indices 3k(k-1)+1 … 3k(k+1)
      if (n > 0) {
        expect(n).toBeGreaterThan(3 * ring * (ring - 1));
        expect(n).toBeLessThanOrEqual(3 * ring * (ring + 1));
      }
      const p = groveCenter(n);
      expect(cellAt(p.x, p.z)).toEqual(c);
    }
  });

  it('branches every grove from an older neighbour, one step away', () => {
    for (let n = 1; n < 400; n++) {
      const parent = groveParent(n);
      expect(parent).toBeGreaterThanOrEqual(0);
      expect(parent).toBeLessThan(n);
      expect(groveNeighbours(n)).toContain(parent);
      const a = groveCenter(n);
      const b = groveCenter(parent);
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeCloseTo(GROVE_SPACING, 6);
    }
    // Following parents always ends at the well.
    let n = 399;
    let steps = 0;
    while (n > 0 && steps++ < 100) n = groveParent(n);
    expect(n).toBe(0);
  });

  it('gives every plot its own fixed place, with room around each lamp', () => {
    const places = [];
    for (let plot = 1; plot <= 2400; plot++) {
      const p = plotPlace(plot);
      expect(p.grove).toBe(Math.floor((plot - 1) / GROVE_SIZE));
      expect(plotPlace(plot)).toEqual(p); // the same every time
      const c = groveCenter(p.grove);
      expect(Math.hypot(p.x - c.x, p.z - c.z)).toBeLessThan(GROVE_SPACING / 2 - 6);
      places.push(p);
    }
    // No two lamps closer than 4 m: checked within each grove and against the next groves' lamps.
    let closest = Infinity;
    for (let i = 0; i < places.length; i++) {
      for (let j = i + 1; j < Math.min(places.length, i + GROVE_SIZE * 8); j++) {
        closest = Math.min(closest, Math.hypot(places[i].x - places[j].x, places[i].z - places[j].z));
      }
    }
    expect(closest).toBeGreaterThan(4);
    // Each grove uses each of its 24 seats once.
    const seats = new Set(places.slice(0, GROVE_SIZE).map((p) => p.seat));
    expect(seats.size).toBe(GROVE_SIZE);
  });

  it('lists the groves around a point, nearest first, and only ones that exist', () => {
    expect(grovesNear(0, 0, 10, 5)).toEqual([0]);
    const near = grovesNear(0, 0, GROVE_SPACING + 1, 100);
    expect(near[0]).toBe(0);
    expect([...near].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(grovesNear(0, 0, GROVE_SPACING + 1, 3).sort()).toEqual([0, 1, 2]);
    const far = groveCenter(40);
    expect(grovesNear(far.x + 3, far.z - 2, 20, 100)).toEqual([40]);
    expect(grovesNear(far.x, far.z, 20, 30)).toEqual([]);
  });

  it('packs a slot into one character and back', () => {
    for (const state of ['resting', 'moving', 'at_home'] as const) {
      for (const [cranes, level] of [[0, 0], [1, 1], [9, 1], [10, 2], [150, 3], [5000, 4]]) {
        expect(unpackSlot(packSlot(state, cranes))).toEqual({ state, level });
      }
    }
    expect(unpackSlot('-')).toBeNull();
  });
});

async function seed(count: number): Promise<void> {
  const stmts = [];
  for (let i = 1; i <= count; i++) {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO corners (slug, companion_name, state, plant, status, edit_token_hash, plot, created_at, updated_at, approved_at)
         VALUES (?, ?, ?, 'fern', 'live', ?, ?, 1, 1, 1)`,
      ).bind(`seeded-${i}`, `Seeded ${i}`, i % 3 === 0 ? 'moving' : 'resting', `hash-${i}`, i),
    );
  }
  await env.DB.batch(stmts);
}

describe('grove API', () => {
  it('serves the garden grove by grove, with a brief summary of all of it', async () => {
    await seed(30); // one full grove and six corners of the next
    await env.DB.prepare("INSERT INTO cranes (corner_id, day, count, last_at) SELECT id, '2026-11-24', 25, ? FROM corners WHERE slug = 'seeded-2'")
      .bind(Math.floor(Date.now() / 1000) - 60)
      .run();

    const sum = (await (await get('/api/groves')).json()) as any;
    expect(sum.ok).toBe(true);
    expect(sum.size).toBe(24);
    expect(sum.groves).toBe(2);
    expect(sum.total).toBe(30);
    expect(sum.slots).toHaveLength(2);
    expect(sum.slots[0]).toHaveLength(24);
    expect(sum.slots[0]).not.toContain('-');
    expect(sum.slots[1].replace(/-/g, '')).toHaveLength(6);
    expect(unpackSlot(sum.slots[0][1])).toEqual({ state: 'resting', level: 2 }); // plot 2: 25 cranes
    expect(unpackSlot(sum.slots[0][2])).toEqual({ state: 'moving', level: 0 }); // plot 3

    const g0 = (await (await get('/api/groves/0')).json()) as any;
    expect(g0.grove).toBe(0);
    expect(g0.corners.map((c: any) => c.plot)).toEqual(Array.from({ length: 24 }, (_, i) => i + 1));
    const two = g0.corners.find((c: any) => c.slug === 'seeded-2');
    expect(two).toMatchObject({ name: 'Seeded 2', state: 'resting', plant: 'fern', cranes: 25, recent: true });
    expect(Object.keys(two).sort()).toEqual(['cranes', 'name', 'plant', 'plot', 'recent', 'slug', 'state']);

    const g1 = (await (await get('/api/groves/1')).json()) as any;
    expect(g1.corners.map((c: any) => c.plot)).toEqual([25, 26, 27, 28, 29, 30]);
    const c1 = groveCenter(1);
    expect(g1.x).toBeCloseTo(c1.x, 1);
    expect(g1.z).toBeCloseTo(c1.z, 1);

    // A grove nobody has reached yet is empty, not an error; nonsense is a 404.
    const g9 = await get('/api/groves/9');
    expect(g9.status).toBe(200);
    expect(((await g9.json()) as any).corners).toEqual([]);
    expect((await get('/api/groves/-1')).status).toBe(404);
    expect((await get('/api/groves/abc')).status).toBe(404);
    expect((await get('/api/groves/1234567')).status).toBe(404);
    expect(g9.headers.get('cache-control')).toContain('max-age=30');
  });

  it('answers "what is near here?" with existing groves only', async () => {
    const near = (await (await get('/api/groves?near=0,0&radius=60')).json()) as any;
    expect(near.ok).toBe(true);
    expect(near.count).toBe(2);
    expect(near.groves.map((g: any) => g.grove)).toEqual([0, 1]);
    expect(near.groves[0].corners).toHaveLength(24);
    expect(near.groves[1].corners).toHaveLength(6);

    const c1 = groveCenter(1);
    const tight = (await (await get(`/api/groves?near=${c1.x.toFixed(1)},${c1.z.toFixed(1)}&radius=5`)).json()) as any;
    expect(tight.groves.map((g: any) => g.grove)).toEqual([1]);

    const nowhere = (await (await get('/api/groves?near=4000,4000&radius=50')).json()) as any;
    expect(nowhere.groves).toEqual([]);

    for (const bad of ['near=here', 'near=1,2,3', 'near=0,0&radius=-4', 'near=0,0&radius=x', 'near=1e9,0']) {
      expect((await get('/api/groves?' + bad)).status, bad).toBe(400);
    }
    // A huge radius is clamped, not obeyed.
    const wide = (await (await get('/api/groves?near=0,0&radius=99999')).json()) as any;
    expect(wide.groves.length).toBeLessThanOrEqual(12);
  });

  it('tells a corner page where its corner is, and keeps that place for good', async () => {
    const found = (await (await get('/api/groves/find/seeded-30')).json()) as any;
    expect(found).toMatchObject({ ok: true, slug: 'seeded-30', plot: 30, grove: 1, slot: 5 });
    const p = plotPlace(30);
    expect(found.x).toBeCloseTo(p.x, 1);
    expect(found.z).toBeCloseTo(p.z, 1);
    expect((await get('/api/groves/find/no-such-corner')).status).toBe(404);

    // A corner planted through the front door gets the next plot, in the grove that plot belongs to.
    const fresh = await plantLive({ companion_name: 'Grove Newcomer' });
    const place = (await (await get(`/api/groves/find/${fresh.slug}`)).json()) as any;
    expect(place.plot).toBe(31);
    expect(place.grove).toBe(groveOfPlot(31));
    const g1 = (await (await get('/api/groves/1')).json()) as any;
    expect(g1.corners.map((c: any) => c.slug)).toContain(fresh.slug);

    // Its page links to the garden at that corner.
    expect(await (await get(`/c/${fresh.slug}`)).text()).toContain(`/garden?at=${fresh.slug}`);
  });

  it('never shows what is not live, and never moves the others when a corner goes', async () => {
    const waiting = await plant({ companion_name: 'Still Waiting' });
    expect((await get(`/api/groves/find/${waiting.slug}`)).status).toBe(404);
    for (const path of ['/api/groves/0', '/api/groves/1', '/api/groves?near=0,0&radius=100']) {
      expect(await (await get(path)).text(), path).not.toContain(waiting.slug);
    }

    const before = (await (await get('/api/groves/find/seeded-12')).json()) as any;
    const gone = await env.DB.prepare("SELECT id FROM corners WHERE slug = 'seeded-5'").first<{ id: number }>();
    expect((await act('corner', gone!.id, 'hide', { reason_code: 'other', reason_text: 'test' })).status).toBe(200);

    const g0 = (await (await get('/api/groves/0')).json()) as any;
    expect(g0.corners.map((c: any) => c.slug)).not.toContain('seeded-5');
    expect(g0.corners).toHaveLength(23);
    expect((await get('/api/groves/find/seeded-5')).status).toBe(404);
    const sum = (await (await get('/api/groves')).json()) as any;
    expect(sum.slots[0][4]).toBe('-'); // plot 5's slot is dark now
    expect(sum.groves).toBe(2);
    expect((await (await get('/api/groves/find/seeded-12')).json()) as any).toEqual(before);
  });

  it('lets only the garden page compile WebAssembly, and keeps the rest of the policy', async () => {
    const garden = (await get('/garden')).headers.get('content-security-policy')!;
    expect(garden).toContain("script-src 'self' 'wasm-unsafe-eval'");
    expect(garden).toContain("default-src 'self'");
    expect(garden).toContain("object-src 'none'");
    expect(garden).not.toContain("'unsafe-eval'");
    expect(garden).not.toContain("'unsafe-inline'");
    for (const path of ['/', '/corners', '/plant', '/c/seeded-1', '/api/groves']) {
      expect((await get(path)).headers.get('content-security-policy'), path).not.toContain('wasm');
    }
  });

  it('keeps the plain garden list short and points to the full list', async () => {
    const few = await (await get('/garden')).text();
    expect(few).toContain('Seeded 1<');
    expect(few).toContain('Grove Newcomer');
    expect(few).not.toContain('Browse all corners');
    const stmts = [];
    for (let i = 100; i < 130; i++) {
      stmts.push(
        env.DB.prepare(
          `INSERT INTO corners (slug, companion_name, state, plant, status, edit_token_hash, plot, created_at, updated_at, approved_at)
           VALUES (?, ?, 'at_home', 'moss', 'live', ?, ?, 1, 1, 1)`,
        ).bind(`later-${i}`, `Later ${i}`, `later-hash-${i}`, i),
      );
    }
    await env.DB.batch(stmts);
    const many = await (await get('/garden')).text();
    expect(many).toContain('Browse all corners');
    expect(many).toContain('Seeded 1<');
    expect(many).not.toContain('Later 129');
    // The summary grows to the grove of the highest plot.
    expect(((await (await get('/api/groves')).json()) as any).groves).toBe(Math.ceil(129 / 24));
  });

  it('finds corners by name on the list page', async () => {
    const hit = await (await get('/corners?q=Newcomer')).text();
    expect(hit).toContain('Grove Newcomer');
    expect(hit).not.toContain('Seeded 7');
    expect(await (await get('/corners?q=later+12')).text()).toContain('Later 12');
    const none = await (await get('/corners?q=zzzz-nobody')).text();
    expect(none).toContain('No corner with that name');
    // % and _ are plain characters, and markup is escaped.
    expect(await (await get('/corners?q=%25')).text()).toContain('No corner with that name');
    const odd = await (await get('/corners?q=' + encodeURIComponent('"><script>x</script>'))).text();
    expect(odd).not.toContain('<script>x</script>');
  });
});
