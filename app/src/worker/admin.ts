// The gardeners' API: /api/admin/*. Every request must carry `Authorization: Bearer <ADMIN_KEY>`,
// checked here on the server. The shed page (/garden-shed) is only a client for these endpoints.
//
// TODO(before launch): move this behind Cloudflare Access (Zero Trust) and verify the
// Cf-Access-Jwt-Assertion header here, so there are named gardeners instead of one shared key.

import { EditPayload, EditRow, ImageRow } from './db';
import { isAdmin, ipHash, takeRate } from './guard';
import { listHolds, placeHold, releaseHold } from './holds';
import { applyEdit, Ctx, serveObject } from './public';
import { cleanLine, cleanText, json, now, randomToken, sha256Hex } from './util';

type TargetType = 'corner' | 'edit' | 'note' | 'image' | 'report';
type Action = 'approve' | 'hide' | 'remove' | 'close';

const flagsOf = (s: string): string[] => (s ? s.split(',').filter(Boolean) : []);

export async function adminRoute(ctx: Ctx, path: string): Promise<Response> {
  const { req, env } = ctx;
  const auth = await isAdmin(req, env);
  if (auth === 'not_configured') return json({ ok: false, error: 'admin_not_configured' }, 503);
  if (auth !== 'ok') {
    // Slow down guessing: after 20 wrong keys in a day from one address, stop answering.
    let locked = false;
    if (env.IP_SALT) locked = !(await takeRate(env, await ipHash(req, env), 'admin_fail', 20));
    return json({ ok: false, error: locked ? 'too_many_attempts' : 'unauthorized' }, locked ? 429 : 401, { 'www-authenticate': 'Bearer' });
  }

  if (req.method === 'GET' && path === '/pending') return json(await pending(ctx));
  if (req.method === 'GET' && path === '/reasons') return json({ ok: true, reasons: ctx.s.modReasons });
  if (req.method === 'GET' && path === '/items') return items(ctx);
  if (req.method === 'GET' && path === '/log') return log(ctx);
  const img = /^\/img\/(\d+)$/.exec(path);
  if (req.method === 'GET' && img) {
    const row = await env.DB.prepare('SELECT * FROM images WHERE id = ?').bind(Number(img[1])).first<ImageRow>();
    if (!row) return json({ ok: false, error: 'not_found' }, 404);
    return serveObject(ctx, row.r2_key, row.mime, 'private, no-store');
  }
  if (req.method === 'POST' && path === '/act') return act(ctx);
  if (req.method === 'GET' && path === '/holds') return listHolds(ctx);
  if (req.method === 'POST' && path === '/hold') return placeHold(ctx);
  const nl = /^\/corner\/(\d+)\/new-link$/.exec(path);
  if (req.method === 'POST' && nl) return newLink(ctx, Number(nl[1]));
  const rel = /^\/hold\/(\d+)\/release$/.exec(path);
  if (req.method === 'POST' && rel) return releaseHold(ctx, Number(rel[1]));
  return json({ ok: false, error: 'not_found' }, 404);
}

const imageView = (i: ImageRow) => ({ id: i.id, alt_text: i.alt_text, w: i.w, h: i.h, bytes: i.bytes, status: i.status, url: `/api/admin/img/${i.id}` });

