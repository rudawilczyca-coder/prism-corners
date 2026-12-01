// Retention (pre-launch item 5, migration 0004). What the daily cron deletes for good, and when.
//
// Removing something in the shed takes it out of the garden but keeps it, so that a complaint, a keeper's
// question or a legal claim can still be answered. This module is the other half: after RETENTION days the
// kept copy goes too, rows and R2 objects, exactly as a keeper's own delete would do it.
//
// Rules:
//   - Only rows whose status is 'removed' (or reports that are 'closed') are ever touched. Pending, live and
//     hidden things are someone's choice and stay until they decide otherwise.
//   - Anything under an active legal hold is skipped entirely: not the rows, not the objects, and not a corner
//     whose note or picture is held, because deleting the corner would cascade into the held note. holds.ts
//     keeps the objects safe anyway (deleteObjects), but the purge should not even start on held things.
//   - Every R2 deletion goes through deleteObjects(), so a held key is never deleted by mistake.
//   - Each run deletes at most BATCH rows per kind. The cron is daily; a backlog drains over a few days and no
//     single run can hit the Worker's CPU limit on a bad day.
//   - A purged corner, note or picture leaves one mod_log row ('purged', actor 'retention'), so the Art. 17
//     record still shows that the thing existed, was removed, and was later deleted on schedule.
//
// The privacy page (legal.en.ts, "How long we keep things") states these periods in words; change both together.

import { deleteObjects } from './holds';
import { Env, now } from './util';

const DAY = 86400;

/** Retention periods in days. Alice's to confirm; the privacy page must match. */
export const RETENTION = {
  /** Corners, notes, artwork and pictures removed by a gardener; keeper edits that were declined. */
  removedDays: 180,
  /** Closed reports (DSA Art. 16 notices), including a reporter's contact address. Open reports are never purged. */
  closedReportsDays: 3 * 365,
  /** Moderation records (DSA Art. 17 statements of reasons). */
  modLogDays: 3 * 365,
} as const;

/** Rows per kind per run. */
export const BATCH = 200;

export interface RetentionResult {
  corners: number;
  notes: number;
  images: number;
  edits: number;
  reports: number;
  mod_log: number;
  objects: number; // R2 objects deleted
  objects_held: number; // R2 objects left in place because a hold protects them
}

const holdsOnCorner = `EXISTS (SELECT 1 FROM holds h WHERE h.released_at IS NULL AND (
     (h.target_type = 'corner' AND h.target_id = c.id)
  OR (h.target_type = 'note'   AND h.target_id IN (SELECT id FROM notes WHERE corner_id = c.id))
  OR (h.target_type = 'image'  AND h.target_id IN (SELECT id FROM images WHERE corner_id = c.id OR note_id IN (SELECT id FROM notes WHERE corner_id = c.id)))
))`;
const holdsOnNote = `EXISTS (SELECT 1 FROM holds h WHERE h.released_at IS NULL AND (
     (h.target_type = 'note'  AND h.target_id = n.id)
  OR (h.target_type = 'image' AND h.target_id IN (SELECT id FROM images WHERE note_id = n.id))
))`;
const holdsOnImage = `EXISTS (SELECT 1 FROM holds h WHERE h.released_at IS NULL AND h.target_type = 'image' AND h.target_id = i.id)`;

const ids = (rows: { id: number }[]) => rows.map((r) => r.id);
const marks = (n: number) => Array.from({ length: n }, () => '?').join(',');
const logRow = (env: Env, type: string, id: number, t: number) =>
  env.DB.prepare("INSERT INTO mod_log (target_type, target_id, action, reason_code, reason_text, actor, created_at) VALUES (?, ?, 'purged', 'retention', '', 'retention', ?)")
    .bind(type, id, t);

/** Delete objects, add up what went and what a hold kept back. */
async function dropObjects(env: Env, keys: string[], r: RetentionResult): Promise<void> {
  if (!keys.length) return;
  const held = await deleteObjects(env, keys);
  r.objects += keys.length - held;
  r.objects_held += held;
}

