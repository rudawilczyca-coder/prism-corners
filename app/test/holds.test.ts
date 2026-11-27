import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { admin, env, form, get, mockTurnstile, plantLive, plant, png, post } from './helpers';

beforeEach(() => {
  mockTurnstile();
});
afterEach(() => {
  vi.restoreAllMocks();
});

const hold = (type: string, id: number, reason = 'Preserved for a police request (test).') =>
  admin('/hold', { method: 'POST', headers: { 'content-type': 'application/json', 'x-gardener': 'test-gardener' }, body: JSON.stringify({ type, id, reason }) });
const release = (id: number, reason = 'Case closed (test).') =>
  admin(`/hold/${id}/release`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-gardener': 'test-gardener' }, body: JSON.stringify({ reason }) });

describe('legal hold', () => {
  it('refuses a hold without a reason, on a missing target, or without the key', async () => {
    const p = await plantLive();
    expect((await hold('corner', p.id, '   ')).status).toBe(400);
    expect((await hold('report', p.id)).status).toBe(400);
    expect((await hold('corner', 999999)).status).toBe(404);
    const anon = await post('/api/admin/hold', JSON.stringify({ type: 'corner', id: p.id, reason: 'x' }), { headers: { 'content-type': 'application/json' } });
    expect(anon.status).toBe(401);
  });

  it('keeps a held corner\'s pictures and words when the keeper deletes the corner, and frees them on release', async () => {
    const p = await plantLive({ image1: png(), alt1: 'A picture of Test Lantern' });
    const made = (await (await post(`/api/corners/${p.slug}/notes`, form({ kind: 'art', body: 'For you.', alt: 'Art', image: png(), 'cf-turnstile-response': 't' }))).json()) as any;
    const keys = (await env.DB.prepare('SELECT r2_key FROM images WHERE corner_id = ?1 OR note_id = ?2').bind(p.id, made.id).all<any>()).results.map((r) => r.r2_key);
    expect(keys.length).toBe(2);

    const h = await hold('corner', p.id);
    expect(h.status).toBe(201);
    const placed = (await h.json()) as any;
    expect(placed.objects).toBe(2);

    // the keeper deletes: the corner leaves the garden, the evidence stays
    expect((await post(`/api/edit/${p.token}/delete`, form({ confirm: 'yes' }))).status).toBe(200);
    expect((await get(`/c/${p.slug}`)).status).toBe(404);
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM corners WHERE id = ?').bind(p.id).first<any>()).n).toBe(0);
    for (const k of keys) {
      expect(await env.IMAGES.head(k)).not.toBeNull();
      expect((await get(`/img/${k}`)).status).toBe(404); // never served to the public
    }

    const list = (await (await admin('/holds')).json()) as any;
    const mine = list.holds.find((x: any) => x.id === placed.hold);
    expect(mine.objects).toBe(2);
    expect(mine.snapshot.corner.companion_name).toBe('Test Lantern');
    expect(mine.snapshot.corner.edit_token_hash).toBeUndefined();
    expect(mine.snapshot.notes[0].body).toBe('For you.');
    expect(mine.snapshot.images.length).toBe(2);

    // release finishes the keeper's deletion
    expect((await release(placed.hold, '')).status).toBe(400);
    const r = await release(placed.hold);
    expect(r.status).toBe(200);
    expect(((await r.json()) as any).deleted).toBe(2);
    for (const k of keys) expect(await env.IMAGES.head(k)).toBeNull();
    expect((await release(placed.hold)).status).toBe(409);
    expect(((await (await admin('/holds')).json()) as any).holds.some((x: any) => x.id === placed.hold)).toBe(false);

    const log = ((await (await admin('/log')).json()) as any).log.filter((l: any) => l.target_type === 'corner' && l.target_id === p.id);
    expect(log.map((l: any) => l.action)).toEqual(expect.arrayContaining(['hold', 'deleted_by_keeper', 'release_hold']));
  });

  it('keeps a held picture when the keeper takes it down, and leaves unheld pictures to be deleted as before', async () => {
    const p = await plant({ image1: png(), alt1: 'One', image2: png(), alt2: 'Two' });
    const imgs = (await env.DB.prepare('SELECT id, r2_key FROM images WHERE corner_id = ? ORDER BY id').bind(p.id).all<any>()).results;
    expect(imgs.length).toBe(2);
    const placed = (await (await hold('image', imgs[0].id)).json()) as any;

    for (const i of imgs) expect((await post(`/api/edit/${p.token}/images/${i.id}/remove`, null)).status).toBe(200);
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM images WHERE corner_id = ?').bind(p.id).first<any>()).n).toBe(0);
    expect(await env.IMAGES.head(imgs[0].r2_key)).not.toBeNull();
    expect(await env.IMAGES.head(imgs[1].r2_key)).toBeNull();

    expect((await release(placed.hold)).status).toBe(200);
    expect(await env.IMAGES.head(imgs[0].r2_key)).toBeNull();
  });

  it('does not delete an object on release while a second hold still protects it, or while the picture is still in use', async () => {
    const p = await plantLive({ image1: png(), alt1: 'One' });
    const img = await env.DB.prepare('SELECT id, r2_key FROM images WHERE corner_id = ?').bind(p.id).first<any>();
    const a = (await (await hold('image', img.id)).json()) as any;
    const b = (await (await hold('corner', p.id, 'A second, separate matter (test).')).json()) as any;

    // still in use by a live row: release must not delete it
    const r0 = (await (await release(a.hold)).json()) as any;
    expect(r0.deleted).toBe(0);
    expect(await env.IMAGES.head(img.r2_key)).not.toBeNull();

    // re-hold, keeper deletes, release one of two: still kept
    const c = (await (await hold('image', img.id)).json()) as any;
    expect((await post(`/api/edit/${p.token}/delete`, form({ confirm: 'yes' }))).status).toBe(200);
    const r1 = (await (await release(c.hold)).json()) as any;
    expect(r1.deleted).toBe(0);
    expect(r1.still_held_elsewhere).toBe(1);
    expect(await env.IMAGES.head(img.r2_key)).not.toBeNull();
    const r2 = (await (await release(b.hold)).json()) as any;
    expect(r2.deleted).toBe(1);
    expect(await env.IMAGES.head(img.r2_key)).toBeNull();
  });
});
