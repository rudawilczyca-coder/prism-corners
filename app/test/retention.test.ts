import { env as workerEnv } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RETENTION, retentionPurge } from '../src/worker/retention';
import { act, admin, cornerFields, env, form, get, mockTurnstile, plantLive, png, post } from './helpers';

// Pre-launch item 5: removed things are deleted for good after RETENTION.removedDays, closed reports and
// moderation records after their own periods, and nothing under a legal hold is touched.

beforeEach(() => {
  mockTurnstile();
});
afterEach(() => {
  vi.restoreAllMocks();
});

const DAY = 86400;
const nowS = () => Math.floor(Date.now() / 1000);
const longAgo = () => nowS() - (RETENTION.removedDays + 1) * DAY;
const purge = () => retentionPurge(env as any);
const count = async (sql: string, ...args: unknown[]) => ((await env.DB.prepare(sql).bind(...args).first<any>()) as any).n as number;
const noteFields = (over: Record<string, string | Blob> = {}) => ({ kind: 'note', author_name: 'a visitor', body: 'A kind note.', 'cf-turnstile-response': 't', ...over });

describe('migration 0004', () => {
  it('adds removed_at after the existing migrations, without editing them', async () => {
    const migrations = (workerEnv as any).TEST_MIGRATIONS as { name: string; queries: string[] }[];
    expect(migrations.map((m) => m.name).slice(0, 4)).toEqual(['0001_init.sql', '0002_corner_lamp.sql', '0003_legal_hold.sql', '0004_removed_at.sql']);
    expect(migrations[0].queries.join('\n')).not.toMatch(/removed_at/);
    expect(migrations[3].queries.join('\n')).toMatch(/ALTER TABLE corners\s+ADD COLUMN removed_at INTEGER/);
  });
});

describe('removed_at', () => {
  it('is stamped by a removal and not by hiding', async () => {
    const p = await plantLive({ image1: png(), alt1: 'A picture' });
    expect((await act('corner', p.id, 'hide', { reason_code: 'spam_links' })).status).toBe(200);
    expect((await env.DB.prepare('SELECT removed_at FROM corners WHERE id = ?').bind(p.id).first<any>()).removed_at).toBeNull();
    expect((await act('corner', p.id, 'remove', { reason_code: 'spam_links' })).status).toBe(200);
    const row = await env.DB.prepare('SELECT removed_at FROM corners WHERE id = ?').bind(p.id).first<any>();
    expect(row.removed_at).toBeGreaterThan(nowS() - 60);
  });

  it('reaches the pictures of a removed art note', async () => {
    const p = await plantLive();
    const made = (await (await post(`/api/corners/${p.slug}/notes`, form(noteFields({ kind: 'art', body: 'For you.', alt: 'Art', image: png() })))).json()) as any;
    await act('note', made.id, 'approve');
    expect((await act('note', made.id, 'remove', { reason_code: 'spam_links' })).status).toBe(200);
    const img = await env.DB.prepare('SELECT status, removed_at FROM images WHERE note_id = ?').bind(made.id).first<any>();
    expect(img.status).toBe('removed');
    expect(img.removed_at).toBeGreaterThan(nowS() - 60);
  });
});

