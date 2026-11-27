// Legal holds (migration 0003). A hold freezes a corner, a note or a picture as evidence:
// the rows are copied into `holds.snapshot`, and the R2 objects listed in `hold_keys` are never deleted
// while the hold is active, even when the keeper deletes their corner or takes a picture down.
//
// Every R2 deletion caused by a keeper goes through deleteObjects() below. (A failed planting deletes
// objects it has just written; nothing can be held yet, so it does not need to.)

import type { Ctx } from './public';
import { Env, cleanLine, cleanText, json, now } from './util';

type HoldTarget = 'corner' | 'note' | 'image';

// D1 allows 100 bound parameters per statement.
const PARAM_CHUNK = 90;

/** The subset of `keys` that an active hold protects. */
export async function heldKeys(env: Env, keys: string[]): Promise<Set<string>> {
  const held = new Set<string>();
  for (let i = 0; i < keys.length; i += PARAM_CHUNK) {
    const part = keys.slice(i, i + PARAM_CHUNK);
    const { results } = await env.DB.prepare(
      `SELECT DISTINCT k.r2_key FROM hold_keys k JOIN holds h ON h.id = k.hold_id
       WHERE h.released_at IS NULL AND k.r2_key IN (${part.map(() => '?').join(',')})`,
    ).bind(...part).all<{ r2_key: string }>();
    for (const r of results) held.add(r.r2_key);
  }
  return held;
}

/** Delete R2 objects, except the ones under an active hold. Returns how many were kept back. */
export async function deleteObjects(env: Env, keys: string[]): Promise<number> {
  if (!keys.length) return 0;
  const held = await heldKeys(env, keys);
  const free = keys.filter((k) => !held.has(k));
  for (let i = 0; i < free.length; i += 500) await env.IMAGES.delete(free.slice(i, i + 500));
  return keys.length - free.length;
}

// What a hold copies. Never the edit-token hash: that is a credential, not evidence.
const cornerCols = `id, slug, companion_name, state, model_label, dates, plant, lamp, about, keeper_name, allow_notes, allow_art, cw_tags,
                    status, flags, removal_reason, plot, created_at, updated_at, approved_at, ip_hash`;

async function snapshotOf(env: Env, type: HoldTarget, id: number): Promise<{ snapshot: unknown; keys: string[] } | null> {
  const db = env.DB;
  if (type === 'image') {
    const image = await db.prepare('SELECT * FROM images WHERE id = ?').bind(id).first<any>();
    return image ? { snapshot: { image }, keys: [image.r2_key] } : null;
  }
  if (type === 'note') {
    const note = await db.prepare('SELECT * FROM notes WHERE id = ?').bind(id).first<any>();
    if (!note) return null;
    const { results: images } = await db.prepare('SELECT * FROM images WHERE note_id = ?').bind(id).all<any>();
    const corner = await db.prepare('SELECT id, slug, companion_name FROM corners WHERE id = ?').bind(note.corner_id).first<any>();
    return { snapshot: { note, images, corner }, keys: images.map((i) => i.r2_key) };
  }
  const corner = await db.prepare(`SELECT ${cornerCols} FROM corners WHERE id = ?`).bind(id).first<any>();
  if (!corner) return null;
  const [notes, images, edits] = await Promise.all([
    db.prepare('SELECT * FROM notes WHERE corner_id = ? ORDER BY id').bind(id).all<any>(),
    db.prepare('SELECT * FROM images WHERE corner_id = ?1 OR note_id IN (SELECT id FROM notes WHERE corner_id = ?1) ORDER BY id').bind(id).all<any>(),
    db.prepare('SELECT * FROM corner_edits WHERE corner_id = ? ORDER BY id').bind(id).all<any>(),
  ]);
  return {
    snapshot: { corner, notes: notes.results, images: images.results, edits: edits.results },
    keys: images.results.map((i) => i.r2_key),
  };
}