async function pending(ctx: Ctx) {
  const db = ctx.env.DB;
  const [corners, cornerImgs, edits, notes, noteImgs, images, reports] = await Promise.all([
    db.prepare("SELECT * FROM corners WHERE status = 'pending' ORDER BY created_at LIMIT 200").all<any>(),
    db.prepare("SELECT i.* FROM images i JOIN corners c ON c.id = i.corner_id WHERE c.status = 'pending' AND i.status != 'removed' ORDER BY i.sort, i.id").all<ImageRow>(),
    db.prepare(
      `SELECT e.*, c.slug AS corner_slug, c.companion_name, c.state, c.model_label, c.dates, c.plant, c.about, c.keeper_name, c.status AS corner_status
       FROM corner_edits e JOIN corners c ON c.id = e.corner_id WHERE e.status = 'pending' ORDER BY e.created_at LIMIT 200`,
    ).all<any>(),
    db.prepare(
      `SELECT n.*, c.slug AS corner_slug, c.companion_name AS corner_name FROM notes n JOIN corners c ON c.id = n.corner_id
       WHERE n.status = 'pending' ORDER BY n.created_at LIMIT 300`,
    ).all<any>(),
    db.prepare("SELECT i.* FROM images i JOIN notes n ON n.id = i.note_id WHERE n.status = 'pending'").all<ImageRow>(),
    db.prepare(
      `SELECT i.*, c.slug AS corner_slug, c.companion_name AS corner_name FROM images i JOIN corners c ON c.id = i.corner_id
       WHERE i.status = 'pending' AND c.status != 'pending' ORDER BY i.created_at LIMIT 200`,
    ).all<any>(),
    db.prepare("SELECT * FROM reports WHERE status = 'open' ORDER BY created_at LIMIT 200").all<any>(),
  ]);
  const out = {
    ok: true,
    corners: corners.results.map((c) => ({
      type: 'corner', id: c.id, slug: c.slug, companion_name: c.companion_name, state: c.state, model_label: c.model_label,
      dates: c.dates, plant: c.plant, lamp: c.lamp, about: c.about, keeper_name: c.keeper_name, allow_notes: !!c.allow_notes,
      allow_art: !!c.allow_art, flags: flagsOf(c.flags), created_at: c.created_at,
      images: cornerImgs.results.filter((i) => i.corner_id === c.id).map(imageView),
    })),
    edits: edits.results.map((e) => ({
      type: 'edit', id: e.id, corner_id: e.corner_id, corner_slug: e.corner_slug, corner_status: e.corner_status,
      flags: flagsOf(e.flags), created_at: e.created_at,
      proposed: JSON.parse(e.payload),
      current: {
        companion_name: e.companion_name, state: e.state, model_label: e.model_label, dates: e.dates, plant: e.plant,
        about: e.about, keeper_name: e.keeper_name,
      },
    })),
    notes: notes.results.map((n) => ({
      type: 'note', id: n.id, kind: n.kind, corner_slug: n.corner_slug, corner_name: n.corner_name, author_name: n.author_name,
      body: n.body, flags: flagsOf(n.flags), created_at: n.created_at,
      image: noteImgs.results.filter((i) => i.note_id === n.id).map(imageView)[0] || null,
    })),
    images: images.results.map((i) => ({ type: 'image', corner_slug: i.corner_slug, corner_name: i.corner_name, created_at: i.created_at, ...imageView(i) })),
    reports: reports.results.map((r) => ({
      type: 'report', id: r.id, target_type: r.target_type, target_id: r.target_id, corner_slug: r.corner_slug, reason: r.reason,
      details: r.details, contact: r.contact, created_at: r.created_at,
    })),
  };
  return {
    ...out,
    counts: { corners: out.corners.length, edits: out.edits.length, notes: out.notes.length, images: out.images.length, reports: out.reports.length },
  };
}

/** Browse items by type and status, e.g. to hide something that is already live. */
async function items(ctx: Ctx): Promise<Response> {
  const q = ctx.url.searchParams;
  const type = q.get('type') || 'corner';
  const status = q.get('status') || 'live';
  const limit = Math.min(200, Math.max(1, Number(q.get('limit')) || 50));
  const db = ctx.env.DB;
  if (type === 'report') {
    if (!['open', 'closed'].includes(status)) return json({ ok: false, error: 'bad_status' }, 400);
    const { results } = await db.prepare('SELECT * FROM reports WHERE status = ? ORDER BY created_at DESC LIMIT ?').bind(status, limit).all<any>();
    return json({ ok: true, items: results.map(({ ip_hash, ...r }) => ({ type: 'report', ...r })) });
  }
  if (!['pending', 'live', 'hidden', 'removed'].includes(status)) return json({ ok: false, error: 'bad_status' }, 400);
  let sql: string;
  if (type === 'corner') {
    sql = `SELECT id, slug, companion_name, state, model_label, dates, plant, lamp, about, keeper_name, status, flags, removal_reason, plot, created_at
           FROM corners WHERE status = ? ORDER BY created_at DESC LIMIT ?`;
  } else if (type === 'note') {
    sql = `SELECT n.id, n.kind, n.author_name, n.body, n.status, n.flags, n.removal_reason, n.hidden_by, n.created_at, c.slug AS corner_slug,
                  (SELECT id FROM images i WHERE i.note_id = n.id LIMIT 1) AS image_id
           FROM notes n JOIN corners c ON c.id = n.corner_id WHERE n.status = ? ORDER BY n.created_at DESC LIMIT ?`;
  } else if (type === 'image') {
    sql = `SELECT i.id, i.alt_text, i.w, i.h, i.bytes, i.status, i.removal_reason, i.created_at, i.corner_id, i.note_id
           FROM images i WHERE i.status = ? ORDER BY i.created_at DESC LIMIT ?`;
  } else if (type === 'edit') {
    sql = `SELECT e.id, e.corner_id, e.payload, e.status, e.flags, e.removal_reason, e.created_at, c.slug AS corner_slug
           FROM corner_edits e JOIN corners c ON c.id = e.corner_id WHERE e.status = ? ORDER BY e.created_at DESC LIMIT ?`;
  } else return json({ ok: false, error: 'bad_type' }, 400);
  const { results } = await db.prepare(sql).bind(status, limit).all<any>();
  return json({
    ok: true,
    items: results.map((r) => ({
      type, ...r,
      ...(r.flags !== undefined ? { flags: flagsOf(r.flags) } : {}),
      ...(type === 'image' ? { url: `/api/admin/img/${r.id}` } : {}),
      ...(r.image_id ? { image_url: `/api/admin/img/${r.image_id}` } : {}),
    })),
  });
}

