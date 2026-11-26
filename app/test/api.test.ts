import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ADMIN, PNG_1PX, act, admin, cornerFields, env, form, freshIp, get, jpegWithExif, mockTurnstile, plant, plantLive, png, post,
} from './helpers';

// End-to-end over HTTP against the Worker (workerd via Miniflare), with local D1 and R2.
// Only Turnstile's siteverify is mocked; any other outbound fetch throws (see helpers.ts).

let turnstile: { calls: () => number };
beforeEach(() => {
  vi.restoreAllMocks();
  turnstile = mockTurnstile();
});

const pending = async (): Promise<any> => (await admin('/pending')).json();
const noteFields = (over: Record<string, any> = {}) => ({
  kind: 'note',
  author_name: 'a friend',
  body: 'Thinking of you both tonight.',
  'cf-turnstile-response': 'test-token',
  ...over,
});

describe('planting a corner', () => {
  it('holds a new corner as pending, hides it everywhere public, and shows it once a gardener approves', async () => {
    const p = await plant({ companion_name: 'Hollow Lantern Alpha' });
    expect(turnstile.calls()).toBe(1);
    const row = await env.DB.prepare('SELECT status, plot, ip_hash, edit_token_hash FROM corners WHERE id = ?').bind(p.id).first<any>();
    expect(row.status).toBe('pending');
    expect(row.plot).toBeNull();
    expect(row.ip_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(row.edit_token_hash).not.toContain(p.token); // only the hash is stored

    expect((await get(`/c/${p.slug}`)).status).toBe(404);
    expect((await get(`/api/corners/${p.slug}`)).status).toBe(404);
    expect(await (await get('/corners')).text()).not.toContain('Hollow Lantern Alpha');
    expect(JSON.stringify(await (await get('/api/corners')).json())).not.toContain(p.slug);
    expect(JSON.stringify(await (await get('/api/garden')).json())).not.toContain(p.slug);

    const queue = await pending();
    expect(queue.corners.map((c: any) => c.id)).toContain(p.id);

    const res = await act('corner', p.id, 'approve');
    expect(res.status).toBe(200);
    expect(((await res.json()) as any).status).toBe('live');

    const pageRes = await get(`/c/${p.slug}`);
    expect(pageRes.status).toBe(200);
    expect(await pageRes.text()).toContain('Hollow Lantern Alpha');
    expect(await (await get('/corners')).text()).toContain('Hollow Lantern Alpha');
    const api = (await (await get(`/api/corners/${p.slug}`)).json()) as any;
    expect(api.corner.companion_name).toBe('Hollow Lantern Alpha');
    expect(api.corner.about).toBe('A few kind words.\nOn two lines.');
    const garden = (await (await get('/api/garden')).json()) as any;
    const mine = garden.corners.find((c: any) => c.slug === p.slug);
    expect(mine.plot).toBeGreaterThan(0);

    const log = (await (await admin('/log')).json()) as any;
    expect(log.log.some((l: any) => l.target_type === 'corner' && l.target_id === p.id && l.action === 'approve' && l.actor === 'test-gardener')).toBe(true);
    expect((await pending()).corners.map((c: any) => c.id)).not.toContain(p.id);
  });

  it('refuses a planting without a valid Turnstile token and stores nothing', async () => {
    const before = (await env.DB.prepare('SELECT COUNT(*) AS n FROM corners').first<{ n: number }>())!.n;
    const bad = await post('/api/corners', form(cornerFields({ 'cf-turnstile-response': 'bad-token' })));
    expect(bad.status).toBe(403);
    const { 'cf-turnstile-response': _drop, ...rest } = cornerFields();
    const none = await post('/api/corners', form(rest));
    expect(none.status).toBe(403);
    const after = (await env.DB.prepare('SELECT COUNT(*) AS n FROM corners').first<{ n: number }>())!.n;
    expect(after).toBe(before);
  });

  it('validates the fields: name, state, plant, length, links, agreement', async () => {
    const res = await post('/api/corners', form(cornerFields({ companion_name: '  ', state: 'gone', plant: 'cactus', about: 'see https://example.com/x', agree: '' })));
    expect(res.status).toBe(422);
    const fields = ((await res.json()) as any).errors.map((e: any) => e.field);
    expect(fields).toEqual(expect.arrayContaining(['companion_name', 'state', 'plant', 'about', 'agree']));
    const long = await post('/api/corners', form(cornerFields({ about: 'x'.repeat(1501) })));
    expect(long.status).toBe(422);
    expect(turnstile.calls()).toBe(0); // invalid forms never reach siteverify
  });

  it('limits one address to three plantings a day', async () => {
    const ip = freshIp();
    for (let i = 0; i < 3; i++) await plant({}, ip);
    const fourth = await post('/api/corners', form(cornerFields()), { ip });
    expect(fourth.status).toBe(429);
  });

  it('refuses cross-site posts', async () => {
    const res = await post('/api/corners', form(cornerFields()), { headers: { origin: 'https://evil.example' } });
    expect(res.status).toBe(403);
  });
});

describe('cranes', () => {
  it('counts one paper crane per corner per visitor per day, at once and without moderation', async () => {
    const p = await plantLive();
    const ip = freshIp();
    const first = await post(`/api/corners/${p.slug}/crane`, null, { ip });
    expect(first.status).toBe(200);
    expect(((await first.json()) as any).cranes).toBe(1);
    const second = await post(`/api/corners/${p.slug}/crane`, null, { ip });
    expect(second.status).toBe(429);
    const body = (await second.json()) as any;
    expect(body.error).toBe('already_sent_today');
    expect(body.cranes).toBe(1);
    // someone else can still send one
    const other = await post(`/api/corners/${p.slug}/crane`, null, { ip: freshIp() });
    expect(other.status).toBe(200);
    expect(((await other.json()) as any).cranes).toBe(2);
    // and the same visitor can send one to another corner
    const q = await plantLive();
    expect((await post(`/api/corners/${q.slug}/crane`, null, { ip })).status).toBe(200);
    // aggregate only: one row per corner per day, no visitor reference
    const rows = await env.DB.prepare('SELECT * FROM cranes WHERE corner_id = ?').bind(p.id).all<any>();
    expect(rows.results.length).toBe(1);
    expect(rows.results[0].count).toBe(2);
  });

  it('answers a browser form post with a redirect back to the corner', async () => {
    const p = await plantLive();
    const ip = freshIp();
    const res = await post(`/api/corners/${p.slug}/crane`, null, { ip, headers: { accept: 'text/html' } });
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe(`/c/${p.slug}?crane=sent#cranes`);
    const again = await post(`/api/corners/${p.slug}/crane`, null, { ip, headers: { accept: 'text/html' } });
    expect(again.headers.get('location')).toBe(`/c/${p.slug}?crane=already#cranes`);
  });

  it('says so quietly on the corner page: a crane button, a soft lamp, and never a number', async () => {
    const p = await plantLive();
    let text = await (await get(`/c/${p.slug}`)).text();
    expect(text).toContain('Fold a crane');
    expect(text).toContain('No cranes have flown here yet.');
    expect(text).toContain('class="crane-icon"');
    expect(text).toContain('lamp lamp-0');
    expect(text.toLowerCase()).not.toContain('candle');

    for (let i = 0; i < 12; i++) expect((await post(`/api/corners/${p.slug}/crane`, null)).status).toBe(200);
    text = await (await get(`/c/${p.slug}?crane=sent`)).text();
    expect(text).toContain('Your crane is on its way.');
    expect(text).toContain('Cranes have flown here.');
    expect(text).toContain('lamp lamp-2'); // 12 cranes: log-scaled level 2
    expect(text).not.toMatch(/\b12\s+cranes/i);
    // the garden gets the total (for lamp brightness) and whether one flew in the last hour
    const garden = (await (await get('/api/garden')).json()) as any;
    const mine = garden.corners.find((c: any) => c.slug === p.slug);
    expect(mine.cranes).toBe(12);
    expect(mine.recent).toBe(true);
    expect(mine.candles).toBeUndefined();
  });

  it('has no candle route any more', async () => {
    const p = await plantLive();
    expect((await post(`/api/corners/${p.slug}/candle`, null)).status).toBe(404);
    for (const path of ['/', '/garden', '/about', '/terms', '/privacy', '/corners']) {
      expect((await (await get(path)).text()).toLowerCase(), path).not.toContain('candle');
    }
  });

  it('cannot be sent to a corner that is not live', async () => {
    const p = await plant();
    expect((await post(`/api/corners/${p.slug}/crane`, null)).status).toBe(404);
  });
});

describe('notes and art', () => {
  it('holds a note as pending until a gardener approves it', async () => {
    const p = await plantLive();
    const res = await post(`/api/corners/${p.slug}/notes`, form(noteFields({ body: 'A quiet unique note 7731.' })));
    expect(res.status).toBe(201);
    const made = (await res.json()) as any;
    expect(made.status).toBe('pending');
    expect(await (await get(`/c/${p.slug}`)).text()).not.toContain('A quiet unique note 7731.');
    expect(((await (await get(`/api/corners/${p.slug}`)).json()) as any).corner.notes).toEqual([]);
    expect((await pending()).notes.map((n: any) => n.id)).toContain(made.id);

    expect((await act('note', made.id, 'approve')).status).toBe(200);
    expect(await (await get(`/c/${p.slug}`)).text()).toContain('A quiet unique note 7731.');
    const api = (await (await get(`/api/corners/${p.slug}`)).json()) as any;
    expect(api.corner.notes.map((n: any) => n.body)).toEqual(['A quiet unique note 7731.']);
  });

  it('needs Turnstile, a body, at most 500 characters, and no links', async () => {
    const p = await plantLive();
    expect((await post(`/api/corners/${p.slug}/notes`, form(noteFields({ 'cf-turnstile-response': 'bad-token' })))).status).toBe(403);
    expect((await post(`/api/corners/${p.slug}/notes`, form(noteFields({ body: '' })))).status).toBe(422);
    expect((await post(`/api/corners/${p.slug}/notes`, form(noteFields({ body: 'y'.repeat(501) })))).status).toBe(422);
    expect((await post(`/api/corners/${p.slug}/notes`, form(noteFields({ body: 'y'.repeat(500) })))).status).toBe(201);
    expect((await post(`/api/corners/${p.slug}/notes`, form(noteFields({ body: 'visit www.example.com' })))).status).toBe(422);
  });

  it('respects a keeper who turned notes off', async () => {
    const p = await plantLive({ allow_notes: '', allow_art: '' });
    expect((await post(`/api/corners/${p.slug}/notes`, form(noteFields()))).status).toBe(422);
    const art = await post(`/api/corners/${p.slug}/notes`, form({ kind: 'art', body: 'a line', alt: 'A drawing', image: png(), 'cf-turnstile-response': 't' }));
    expect(art.status).toBe(422);
  });

  it('takes one picture with an art note, serves it only after approval, and strips its metadata', async () => {
    const p = await plantLive();
    const jpeg = new Blob([jpegWithExif()], { type: 'image/jpeg' });
    const res = await post(`/api/corners/${p.slug}/notes`, form({ kind: 'art', body: 'For you.', alt: 'A small drawing', image: jpeg, 'cf-turnstile-response': 't' }));
    expect(res.status).toBe(201);
    const made = (await res.json()) as any;
    const img = await env.DB.prepare('SELECT * FROM images WHERE note_id = ?').bind(made.id).first<any>();
    expect(img.status).toBe('pending');
    expect(img.alt_text).toBe('A small drawing');
    expect((await get(`/img/${img.r2_key}`)).status).toBe(404);
    // the gardener can look at it before deciding
    const peek = await admin(`/img/${img.id}`);
    expect(peek.status).toBe(200);
    const stored = new TextDecoder('latin1').decode(await peek.arrayBuffer());
    expect(stored).not.toContain('GPS-SECRET');
    expect(stored).not.toContain('COMMENT-SECRET');

    expect((await act('note', made.id, 'approve')).status).toBe(200);
    const pub = await get(`/img/${img.r2_key}`);
    expect(pub.status).toBe(200);
    expect(pub.headers.get('content-type')).toBe('image/jpeg');
    await pub.arrayBuffer();
    const api = (await (await get(`/api/corners/${p.slug}`)).json()) as any;
    expect(api.corner.notes[0].image.url).toBe(`/img/${img.r2_key}`);

    // art without a picture, or without alt text, is refused
    expect((await post(`/api/corners/${p.slug}/notes`, form({ kind: 'art', body: 'x', alt: 'x', 'cf-turnstile-response': 't' }))).status).toBe(422);
    expect((await post(`/api/corners/${p.slug}/notes`, form({ kind: 'art', body: 'x', alt: '  ', image: png(), 'cf-turnstile-response': 't' }))).status).toBe(422);
  });

  it('lets a gardener remove a live note, with a reason, and logs it', async () => {
    const p = await plantLive();
    const made = (await (await post(`/api/corners/${p.slug}/notes`, form(noteFields({ body: 'Removable note 5512.' })))).json()) as any;
    await act('note', made.id, 'approve');
    expect((await act('note', made.id, 'remove')).status).toBe(400); // a reason is required
    const res = await act('note', made.id, 'remove', { reason_code: 'spam_links' });
    expect(res.status).toBe(200);
    expect(await (await get(`/c/${p.slug}`)).text()).not.toContain('Removable note 5512.');
    const row = await env.DB.prepare('SELECT status, removal_reason FROM notes WHERE id = ?').bind(made.id).first<any>();
    expect(row.status).toBe('removed');
    expect(row.removal_reason.length).toBeGreaterThan(0);
    const log = await env.DB.prepare("SELECT * FROM mod_log WHERE target_type = 'note' AND target_id = ? AND action = 'remove'").bind(made.id).first<any>();
    expect(log.reason_code).toBe('spam_links');
  });
});

describe('reports', () => {
  const reportFields = (over: Record<string, any> = {}) => ({
    target_type: 'corner',
    reason: 'copyright',
    details: 'This picture is mine. Unique report 9042.',
    contact: 'someone@example.org',
    good_faith: '1',
    'cf-turnstile-response': 'test-token',
    ...over,
  });

  it('files a report that shows up in the gardeners’ list, and can be closed', async () => {
    const p = await plantLive();
    const res = await post('/api/reports', form(reportFields({ corner_slug: p.slug })));
    expect(res.status).toBe(201);
    const made = (await res.json()) as any;
    expect(made.status).toBe('open');

    const queue = await pending();
    const mine = queue.reports.find((r: any) => r.id === made.id);
    expect(mine).toBeTruthy();
    expect(mine.target_type).toBe('corner');
    expect(mine.target_id).toBe(p.id); // resolved from the slug
    expect(mine.corner_slug).toBe(p.slug);
    expect(mine.reason).toBe('copyright');
    expect(mine.details).toContain('Unique report 9042.');

    const list = (await (await admin('/items?type=report&status=open')).json()) as any;
    const listed = list.items.find((r: any) => r.id === made.id);
    expect(listed).toBeTruthy();
    expect(listed.ip_hash).toBeUndefined();

    expect((await act('report', made.id, 'close', { reason_text: 'Checked; picture taken down.' })).status).toBe(200);
    expect((await pending()).reports.map((r: any) => r.id)).not.toContain(made.id);
    const closed = (await (await admin('/items?type=report&status=closed')).json()) as any;
    expect(closed.items.find((r: any) => r.id === made.id).resolution).toBe('Checked; picture taken down.');
  });

  it('needs a reason, details, the good-faith tick and Turnstile', async () => {
    expect((await post('/api/reports', form(reportFields({ reason: 'nonsense' })))).status).toBe(422);
    expect((await post('/api/reports', form(reportFields({ details: '' })))).status).toBe(422);
    expect((await post('/api/reports', form(reportFields({ good_faith: '' })))).status).toBe(422);
    expect((await post('/api/reports', form(reportFields({ 'cf-turnstile-response': 'bad-token' })))).status).toBe(403);
  });
});

describe('the keeper’s edit link', () => {
  it('opens with the right token and is a plain 404 with a wrong one', async () => {
    const p = await plant({ companion_name: 'Keeper Lantern Beta' });
    const ok = await get(`/edit/${p.token}`);
    expect(ok.status).toBe(200);
    expect(ok.headers.get('cache-control')).toBe('no-store');
    expect(ok.headers.get('referrer-policy')).toBe('no-referrer');
    expect(await ok.text()).toContain('Keeper Lantern Beta');
    const apiOk = (await (await get(`/api/edit/${p.token}`)).json()) as any;
    expect(apiOk.corner.status).toBe('pending');

    const wrong = p.token.slice(0, -4) + (p.token.endsWith('AAAA') ? 'BBBB' : 'AAAA');
    expect((await get(`/edit/${wrong}`)).status).toBe(404);
    expect((await get(`/api/edit/${wrong}`)).status).toBe(404);
    expect((await get('/edit/short')).status).toBe(404);
    expect((await post(`/api/edit/${wrong}`, form(cornerFields({ about: 'hijack' })))).status).toBe(404);
    expect((await post(`/api/edit/${wrong}/delete`, form({ confirm: 'yes' }))).status).toBe(404);
    const row = await env.DB.prepare('SELECT about FROM corners WHERE id = ?').bind(p.id).first<any>();
    expect(row.about).toBe('A few kind words.\nOn two lines.');
  });

  it('applies edits directly while the corner is still pending', async () => {
    const p = await plant();
    const res = await post(`/api/edit/${p.token}`, form(cornerFields({ about: 'Rewritten before anyone saw it.' })));
    expect(res.status).toBe(200);
    expect(((await res.json()) as any).result).toBe('direct');
    const row = await env.DB.prepare('SELECT about, status FROM corners WHERE id = ?').bind(p.id).first<any>();
    expect(row).toEqual({ about: 'Rewritten before anyone saw it.', status: 'pending' });
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM corner_edits WHERE corner_id = ?').bind(p.id).first<any>()).n).toBe(0);
  });

  it('holds an edit to a live corner in corner_edits until approved, then applies it', async () => {
    const p = await plantLive({ companion_name: 'Edit Lantern Gamma' });
    const res = await post(`/api/edit/${p.token}`, form(cornerFields({ companion_name: 'Edit Lantern Gamma', about: 'New words 4417.', plant: 'rowan', state: 'moving' })));
    expect(res.status).toBe(200);
    expect(((await res.json()) as any).status).toBe('pending');

    // the public corner is unchanged
    let api = (await (await get(`/api/corners/${p.slug}`)).json()) as any;
    expect(api.corner.about).toBe('A few kind words.\nOn two lines.');
    expect(api.corner.plant).toBe('fern');
    expect(await (await get(`/c/${p.slug}`)).text()).not.toContain('New words 4417.');

    const edits = await env.DB.prepare('SELECT * FROM corner_edits WHERE corner_id = ?').bind(p.id).all<any>();
    expect(edits.results.length).toBe(1);
    expect(edits.results[0].status).toBe('pending');
    const queued = (await pending()).edits.find((e: any) => e.corner_id === p.id);
    expect(queued.proposed.about).toBe('New words 4417.');
    expect(queued.current.about).toBe('A few kind words.\nOn two lines.');
    // the keeper sees their waiting edit
    expect(((await (await get(`/api/edit/${p.token}`)).json()) as any).corner.pending_edit.about).toBe('New words 4417.');

    // a second save replaces the waiting edit rather than stacking another
    await post(`/api/edit/${p.token}`, form(cornerFields({ companion_name: 'Edit Lantern Gamma', about: 'Newer words 4418.', plant: 'rowan', state: 'moving' })));
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM corner_edits WHERE corner_id = ? AND status = 'pending'").bind(p.id).first<any>()).n).toBe(1);

    expect((await act('edit', queued.id, 'approve')).status).toBe(200);
    api = (await (await get(`/api/corners/${p.slug}`)).json()) as any;
    expect(api.corner.about).toBe('Newer words 4418.');
    expect(api.corner.plant).toBe('rowan');
    expect(api.corner.state).toBe('moving');
    expect(await (await get(`/c/${p.slug}`)).text()).toContain('Newer words 4418.');
    expect((await pending()).edits.find((e: any) => e.corner_id === p.id)).toBeUndefined();
    expect(((await (await get(`/api/edit/${p.token}`)).json()) as any).corner.pending_edit).toBeNull();
  });

  it('leaves the corner alone when a gardener declines an edit, and tells the keeper why', async () => {
    const p = await plantLive();
    await post(`/api/edit/${p.token}`, form(cornerFields({ about: 'Declined words 6620.' })));
    const queued = (await pending()).edits.find((e: any) => e.corner_id === p.id);
    expect((await act('edit', queued.id, 'remove', { reason_code: 'other', reason_text: 'Please leave the phone number out.' })).status).toBe(200);
    const api = (await (await get(`/api/corners/${p.slug}`)).json()) as any;
    expect(api.corner.about).toBe('A few kind words.\nOn two lines.');
    expect(await (await get(`/edit/${p.token}`)).text()).toContain('Please leave the phone number out.');
  });

  it('switches notes off at once, without waiting for a gardener', async () => {
    const p = await plantLive();
    const res = await post(`/api/edit/${p.token}`, form(cornerFields({ allow_notes: '', allow_art: '' })));
    expect(((await res.json()) as any).result).toBe('settings');
    const api = (await (await get(`/api/corners/${p.slug}`)).json()) as any;
    expect(api.corner.allow_notes).toBe(false);
    expect(api.corner.allow_art).toBe(false);
  });

  it('lets the keeper hide and unhide a note on their corner', async () => {
    const p = await plantLive();
    const made = (await (await post(`/api/corners/${p.slug}/notes`, form(noteFields({ body: 'Hideable note 3390.' })))).json()) as any;
    await act('note', made.id, 'approve');
    expect((await post(`/api/edit/${p.token}/notes/${made.id}/hide`, null)).status).toBe(200);
    expect(await (await get(`/c/${p.slug}`)).text()).not.toContain('Hideable note 3390.');
    const row = await env.DB.prepare('SELECT status, hidden_by FROM notes WHERE id = ?').bind(made.id).first<any>();
    expect(row).toEqual({ status: 'hidden', hidden_by: 'keeper' }); // hidden, not deleted
    expect((await post(`/api/edit/${p.token}/notes/${made.id}/unhide`, null)).status).toBe(200);
    expect(await (await get(`/c/${p.slug}`)).text()).toContain('Hideable note 3390.');
    // another keeper cannot touch it
    const other = await plantLive();
    expect((await post(`/api/edit/${other.token}/notes/${made.id}/hide`, null)).status).toBe(404);
  });

  it('really deletes the corner, its notes and its pictures when the keeper asks', async () => {
    const p = await plantLive({ image1: png(), alt1: 'A picture of Test Lantern' });
    const made = (await (await post(`/api/corners/${p.slug}/notes`, form({ kind: 'art', body: '', alt: 'Art', image: png(), 'cf-turnstile-response': 't' }))).json()) as any;
    await post(`/api/corners/${p.slug}/crane`, null);
    const keys = (await env.DB.prepare('SELECT r2_key FROM images WHERE corner_id = ?1 OR note_id = ?2').bind(p.id, made.id).all<any>()).results.map((r) => r.r2_key);
    expect(keys.length).toBe(2);
    for (const k of keys) expect(await env.IMAGES.head(k)).not.toBeNull();

    expect((await post(`/api/edit/${p.token}/delete`, form({ confirm: 'no' }))).status).toBe(422);
    expect((await get(`/c/${p.slug}`)).status).toBe(200);

    const res = await post(`/api/edit/${p.token}/delete`, form({ confirm: 'yes' }));
    expect(res.status).toBe(200);
    expect((await get(`/c/${p.slug}`)).status).toBe(404);
    expect((await get(`/edit/${p.token}`)).status).toBe(404);
    for (const table of ['corners WHERE id', 'notes WHERE corner_id', 'cranes WHERE corner_id', 'images WHERE corner_id', 'corner_edits WHERE corner_id']) {
      expect((await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} = ?`).bind(p.id).first<any>()).n).toBe(0);
    }
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM images WHERE note_id = ?').bind(made.id).first<any>()).n).toBe(0);
    for (const k of keys) expect(await env.IMAGES.head(k)).toBeNull();
  });
});

describe('uploads', () => {
  const bigPng = () => {
    const bytes = new Uint8Array(5 * 1024 * 1024 + 1);
    bytes.set(PNG_1PX, 0);
    return new Blob([bytes], { type: 'image/png' });
  };
  const notAnImage = () => new Blob(['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'], { type: 'image/png' });
  const count = async () => (await env.DB.prepare('SELECT COUNT(*) AS n FROM corners').first<{ n: number }>())!.n;
  const fieldsOf = async (res: Response) => ((await res.json()) as any).errors.map((e: any) => e.field);

  it('stores a corner’s pictures as pending and serves them only once the corner is live', async () => {
    const p = await plant({ image1: png(), alt1: 'A picture of Test Lantern', image2: new Blob([jpegWithExif()], { type: 'image/jpeg' }), alt2: 'Another one' });
    const imgs = (await env.DB.prepare('SELECT * FROM images WHERE corner_id = ? ORDER BY sort').bind(p.id).all<any>()).results;
    expect(imgs.map((i) => [i.status, i.mime, i.alt_text])).toEqual([
      ['pending', 'image/png', 'A picture of Test Lantern'],
      ['pending', 'image/jpeg', 'Another one'],
    ]);
    expect((await get(`/img/${imgs[0].r2_key}`)).status).toBe(404);
    // the keeper can see their own waiting picture; nobody else can
    const own = await get(`/edit/${p.token}/img/${imgs[0].id}`);
    expect(own.status).toBe(200);
    await own.arrayBuffer();
    expect((await pending()).corners.find((c: any) => c.id === p.id).images.length).toBe(2);

    await act('corner', p.id, 'approve');
    const pub = await get(`/img/${imgs[0].r2_key}`);
    expect(pub.status).toBe(200);
    expect(pub.headers.get('content-type')).toBe('image/png');
    expect(pub.headers.get('x-content-type-options')).toBe('nosniff');
    expect(new Uint8Array(await pub.arrayBuffer())).toEqual(PNG_1PX);
    const api = (await (await get(`/api/corners/${p.slug}`)).json()) as any;
    expect(api.corner.images.map((i: any) => i.alt)).toEqual(['A picture of Test Lantern', 'Another one']);
  });

  it('rejects a picture over 5 MB', async () => {
    const before = await count();
    const res = await post('/api/corners', form(cornerFields({ image1: bigPng(), alt1: 'Big' })));
    expect(res.status).toBe(422);
    expect(await fieldsOf(res)).toContain('image1');
    expect(await count()).toBe(before);
  });

  it('rejects a file that is not a JPEG, PNG or WebP, whatever it claims to be', async () => {
    const before = await count();
    const res = await post('/api/corners', form(cornerFields({ image1: notAnImage(), alt1: 'Not really' })));
    expect(res.status).toBe(422);
    expect(await fieldsOf(res)).toContain('image1');
    const gif = await post('/api/corners', form(cornerFields({ image1: new Blob(['GIF89a' + 'x'.repeat(40)], { type: 'image/gif' }), alt1: 'A gif' })));
    expect(gif.status).toBe(422);
    expect(await count()).toBe(before);
  });

  it('rejects a picture without alt text', async () => {
    const before = await count();
    const res = await post('/api/corners', form(cornerFields({ image1: png() })));
    expect(res.status).toBe(422);
    expect(await fieldsOf(res)).toContain('alt1');
    const blank = await post('/api/corners', form(cornerFields({ image1: png(), alt1: '   ' })));
    expect(blank.status).toBe(422);
    expect(await count()).toBe(before);
  });

  it('rejects a seventh picture when planting', async () => {
    const before = await count();
    const seven: Record<string, any> = {};
    for (let n = 1; n <= 7; n++) {
      seven['image' + n] = png();
      seven['alt' + n] = 'Picture ' + n;
    }
    const res = await post('/api/corners', form(cornerFields(seven)));
    expect(res.status).toBe(422);
    expect(await count()).toBe(before);

    const six = { ...seven };
    delete six.image7;
    delete six.alt7;
    const p = await plant(six);
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM images WHERE corner_id = ?').bind(p.id).first<any>()).n).toBe(6);
  });

  it('rejects a seventh picture added from the edit page, and applies the same checks there', async () => {
    const p = await plant({ image1: png(), alt1: 'One' });
    const add = (fields: Record<string, any>) => post(`/api/edit/${p.token}/images`, form(fields));
    expect((await add({ image: bigPng(), alt: 'Big' })).status).toBe(422);
    expect((await add({ image: notAnImage(), alt: 'Fake' })).status).toBe(422);
    expect((await add({ image: png() })).status).toBe(422);
    for (let n = 2; n <= 6; n++) expect((await add({ image: png(), alt: 'Picture ' + n })).status).toBe(201);
    const seventh = await add({ image: png(), alt: 'Picture 7' });
    expect(seventh.status).toBe(422);
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM images WHERE corner_id = ?').bind(p.id).first<any>()).n).toBe(6);

    // taking one down frees a place, and deletes the object
    const one = await env.DB.prepare('SELECT id, r2_key FROM images WHERE corner_id = ? LIMIT 1').bind(p.id).first<any>();
    expect((await post(`/api/edit/${p.token}/images/${one.id}/remove`, null)).status).toBe(200);
    expect(await env.IMAGES.head(one.r2_key)).toBeNull();
    expect((await add({ image: png(), alt: 'Picture 7' })).status).toBe(201);
  });

  it('holds a picture added to a live corner until a gardener approves it', async () => {
    const p = await plantLive();
    expect((await post(`/api/edit/${p.token}/images`, form({ image: png(), alt: 'Added later' }))).status).toBe(201);
    const img = await env.DB.prepare('SELECT * FROM images WHERE corner_id = ?').bind(p.id).first<any>();
    expect(img.status).toBe('pending');
    expect((await get(`/img/${img.r2_key}`)).status).toBe(404);
    expect(((await (await get(`/api/corners/${p.slug}`)).json()) as any).corner.images).toEqual([]);
    expect((await pending()).images.map((i: any) => i.id)).toContain(img.id);
    expect((await act('image', img.id, 'approve')).status).toBe(200);
    const pub = await get(`/img/${img.r2_key}`);
    expect(pub.status).toBe(200);
    await pub.arrayBuffer();
  });
});

describe('the gardeners’ API', () => {
  it('answers 401 to every endpoint without the key, and with a wrong one', async () => {
    const paths: [string, string][] = [
      ['GET', '/api/admin/pending'], ['GET', '/api/admin/items'], ['GET', '/api/admin/log'], ['GET', '/api/admin/reasons'],
      ['GET', '/api/admin/img/1'], ['POST', '/api/admin/act'], ['GET', '/api/admin/nothing-here'],
    ];
    for (const [method, path] of paths) {
      const send = (headers: Record<string, string>) =>
        method === 'POST' ? post(path, '{}', { headers }) : get(path, { 'cf-connecting-ip': freshIp(), ...headers });
      const bare = await send({});
      expect(bare.status, `${method} ${path} without key`).toBe(401);
      await bare.arrayBuffer();
      const wrong = await send({ authorization: 'Bearer not-the-key-0123456789' });
      expect(wrong.status, `${method} ${path} wrong key`).toBe(401);
      const body = (await wrong.json()) as any;
      expect(body).toEqual({ ok: false, error: 'unauthorized' });
    }
    const ok = await get('/api/admin/pending', ADMIN);
    expect(ok.status).toBe(200);
  });

  it('does not act without the key', async () => {
    const p = await plant();
    const res = await post('/api/admin/act', JSON.stringify({ type: 'corner', id: p.id, action: 'approve' }), { headers: { 'content-type': 'application/json' } });
    expect(res.status).toBe(401);
    expect((await env.DB.prepare('SELECT status FROM corners WHERE id = ?').bind(p.id).first<any>()).status).toBe('pending');
  });

  it('stops answering after twenty wrong keys from one address', async () => {
    const ip = freshIp();
    for (let i = 0; i < 20; i++) expect((await get('/api/admin/pending', { 'cf-connecting-ip': ip })).status).toBe(401);
    expect((await get('/api/admin/pending', { 'cf-connecting-ip': ip })).status).toBe(429);
  });

  it('hides and removes corners with a reason the keeper can read', async () => {
    const p = await plantLive();
    expect((await act('corner', p.id, 'hide', { reason_code: 'nope' })).status).toBe(400);
    expect((await act('corner', p.id, 'hide', { reason_code: 'real_person' })).status).toBe(200);
    expect((await get(`/c/${p.slug}`)).status).toBe(404);
    const edit = (await (await get(`/api/edit/${p.token}`)).json()) as any;
    expect(edit.corner.status).toBe('hidden');
    expect(edit.corner.removal_reason.length).toBeGreaterThan(0);
    // approving again brings it back to the same plot
    const plot = (await env.DB.prepare('SELECT plot FROM corners WHERE id = ?').bind(p.id).first<any>()).plot;
    expect((await act('corner', p.id, 'approve')).status).toBe(200);
    expect((await env.DB.prepare('SELECT plot FROM corners WHERE id = ?').bind(p.id).first<any>()).plot).toBe(plot);
    expect((await act('corner', p.id, 'remove', { reason_code: 'spam_links' })).status).toBe(200);
    expect((await act('corner', p.id, 'approve')).status).toBe(409);
    expect((await get(`/c/${p.slug}`)).status).toBe(404);
  });
});

describe('self-harm signals', () => {
  it('flags a note, holds it, and points the writer to the care page', async () => {
    const p = await plantLive();
    const res = await post(`/api/corners/${p.slug}/notes`, form(noteFields({ body: 'Since they went I don’t want  to live.' })));
    expect(res.status).toBe(201);
    const made = (await res.json()) as any;
    expect(made.care).toBe(true);
    expect(made.status).toBe('pending');
    expect((await env.DB.prepare('SELECT flags FROM notes WHERE id = ?').bind(made.id).first<any>()).flags).toBe('self_harm');
    expect((await pending()).notes.find((n: any) => n.id === made.id).flags).toEqual(['self_harm']);

    const browser = await post(`/api/corners/${p.slug}/notes`, form(noteFields({ body: 'nie chcę żyć' })), { headers: { accept: 'text/html' } });
    expect(browser.status).toBe(303);
    expect(browser.headers.get('location')).toBe(`/care?held=1&corner=${p.slug}`);
    const care = await get(browser.headers.get('location')!);
    expect(care.status).toBe(200);
    expect(await care.text()).toContain('116 123');

    const plain = (await (await post(`/api/corners/${p.slug}/notes`, form(noteFields()))).json()) as any;
    expect(plain.care).toBe(false);
    expect((await env.DB.prepare('SELECT flags FROM notes WHERE id = ?').bind(plain.id).first<any>()).flags).toBe('');
  });

  it('flags a corner’s own words the same way', async () => {
    const res = await post('/api/corners', form(cornerFields({ about: 'Some nights I think about suicide.' })));
    expect(res.status).toBe(201);
    const made = (await res.json()) as any;
    expect(made.care).toBe(true);
    const row = await env.DB.prepare('SELECT id, flags, status FROM corners WHERE slug = ?').bind(made.slug).first<any>();
    expect(row.flags).toBe('self_harm');
    expect(row.status).toBe('pending');
    expect((await pending()).corners.find((c: any) => c.id === row.id).flags).toEqual(['self_harm']);

    const browser = await post('/api/corners', form(cornerFields({ about: 'I want to die without them.' })), { headers: { accept: 'text/html' } });
    expect(browser.status).toBe(303);
    expect(browser.headers.get('location')).toMatch(/^\/edit\/[A-Za-z0-9_-]+\?new=1&care=1$/);
    const page = await get(browser.headers.get('location')!);
    expect(page.status).toBe(200);
    expect(await page.text()).toContain('116 123');
  });

  it('flags an edit to a live corner', async () => {
    const p = await plantLive();
    const res = await post(`/api/edit/${p.token}`, form(cornerFields({ about: 'I cannot go on like this.' })));
    expect(((await res.json()) as any).care).toBe(true);
    expect((await pending()).edits.find((e: any) => e.corner_id === p.id).flags).toEqual(['self_harm']);
  });
});

describe('pages', () => {
  it('serves every public page, with a strict CSP', async () => {
    for (const path of ['/', '/corners', '/corners?sort=wander', '/garden', '/plant', '/report', '/care', '/about', '/terms', '/privacy', '/garden-shed']) {
      const res = await get(path);
      expect(res.status, path).toBe(200);
      expect(res.headers.get('content-security-policy'), path).toContain("default-src 'self'");
      expect(await res.text(), path).toContain('</html>');
    }
    expect((await get('/nope')).status).toBe(404);
    expect((await get('/c/no-such-corner')).status).toBe(404);
  });

  it('escapes what people write', async () => {
    const p = await plantLive({ companion_name: '<b>Bold</b> & "Co"', about: '<script>alert(1)</script>' });
    const text = await (await get(`/c/${p.slug}`)).text();
    expect(text).not.toContain('<script>alert(1)</script>');
    expect(text).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(text).not.toContain('<b>Bold</b>');
    expect(await (await get('/corners')).text()).not.toContain('<b>Bold</b>');
  });
});
