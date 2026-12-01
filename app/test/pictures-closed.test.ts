import { beforeEach, describe, expect, it, vi } from 'vitest';
import { env as workerEnv } from 'cloudflare:workers';
import worker from '../src/worker/index';
import { BASE, cornerFields, env, form, freshIp, get, mockTurnstile, plantLive, png } from './helpers';

// Launch setting (Alice, 24 Nov 2026): words and cranes only, no picture uploads until CSAM scanning
// coverage is confirmed. The suite's own bindings open pictures; here the Worker is called directly
// with PICTURES left out, exactly as a deploy that forgot the variable would run: it must stay closed.

beforeEach(() => {
  vi.restoreAllMocks();
  mockTurnstile();
});

const closedEnv = (value?: string) => {
  const e = { ...(workerEnv as any) };
  if (value === undefined) delete e.PICTURES;
  else e.PICTURES = value;
  return e;
};

const call = (path: string, init: RequestInit = {}, e = closedEnv()): Promise<Response> =>
  worker.fetch(new Request(BASE + path, { redirect: 'manual', ...init, headers: { 'cf-connecting-ip': freshIp(), ...(init.headers as any) } }), e);

const imageRows = async (): Promise<number> =>
  (await env.DB.prepare('SELECT COUNT(*) AS n FROM images').first<{ n: number }>())!.n;

describe('pictures closed (the launch setting)', () => {
  it('is closed when PICTURES is missing, "off", or anything but exactly "on"', async () => {
    for (const v of [undefined, 'off', 'On', 'yes', 'true', ' on']) {
      const html = await (await call('/plant', {}, closedEnv(v))).text();
      expect(html, String(v)).not.toContain('name="image1"');
      expect(html).toContain('Pictures are not open yet');
    }
    const open = await (await call('/plant', {}, closedEnv('on'))).text();
    expect(open).toContain('name="image1"');
  });

  it('refuses a corner planted with a picture, and stores nothing', async () => {
    const before = await imageRows();
    const res = await call('/api/corners', { method: 'POST', body: form(cornerFields({ companion_name: 'Closed Gate Fern', image1: png(), alt1: 'a fern' })) });
    expect(res.status).toBe(422);
    const data = (await res.json()) as any;
    expect(data.errors[0].message).toMatch(/not taking pictures yet/);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM corners WHERE companion_name = 'Closed Gate Fern'").first<any>()).toEqual({ n: 0 });
    expect(await imageRows()).toBe(before);
  });

  it('still lets a corner be planted in words', async () => {
    const res = await call('/api/corners', { method: 'POST', body: form(cornerFields({ companion_name: 'Words Only Moss' })) });
    expect(res.status).toBe(201);
  });

  it('refuses a big body from its Content-Length, before reading it', async () => {
    // A Request built in a test has no Content-Length for a FormData body; at the edge it does. Give it one.
    const fd = form(cornerFields({ companion_name: 'Too Big', image1: new Blob([new Uint8Array(200 * 1024)], { type: 'image/png' }), alt1: 'big' }));
    const encoded = new Request(BASE, { method: 'POST', body: fd });
    const bytes = await encoded.arrayBuffer();
    const res = await call('/api/corners', {
      method: 'POST',
      body: bytes,
      headers: { 'content-type': encoded.headers.get('content-type')!, 'content-length': String(bytes.byteLength) },
    });
    expect(res.status).toBe(413);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM corners WHERE companion_name = 'Too Big'").first<any>()).toEqual({ n: 0 });
  });

  it('hides the artwork form on a corner and refuses artwork, but notes still work', async () => {
    const p = await plantLive({ companion_name: 'Art Waits Rowan' });
    const html = await (await call(`/c/${p.slug}`)).text();
    expect(html).not.toContain('value="art"');
    expect(html).toContain('Artwork opens later');
    expect(html).toContain('value="note"');

    const before = await imageRows();
    const art = await call(`/api/corners/${p.slug}/notes`, {
      method: 'POST',
      body: form({ kind: 'art', image: png(), alt: 'a drawing', 'cf-turnstile-response': 'test-token' }),
    });
    expect(art.status).toBe(422);
    expect(await imageRows()).toBe(before);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM notes WHERE corner_id = ? AND kind = 'art'").bind(p.id).first<any>()).toEqual({ n: 0 });

    const note = await call(`/api/corners/${p.slug}/notes`, {
      method: 'POST',
      body: form({ kind: 'note', body: 'Still here.', 'cf-turnstile-response': 'test-token' }),
    });
    expect(note.status).toBe(201);
  });

  it('closes adding a picture from the edit page, and says so there', async () => {
    const p = await plantLive({ companion_name: 'Edit Gate Ivy' });
    const page = await (await call(`/edit/${p.token}`)).text();
    expect(page).not.toContain('name="image"');
    expect(page).toContain('You can add up to six here once they are');

    const before = await imageRows();
    const res = await call(`/api/edit/${p.token}/images`, { method: 'POST', body: form({ image: png(), alt: 'ivy' }) });
    expect(res.status).toBe(403);
    expect(await imageRows()).toBe(before);
  });

  it('still lets a keeper save their words while pictures are closed', async () => {
    const p = await plantLive({ companion_name: 'Saves Fine Fern' });
    const res = await call(`/api/edit/${p.token}`, { method: 'POST', body: form(cornerFields({ companion_name: 'Saves Fine Fern', about: 'New words, no pictures.' })) });
    expect(res.status).toBe(200);
    const edit = await env.DB.prepare('SELECT COUNT(*) AS n FROM corner_edits WHERE corner_id = ?').bind(p.id).first<any>();
    expect(edit.n).toBe(1);
  });

  it('the suite itself runs with pictures open (so the picture paths stay tested)', async () => {
    expect((await (await get('/plant')).text())).toContain('name="image1"');
  });
});