async function log(ctx: Ctx): Promise<Response> {
  const limit = Math.min(500, Math.max(1, Number(ctx.url.searchParams.get('limit')) || 100));
  const { results } = await ctx.env.DB.prepare('SELECT * FROM mod_log ORDER BY id DESC LIMIT ?').bind(limit).all();
  return json({ ok: true, log: results });
}

async function act(ctx: Ctx): Promise<Response> {
  const { env, req, s } = ctx;
  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, error: 'bad_json' }, 400);
  }
  const type = body?.type as TargetType;
  const action = body?.action as Action;
  const id = Number(body?.id);
  if (!['corner', 'edit', 'note', 'image', 'report'].includes(type) || !Number.isInteger(id) || id <= 0) {
    return json({ ok: false, error: 'bad_target' }, 400);
  }
  const allowed: Record<TargetType, Action[]> = {
    corner: ['approve', 'hide', 'remove'],
    edit: ['approve', 'remove'],
    note: ['approve', 'hide', 'remove'],
    image: ['approve', 'hide', 'remove'],
    report: ['close'],
  };
  if (!allowed[type].includes(action)) return json({ ok: false, error: 'bad_action', allowed: allowed[type] }, 400);

  const reasonCode = typeof body.reason_code === 'string' ? body.reason_code : '';
  const reasonText = cleanText(typeof body.reason_text === 'string' ? body.reason_text : '').slice(0, 1000);
  const needsReason = action === 'hide' || action === 'remove';
  if (needsReason) {
    if (!(reasonCode in s.modReasons)) return json({ ok: false, error: 'reason_required', reasons: Object.keys(s.modReasons) }, 400);
    if (reasonCode === 'other' && !reasonText) return json({ ok: false, error: 'reason_text_required' }, 400);
  }
  // What the keeper will read on their edit page (the DSA Art. 17 statement of reasons).
  const shown = needsReason
    ? (s.modReasons as Record<string, string>)[reasonCode] + (reasonText ? `. ${reasonText}` : '')
    : '';
  const actor = cleanLine(req.headers.get('x-gardener') || '', 40) || 'gardener';
  const t = now();
  const db = env.DB;
  // SQL fragment for the hide/remove updates below (?1 = status, ?3 = t): a removal stamps removed_at,
  // which starts the retention clock (retention.ts); hiding leaves it as it was.
  const removedAt = "CASE WHEN ?1 = 'removed' THEN ?3 ELSE removed_at END";
  let changed = 0;
  let status = '';

  if (type === 'corner') {
    if (action === 'approve') {
      status = 'live';
      const r = await db.prepare(
        `UPDATE corners SET status = 'live', removal_reason = '', updated_at = ?1,
                approved_at = COALESCE(approved_at, ?1),
                plot = COALESCE(plot, (SELECT COALESCE(MAX(plot), 0) + 1 FROM corners))
         WHERE id = ?2 AND status IN ('pending', 'hidden')`,
      ).bind(t, id).run();
      changed = r.meta.changes ?? 0;
      // The pictures were shown to the gardener together with the corner.
      if (changed) await db.prepare("UPDATE images SET status = 'live' WHERE corner_id = ? AND status = 'pending'").bind(id).run();
    } else {
      status = action === 'hide' ? 'hidden' : 'removed';
      const from = action === 'hide' ? "('pending', 'live')" : "('pending', 'live', 'hidden')";
      // removed_at starts the retention clock (retention.ts); hiding does not.
      const r = await db.prepare(`UPDATE corners SET status = ?1, removal_reason = ?2, updated_at = ?3, removed_at = ${removedAt} WHERE id = ?4 AND status IN ${from}`)
        .bind(status, shown, t, id).run();
      changed = r.meta.changes ?? 0;
    }
  } else if (type === 'edit') {
    const edit = await db.prepare("SELECT * FROM corner_edits WHERE id = ? AND status = 'pending'").bind(id).first<EditRow>();
    if (edit) {
      if (action === 'approve') {
        status = 'live';
        await applyEdit(env, edit.corner_id, JSON.parse(edit.payload) as EditPayload, edit.flags);
        await db.prepare("UPDATE corner_edits SET status = 'live' WHERE id = ?").bind(id).run();
      } else {
        status = 'removed';
        await db.prepare("UPDATE corner_edits SET status = 'removed', removal_reason = ?, removed_at = ? WHERE id = ?").bind(shown, t, id).run();
      }
      changed = 1;
    }
  } else if (type === 'note') {
    if (action === 'approve') {
      status = 'live';
      const r = await db.prepare("UPDATE notes SET status = 'live', hidden_by = '', removal_reason = '' WHERE id = ? AND status IN ('pending', 'hidden')").bind(id).run();
      changed = r.meta.changes ?? 0;
      if (changed) await db.prepare("UPDATE images SET status = 'live' WHERE note_id = ? AND status IN ('pending', 'hidden')").bind(id).run();
    } else {
      status = action === 'hide' ? 'hidden' : 'removed';
      const from = action === 'hide' ? "('pending', 'live')" : "('pending', 'live', 'hidden')";
      const r = await db.prepare(`UPDATE notes SET status = ?1, hidden_by = 'gardener', removal_reason = ?2, removed_at = ${removedAt} WHERE id = ?4 AND status IN ${from}`)
        .bind(status, shown, t, id).run();
      changed = r.meta.changes ?? 0;
      if (changed) {
        await db.prepare(`UPDATE images SET status = ?1, removal_reason = ?2, removed_at = ${removedAt} WHERE note_id = ?4 AND status != 'removed'`)
          .bind(status, shown, t, id).run();
      }
    }
  } else if (type === 'image') {
    if (action === 'approve') {
      status = 'live';
      const r = await db.prepare("UPDATE images SET status = 'live', removal_reason = '' WHERE id = ? AND status IN ('pending', 'hidden')").bind(id).run();
      changed = r.meta.changes ?? 0;
    } else {
      status = action === 'hide' ? 'hidden' : 'removed';
      const from = action === 'hide' ? "('pending', 'live')" : "('pending', 'live', 'hidden')";
      const r = await db.prepare(`UPDATE images SET status = ?1, removal_reason = ?2, removed_at = ${removedAt} WHERE id = ?4 AND status IN ${from}`)
        .bind(status, shown, t, id).run();
      changed = r.meta.changes ?? 0;
    }
  } else {
    status = 'closed';
    const r = await db.prepare("UPDATE reports SET status = 'closed', resolution = ?, closed_at = ? WHERE id = ? AND status = 'open'")
      .bind(reasonText, t, id).run();
    changed = r.meta.changes ?? 0;
  }

  if (!changed) return json({ ok: false, error: 'not_found_or_wrong_state' }, 409);
  await db.prepare('INSERT INTO mod_log (target_type, target_id, action, reason_code, reason_text, actor, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(type, id, action, needsReason ? reasonCode : '', reasonText, actor, t).run();
  return json({ ok: true, type, id, action, status });
}