const actorOf = (ctx: Ctx) => cleanLine(ctx.req.headers.get('x-gardener') || '', 40) || 'gardener';
const logRow = (ctx: Ctx, type: string, id: number, action: string, text: string, actor: string, t: number) =>
  ctx.env.DB.prepare('INSERT INTO mod_log (target_type, target_id, action, reason_code, reason_text, actor, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(type, id, action, '', text, actor, t);

/** POST /api/admin/hold  { type: 'corner'|'note'|'image', id, reason } */
export async function placeHold(ctx: Ctx): Promise<Response> {
  let body: any;
  try {
    body = await ctx.req.json();
  } catch {
    return json({ ok: false, error: 'bad_json' }, 400);
  }
  const type = body?.type as HoldTarget;
  const id = Number(body?.id);
  if (!['corner', 'note', 'image'].includes(type) || !Number.isInteger(id) || id <= 0) return json({ ok: false, error: 'bad_target' }, 400);
  const reason = cleanText(typeof body.reason === 'string' ? body.reason : '').slice(0, 1000);
  if (!reason) return json({ ok: false, error: 'reason_text_required' }, 400);
  const snap = await snapshotOf(ctx.env, type, id);
  if (!snap) return json({ ok: false, error: 'not_found' }, 404);

  const actor = actorOf(ctx);
  const t = now();
  const row = await ctx.env.DB.prepare(
    'INSERT INTO holds (target_type, target_id, snapshot, reason, actor, created_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id',
  ).bind(type, id, JSON.stringify(snap.snapshot), reason, actor, t).first<{ id: number }>();
  const stmts = [...new Set(snap.keys)].map((k) => ctx.env.DB.prepare('INSERT INTO hold_keys (hold_id, r2_key) VALUES (?, ?)').bind(row!.id, k));
  stmts.push(logRow(ctx, type, id, 'hold', reason, actor, t));
  await ctx.env.DB.batch(stmts);
  return json({ ok: true, hold: row!.id, type, id, objects: snap.keys.length }, 201);
}

/** POST /api/admin/hold/:id/release  { reason }. Objects nobody else holds, and no live row uses, are deleted then. */
export async function releaseHold(ctx: Ctx, holdId: number): Promise<Response> {
  let body: any;
  try {
    body = await ctx.req.json();
  } catch {
    return json({ ok: false, error: 'bad_json' }, 400);
  }
  const reason = cleanText(typeof body?.reason === 'string' ? body.reason : '').slice(0, 1000);
  if (!reason) return json({ ok: false, error: 'reason_text_required' }, 400);
  const { env } = ctx;
  const hold = await env.DB.prepare('SELECT * FROM holds WHERE id = ? AND released_at IS NULL').bind(holdId).first<any>();
  if (!hold) return json({ ok: false, error: 'not_found_or_wrong_state' }, 409);
  const actor = actorOf(ctx);
  const t = now();
  await env.DB.batch([
    env.DB.prepare('UPDATE holds SET released_at = ?, release_reason = ?, released_by = ? WHERE id = ?').bind(t, reason, actor, holdId),
    logRow(ctx, hold.target_type, hold.target_id, 'release_hold', reason, actor, t),
  ]);
  // The keeper may have deleted things while they were held. Those objects are orphans now; finish the deletion.
  const { results } = await env.DB.prepare(
    'SELECT k.r2_key FROM hold_keys k WHERE k.hold_id = ? AND NOT EXISTS (SELECT 1 FROM images i WHERE i.r2_key = k.r2_key)',
  ).bind(holdId).all<{ r2_key: string }>();
  const orphans = results.map((r) => r.r2_key);
  const kept = await deleteObjects(env, orphans);
  return json({ ok: true, hold: holdId, released: true, deleted: orphans.length - kept, still_held_elsewhere: kept });
}

/** GET /api/admin/holds?active=1 — metadata only; the snapshot JSON is included, held pictures are never served. */
export async function listHolds(ctx: Ctx): Promise<Response> {
  const active = ctx.url.searchParams.get('active') !== '0';
  const { results } = await ctx.env.DB.prepare(
    `SELECT h.*, (SELECT COUNT(*) FROM hold_keys k WHERE k.hold_id = h.id) AS objects FROM holds h
     ${active ? 'WHERE h.released_at IS NULL' : ''} ORDER BY h.id DESC LIMIT 200`,
  ).all<any>();
  return json({ ok: true, holds: results.map((h) => ({ ...h, snapshot: JSON.parse(h.snapshot) })) });
}
