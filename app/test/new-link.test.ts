import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { admin, env, get, mockTurnstile, plantLive, post } from './helpers';

beforeEach(() => {
  mockTurnstile();
});
afterEach(() => {
  vi.restoreAllMocks();
});

const newLink = (id: number, reason = 'Keeper wrote in, knew the planting hour and the pending words (test).') =>
  admin(`/corner/${id}/new-link`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-gardener': 'test-gardener' }, body: JSON.stringify({ reason }) });

describe('new edit link for a keeper who lost theirs', () => {
  it('needs the key, a reason and a real corner', async () => {
    const p = await plantLive();
    const anon = await post(`/api/admin/corner/${p.id}/new-link`, JSON.stringify({ reason: 'x' }), { headers: { 'content-type': 'application/json' } });
    expect(anon.status).toBe(401);
    expect((await newLink(p.id, '   ')).status).toBe(400);
    expect((await newLink(999999)).status).toBe(404);
    // nothing changed: the old link still works
    expect((await get(`/edit/${p.token}`)).status).toBe(200);
  });

  it('kills the old link, opens the new one, and logs who and why without the token', async () => {
    const p = await plantLive();
    const res = await newLink(p.id);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('no-store');
    const data = (await res.json()) as any;
    const m = /\/edit\/([A-Za-z0-9_-]+)$/.exec(data.edit_url);
    expect(m).not.toBeNull();
    const fresh = m![1];
    expect(fresh).not.toBe(p.token);

    expect((await get(`/edit/${p.token}`)).status).toBe(404);
    expect((await get(`/edit/${fresh}`)).status).toBe(200);
    expect((await get(`/api/edit/${p.token}`)).status).toBe(404);

    const log = await env.DB.prepare("SELECT * FROM mod_log WHERE target_type = 'corner' AND target_id = ? AND action = 'new_link'").bind(p.id).all<any>();
    expect(log.results.length).toBe(1);
    expect(log.results[0].reason_code).toBe('keeper_request');
    expect(log.results[0].actor).toBe('test-gardener');
    expect(JSON.stringify(log.results[0])).not.toContain(fresh);

    // a second reissue replaces the first one too
    const again = (await (await newLink(p.id)).json()) as any;
    expect((await get(`/edit/${fresh}`)).status).toBe(404);
    expect(again.edit_url).not.toBe(data.edit_url);
  });
});