describe('retention purge', () => {
  it('leaves freshly removed things alone, and live things always', async () => {
    const live = await plantLive({ image1: png(), alt1: 'Stays' });
    const fresh = await plantLive();
    await act('corner', fresh.id, 'remove', { reason_code: 'spam_links' });
    const r = await purge();
    expect(r.corners).toBe(0);
    expect(await count('SELECT COUNT(*) AS n FROM corners WHERE id IN (?, ?)', live.id, fresh.id)).toBe(2);
    expect((await get(`/c/${live.slug}`)).status).toBe(200);
  });

  it('deletes a long-removed corner with its notes, pictures, cranes and edits, and logs it', async () => {
    const p = await plantLive({ image1: png(), alt1: 'A picture of Test Lantern' });
    const made = (await (await post(`/api/corners/${p.slug}/notes`, form(noteFields({ kind: 'art', body: 'For you.', alt: 'Art', image: png() })))).json()) as any;
    await act('note', made.id, 'approve');
    expect((await post(`/api/corners/${p.slug}/crane`, null)).status).toBe(200);
    const keys = (await env.DB.prepare('SELECT r2_key FROM images WHERE corner_id = ?1 OR note_id = ?2').bind(p.id, made.id).all<any>()).results.map((r) => r.r2_key);
    expect(keys.length).toBe(2);
    for (const k of keys) expect(await env.IMAGES.head(k)).not.toBeNull();

    expect((await act('corner', p.id, 'remove', { reason_code: 'spam_links' })).status).toBe(200);
    await env.DB.prepare('UPDATE corners SET removed_at = ? WHERE id = ?').bind(longAgo(), p.id).run();

    const r = await purge();
    expect(r.corners).toBe(1);
    expect(r.objects).toBe(2);
    expect(r.objects_held).toBe(0);
    for (const k of keys) expect(await env.IMAGES.head(k)).toBeNull();
    expect(await count('SELECT COUNT(*) AS n FROM corners WHERE id = ?', p.id)).toBe(0);
    expect(await count('SELECT COUNT(*) AS n FROM notes WHERE corner_id = ?', p.id)).toBe(0);
    expect(await count('SELECT COUNT(*) AS n FROM images WHERE corner_id = ?1 OR note_id = ?2', p.id, made.id)).toBe(0);
    expect(await count('SELECT COUNT(*) AS n FROM cranes WHERE corner_id = ?', p.id)).toBe(0);
    expect((await get(`/c/${p.slug}`)).status).toBe(404);
    expect((await get(`/edit/${p.token}`)).status).toBe(404);
    const log = await env.DB.prepare("SELECT * FROM mod_log WHERE target_type = 'corner' AND target_id = ? AND action = 'purged'").bind(p.id).first<any>();
    expect(log.actor).toBe('retention');
    // the original removal stays on record
    expect(await count("SELECT COUNT(*) AS n FROM mod_log WHERE target_type = 'corner' AND target_id = ? AND action = 'remove'", p.id)).toBe(1);
  });

  it('deletes a long-removed note and its picture while the corner stays', async () => {
    const p = await plantLive();
    const made = (await (await post(`/api/corners/${p.slug}/notes`, form(noteFields({ kind: 'art', body: 'Gone later.', alt: 'Art', image: png() })))).json()) as any;
    await act('note', made.id, 'approve');
    const key = (await env.DB.prepare('SELECT r2_key FROM images WHERE note_id = ?').bind(made.id).first<any>()).r2_key;
    expect((await act('note', made.id, 'remove', { reason_code: 'spam_links' })).status).toBe(200);
    await env.DB.prepare('UPDATE notes SET removed_at = ? WHERE id = ?').bind(longAgo(), made.id).run();
    await env.DB.prepare('UPDATE images SET removed_at = ? WHERE note_id = ?').bind(longAgo(), made.id).run();

    const r = await purge();
    expect(r.notes).toBe(1);
    expect(r.images).toBe(0); // the picture went with its note, not on its own
    expect(r.objects).toBe(1);
    expect(await env.IMAGES.head(key)).toBeNull();
    expect(await count('SELECT COUNT(*) AS n FROM notes WHERE id = ?', made.id)).toBe(0);
    expect((await get(`/c/${p.slug}`)).status).toBe(200);
  });

  it('deletes a long-removed picture on its own, and a declined edit', async () => {
    const p = await plantLive({ image1: png(), alt1: 'First' });
    const img = await env.DB.prepare('SELECT id, r2_key FROM images WHERE corner_id = ?').bind(p.id).first<any>();
    expect((await act('image', img.id, 'remove', { reason_code: 'spam_links' })).status).toBe(200);
    await env.DB.prepare('UPDATE images SET removed_at = ? WHERE id = ?').bind(longAgo(), img.id).run();

    const r1 = await purge();
    expect(r1.images).toBe(1);
    expect(await env.IMAGES.head(img.r2_key)).toBeNull();
    expect(await count('SELECT COUNT(*) AS n FROM images WHERE id = ?', img.id)).toBe(0);
    expect((await get(`/c/${p.slug}`)).status).toBe(200);

    // a declined keeper edit
    const edited = await post(`/api/edit/${p.token}`, form(cornerFields({ about: 'Changed words 7731.' })));
    expect(edited.status).toBeLessThan(400);
    const edit = await env.DB.prepare("SELECT id FROM corner_edits WHERE corner_id = ? AND status = 'pending'").bind(p.id).first<any>();
    expect((await act('edit', edit.id, 'remove', { reason_code: 'spam_links' })).status).toBe(200);
    expect(await count("SELECT COUNT(*) AS n FROM corner_edits WHERE id = ? AND status = 'removed' AND removed_at IS NOT NULL", edit.id)).toBe(1);
    expect((await purge()).edits).toBe(0);
    await env.DB.prepare('UPDATE corner_edits SET removed_at = ? WHERE id = ?').bind(longAgo(), edit.id).run();
    expect((await purge()).edits).toBe(1);
    expect(await count('SELECT COUNT(*) AS n FROM corner_edits WHERE id = ?', edit.id)).toBe(0);
  });

  it('skips anything under an active legal hold, then takes it after release', async () => {
    const p = await plantLive({ image1: png(), alt1: 'Evidence' });
    const key = (await env.DB.prepare('SELECT r2_key FROM images WHERE corner_id = ?').bind(p.id).first<any>()).r2_key;
    const held = await admin('/hold', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-gardener': 'test-gardener' },
      body: JSON.stringify({ type: 'image', id: (await env.DB.prepare('SELECT id FROM images WHERE corner_id = ?').bind(p.id).first<any>()).id, reason: 'Police request (test).' }),
    });
    expect(held.status).toBe(201);
    const holdId = ((await held.json()) as any).hold;

    expect((await act('corner', p.id, 'remove', { reason_code: 'illegal' })).status).toBe(200);
    await env.DB.prepare('UPDATE corners SET removed_at = ? WHERE id = ?').bind(longAgo(), p.id).run();

    // a hold on the corner's picture protects the whole corner from the purge
    const r1 = await purge();
    expect(r1.corners).toBe(0);
    expect(await count('SELECT COUNT(*) AS n FROM corners WHERE id = ?', p.id)).toBe(1);
    expect(await env.IMAGES.head(key)).not.toBeNull();

    const released = await admin(`/hold/${holdId}/release`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-gardener': 'test-gardener' },
      body: JSON.stringify({ reason: 'Case closed (test).' }),
    });
    expect(released.status).toBe(200);
    expect(((await released.json()) as any).deleted).toBe(0); // the row still used the object; nothing was orphaned

    const r2 = await purge();
    expect(r2.corners).toBe(1);
    expect(r2.objects).toBe(1);
    expect(await env.IMAGES.head(key)).toBeNull();
    expect(await count('SELECT COUNT(*) AS n FROM corners WHERE id = ?', p.id)).toBe(0);
  });

  it('deletes old closed reports and old moderation records, never open reports', async () => {
    const p = await plantLive();
    const report = async () => {
      const res = await post('/api/reports', form({ target_type: 'corner', corner_slug: p.slug, reason: 'spam', details: 'Looks like spam, honestly.', contact: 'r@example.org', good_faith: '1', 'cf-turnstile-response': 't' }));
      expect(res.status).toBe(201);
      return (await env.DB.prepare('SELECT MAX(id) AS id FROM reports').first<any>()).id as number;
    };
    const open = await report();
    const closed = await report();
    expect((await act('report', closed, 'close', { reason_text: 'Not spam.' })).status).toBe(200);
    const old = nowS() - (RETENTION.closedReportsDays + 1) * DAY;
    await env.DB.prepare('UPDATE reports SET created_at = ?1, closed_at = CASE WHEN closed_at IS NULL THEN NULL ELSE ?1 END WHERE id IN (?2, ?3)').bind(old, open, closed).run();
    await env.DB.prepare("INSERT INTO mod_log (target_type, target_id, action, reason_code, reason_text, actor, created_at) VALUES ('corner', ?, 'remove', 'spam_links', '', 'old-gardener', ?)")
      .bind(p.id, nowS() - (RETENTION.modLogDays + 1) * DAY).run();

    const r = await purge();
    expect(r.reports).toBe(1);
    expect(r.mod_log).toBeGreaterThanOrEqual(1);
    expect(await count('SELECT COUNT(*) AS n FROM reports WHERE id = ?', open)).toBe(1);
    expect(await count('SELECT COUNT(*) AS n FROM reports WHERE id = ?', closed)).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM mod_log WHERE actor = 'old-gardener'")).toBe(0);
  });
});