/** The daily retention purge. Safe to run at any time, any number of times. */
export async function retentionPurge(env: Env, t: number = now()): Promise<RetentionResult> {
  const db = env.DB;
  const r: RetentionResult = { corners: 0, notes: 0, images: 0, edits: 0, reports: 0, mod_log: 0, objects: 0, objects_held: 0 };
  const removedBefore = t - RETENTION.removedDays * DAY;

  // 1. Removed corners, with everything that hangs off them (as a keeper's delete does it).
  const corners = ids((await db.prepare(
    `SELECT c.id FROM corners c WHERE c.status = 'removed' AND c.removed_at IS NOT NULL AND c.removed_at < ?1 AND NOT ${holdsOnCorner}
     ORDER BY c.removed_at LIMIT ${BATCH}`,
  ).bind(removedBefore).all<{ id: number }>()).results);
  if (corners.length) {
    const inList = marks(corners.length);
    const { results } = await db.prepare(
      `SELECT r2_key FROM images WHERE corner_id IN (${inList}) OR note_id IN (SELECT id FROM notes WHERE corner_id IN (${inList}))`,
    ).bind(...corners, ...corners).all<{ r2_key: string }>();
    await dropObjects(env, results.map((x) => x.r2_key), r);
    await db.batch([
      db.prepare(`DELETE FROM images WHERE corner_id IN (${inList}) OR note_id IN (SELECT id FROM notes WHERE corner_id IN (${inList}))`).bind(...corners, ...corners),
      db.prepare(`DELETE FROM notes WHERE corner_id IN (${inList})`).bind(...corners),
      db.prepare(`DELETE FROM cranes WHERE corner_id IN (${inList})`).bind(...corners),
      db.prepare(`DELETE FROM corner_edits WHERE corner_id IN (${inList})`).bind(...corners),
      db.prepare(`DELETE FROM corners WHERE id IN (${inList})`).bind(...corners),
      ...corners.map((id) => logRow(env, 'corner', id, t)),
    ]);
    r.corners = corners.length;
  }

  // 2. Removed notes and artwork whose corner is still here, with their pictures.
  const notes = ids((await db.prepare(
    `SELECT n.id FROM notes n WHERE n.status = 'removed' AND n.removed_at IS NOT NULL AND n.removed_at < ?1 AND NOT ${holdsOnNote}
     ORDER BY n.removed_at LIMIT ${BATCH}`,
  ).bind(removedBefore).all<{ id: number }>()).results);
  if (notes.length) {
    const inList = marks(notes.length);
    const { results } = await db.prepare(`SELECT r2_key FROM images WHERE note_id IN (${inList})`).bind(...notes).all<{ r2_key: string }>();
    await dropObjects(env, results.map((x) => x.r2_key), r);
    await db.batch([
      db.prepare(`DELETE FROM images WHERE note_id IN (${inList})`).bind(...notes),
      db.prepare(`DELETE FROM notes WHERE id IN (${inList})`).bind(...notes),
      ...notes.map((id) => logRow(env, 'note', id, t)),
    ]);
    r.notes = notes.length;
  }

  // 3. Removed pictures whose owner (corner or note) is still here.
  const images = (await db.prepare(
    `SELECT i.id, i.r2_key FROM images i WHERE i.status = 'removed' AND i.removed_at IS NOT NULL AND i.removed_at < ?1 AND NOT ${holdsOnImage}
     ORDER BY i.removed_at LIMIT ${BATCH}`,
  ).bind(removedBefore).all<{ id: number; r2_key: string }>()).results;
  if (images.length) {
    await dropObjects(env, images.map((x) => x.r2_key), r);
    await db.batch([
      db.prepare(`DELETE FROM images WHERE id IN (${marks(images.length)})`).bind(...images.map((x) => x.id)),
      ...images.map((x) => logRow(env, 'image', x.id, t)),
    ]);
    r.images = images.length;
  }

  // 4. Declined keeper edits. The keeper has had the reason on their edit page for the whole period.
  const edits = await db.prepare(
    `DELETE FROM corner_edits WHERE id IN (SELECT id FROM corner_edits WHERE status = 'removed' AND removed_at IS NOT NULL AND removed_at < ? ORDER BY removed_at LIMIT ${BATCH})`,
  ).bind(removedBefore).run();
  r.edits = edits.meta.changes ?? 0;

  // 5. Closed reports. Open ones stay, however old: they are still someone's unanswered notice.
  const reports = await db.prepare(
    `DELETE FROM reports WHERE id IN (SELECT id FROM reports WHERE status = 'closed' AND closed_at IS NOT NULL AND closed_at < ? ORDER BY closed_at LIMIT ${BATCH})`,
  ).bind(t - RETENTION.closedReportsDays * DAY).run();
  r.reports = reports.meta.changes ?? 0;

  // 6. Moderation records.
  const log = await db.prepare(
    `DELETE FROM mod_log WHERE id IN (SELECT id FROM mod_log WHERE created_at < ? ORDER BY created_at LIMIT ${BATCH})`,
  ).bind(t - RETENTION.modLogDays * DAY).run();
  r.mod_log = log.meta.changes ?? 0;

  return r;
}