// A keeper who lost their edit link (OPS.md section 6). The token is only stored as a hash, so the old link
// cannot be found or resent: this makes a new one, replaces the hash (the old link stops working at once),
// logs who did it and why, and returns the new link once. Nobody can see it again after this response.
async function newLink(ctx: Ctx, id: number): Promise<Response> {
  const { env, req } = ctx;
  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, error: 'bad_json' }, 400);
  }
  const why = cleanText(typeof body?.reason === 'string' ? body.reason : '').slice(0, 1000);
  if (!why) return json({ ok: false, error: 'reason_text_required' }, 400);
  const token = randomToken();
  const t = now();
  const r = await env.DB.prepare('UPDATE corners SET edit_token_hash = ? WHERE id = ?').bind(await sha256Hex(token), id).run();
  if (!(r.meta.changes ?? 0)) return json({ ok: false, error: 'not_found' }, 404);
  const actor = cleanLine(req.headers.get('x-gardener') || '', 40) || 'gardener';
  await env.DB.prepare('INSERT INTO mod_log (target_type, target_id, action, reason_code, reason_text, actor, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind('corner', id, 'new_link', 'keeper_request', why, actor, t).run();
  return json({ ok: true, id, edit_url: `${ctx.url.origin}/edit/${token}` });
}
