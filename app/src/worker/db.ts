// Row types and the read queries shared by pages and the JSON API.

import { GROVE_SIZE, PLANT_IDS, isLamp, packLamp, packSlot, plotPlace, slotOfPlot } from '../shared/layout';
import { Env, now } from './util';

export type Status = 'pending' | 'live' | 'hidden' | 'removed';

export interface CornerRow {
  id: number;
  slug: string;
  companion_name: string;
  state: 'resting' | 'moving' | 'at_home';
  model_label: string;
  dates: string;
  plant: string;
  about: string;
  keeper_name: string;
  allow_notes: number;
  allow_art: number;
  cw_tags: string;
  status: Status;
  flags: string;
  removal_reason: string;
  edit_token_hash: string;
  plot: number | null;
  /** The lamp the keeper chose (one of LAMP_IDS), or null: then the garden's own choice for the plot stands. */
  lamp: string | null;
  created_at: number;
  updated_at: number;
  approved_at: number | null;
  ip_hash: string | null;
}

export interface ImageRow {
  id: number;
  corner_id: number | null;
  note_id: number | null;
  r2_key: string;
  mime: string;
  bytes: number;
  w: number;
  h: number;
  alt_text: string;
  status: Status;
  removal_reason: string;
  sort: number;
  created_at: number;
}

export interface NoteRow {
  id: number;
  corner_id: number;
  author_name: string;
  body: string;
  kind: 'note' | 'art';
  status: Status;
  flags: string;
  removal_reason: string;
  hidden_by: string;
  created_at: number;
  ip_hash: string | null;
}

export interface EditRow {
  id: number;
  corner_id: number;
  payload: string;
  status: Status;
  flags: string;
  removal_reason: string;
  created_at: number;
}

/** The fields a keeper may change through an edit (held until approved). */
export interface EditPayload {
  companion_name: string;
  state: CornerRow['state'];
  model_label: string;
  dates: string;
  plant: string;
  about: string;
  keeper_name: string;
  image_alts?: Record<string, string>;
}

export interface CornerCard {
  slug: string;
  companion_name: string;
  state: CornerRow['state'];
  plant: string;
  model_label: string;
  dates: string;
  cranes: number;
  lamp: string | null;
  plot: number | null;
}

export const PAGE_SIZE = 24;

export async function listLiveCorners(
  env: Env,
  opts: { state?: string; sort?: 'newest' | 'wander'; page?: number; q?: string },
): Promise<{ corners: CornerCard[]; hasMore: boolean }> {
  const where = ["c.status = 'live'"];
  const binds: unknown[] = [];
  if (opts.state) {
    where.push('c.state = ?');
    binds.push(opts.state);
  }
  if (opts.q) {
    // Search by name. % and _ in what the visitor typed are plain characters, not wildcards.
    where.push("c.companion_name LIKE ? ESCAPE '\\'");
    binds.push('%' + opts.q.replace(/[\\%_]/g, (ch) => '\\' + ch) + '%');
  }
  const page = Math.max(1, opts.page || 1);
  const order = opts.sort === 'wander' ? 'RANDOM()' : 'c.approved_at DESC, c.id DESC';
  const offset = opts.sort === 'wander' ? 0 : (page - 1) * PAGE_SIZE;
  const { results } = await env.DB.prepare(
    `SELECT c.slug, c.companion_name, c.state, c.plant, c.model_label, c.dates, c.lamp, c.plot,
            COALESCE((SELECT SUM(count) FROM cranes k WHERE k.corner_id = c.id), 0) AS cranes
     FROM corners c WHERE ${where.join(' AND ')}
     ORDER BY ${order} LIMIT ? OFFSET ?`,
  )
    .bind(...binds, PAGE_SIZE + 1, offset)
    .all<CornerCard>();
  return { corners: results.slice(0, PAGE_SIZE), hasMore: opts.sort !== 'wander' && results.length > PAGE_SIZE };
}

export async function getCornerBySlug(env: Env, slug: string): Promise<CornerRow | null> {
  return env.DB.prepare('SELECT * FROM corners WHERE slug = ?').bind(slug).first<CornerRow>();
}

export async function getLiveCorner(env: Env, slug: string): Promise<CornerRow | null> {
  return env.DB.prepare("SELECT * FROM corners WHERE slug = ? AND status = 'live'").bind(slug).first<CornerRow>();
}

export async function getCornerByTokenHash(env: Env, hash: string): Promise<CornerRow | null> {
  return env.DB.prepare('SELECT * FROM corners WHERE edit_token_hash = ?').bind(hash).first<CornerRow>();
}

export async function craneTotal(env: Env, cornerId: number): Promise<number> {
  const r = await env.DB.prepare('SELECT COALESCE(SUM(count), 0) AS n FROM cranes WHERE corner_id = ?')
    .bind(cornerId)
    .first<{ n: number }>();
  return r?.n ?? 0;
}

export async function cornerImages(env: Env, cornerId: number, onlyLive: boolean): Promise<ImageRow[]> {
  const { results } = await env.DB.prepare(
    `SELECT * FROM images WHERE corner_id = ? ${onlyLive ? "AND status = 'live'" : ''} ORDER BY sort, id`,
  )
    .bind(cornerId)
    .all<ImageRow>();
  return results;
}

export interface PublicNote {
  id: number;
  kind: 'note' | 'art';
  author_name: string;
  body: string;
  created_at: number;
  image: { r2_key: string; alt_text: string; w: number; h: number } | null;
}

export async function liveNotes(env: Env, cornerId: number): Promise<PublicNote[]> {
  const { results } = await env.DB.prepare(
    `SELECT n.id, n.kind, n.author_name, n.body, n.created_at,
            i.r2_key, i.alt_text, i.w, i.h
     FROM notes n LEFT JOIN images i ON i.note_id = n.id AND i.status = 'live'
     WHERE n.corner_id = ? AND n.status = 'live'
     ORDER BY n.created_at DESC, n.id DESC LIMIT 300`,
  )
    .bind(cornerId)
    .all<any>();
  return results
    // An artwork whose picture is not live has nothing to show.
    .filter((r) => r.kind === 'note' || r.r2_key)
    .map((r) => ({
      id: r.id,
      kind: r.kind,
      author_name: r.author_name,
      body: r.body,
      created_at: r.created_at,
      image: r.r2_key ? { r2_key: r.r2_key, alt_text: r.alt_text, w: r.w, h: r.h } : null,
    }));
}

export interface GardenCorner {
  slug: string;
  name: string;
  state: CornerRow['state'];
  plant: string;
  plot: number;
  cranes: number;
  recent: boolean; // a crane was sent in the last hour
  /** The keeper's lamp. Left out when they chose none: the garden then uses lampOf(plot), as it always did. */
  lamp?: string;
}

export async function gardenCorners(env: Env): Promise<GardenCorner[]> {
  const hourAgo = now() - 3600;
  const { results } = await env.DB.prepare(
    `${GARDEN_SELECT} WHERE c.status = 'live' AND c.plot IS NOT NULL GROUP BY c.id ORDER BY c.plot LIMIT 5000`,
  ).all<any>();
  return results.map((r) => toGardenCorner(r, hourAgo));
}

const GARDEN_SELECT = `SELECT c.slug, c.companion_name AS name, c.state, c.plant, c.plot, c.lamp,
            COALESCE(SUM(k.count), 0) AS cranes, COALESCE(MAX(k.last_at), 0) AS last_at
     FROM corners c LEFT JOIN cranes k ON k.corner_id = c.id`;

const toGardenCorner = (r: any, hourAgo: number): GardenCorner => ({
  slug: r.slug, name: r.name, state: r.state, plant: r.plant, plot: r.plot, cranes: r.cranes, recent: r.last_at >= hourAgo,
  ...(isLamp(r.lamp) ? { lamp: r.lamp } : {}),
});

/** The live corners of some groves (plots n*24+1 … n*24+24 each), grouped by grove. At most 12 groves a call. */
export async function groveCorners(env: Env, groves: number[]): Promise<Map<number, GardenCorner[]>> {
  const out = new Map<number, GardenCorner[]>();
  const wanted = groves.slice(0, 12);
  if (!wanted.length) return out;
  const hourAgo = now() - 3600;
  const stmts = wanted.map((n) =>
    env.DB.prepare(`${GARDEN_SELECT} WHERE c.status = 'live' AND c.plot BETWEEN ? AND ? GROUP BY c.id ORDER BY c.plot`).bind(
      n * GROVE_SIZE + 1,
      (n + 1) * GROVE_SIZE,
    ),
  );
  const res = await env.DB.batch<any>(stmts);
  wanted.forEach((n, i) => out.set(n, res[i].results.map((r) => toGardenCorner(r, hourAgo))));
  return out;
}

export interface GardenSummary {
  /** Number of groves the garden has grown to (the grove of the highest plot ever given, plus one). */
  groves: number;
  /** Live corners with a place. */
  total: number;
  /** One string per grove, one character per slot: see packSlot in shared/layout.ts. */
  slots: string[];
  /** One string per grove, one character per slot: '-' or 'a' + the plant's index in PLANT_IDS. */
  plants: string[];
  /** One string per grove, one character per slot: 'a' + the chosen lamp's index in LAMP_IDS, or '-' (none chosen, or no corner). */
  lamps: string[];
}

/** The whole garden in a few kilobytes: enough to draw every far lamp as a point of light. */
export async function gardenSummary(env: Env): Promise<GardenSummary> {
  const [top, rows] = await env.DB.batch<any>([
    // Hidden and removed corners keep their plot, so the garden never shrinks or reshuffles.
    env.DB.prepare('SELECT COALESCE(MAX(plot), 0) AS top FROM corners'),
    env.DB.prepare(
      `SELECT c.plot, c.state, c.plant, c.lamp, COALESCE(SUM(k.count), 0) AS cranes
       FROM corners c LEFT JOIN cranes k ON k.corner_id = c.id
       WHERE c.status = 'live' AND c.plot IS NOT NULL GROUP BY c.id`,
    ),
  ]);
  const maxPlot: number = top.results[0]?.top ?? 0;
  const groves = Math.max(1, Math.ceil(maxPlot / GROVE_SIZE));
  const cells: string[][] = Array.from({ length: groves }, () => Array<string>(GROVE_SIZE).fill('-'));
  const plants: string[][] = Array.from({ length: groves }, () => Array<string>(GROVE_SIZE).fill('-'));
  const lamps: string[][] = Array.from({ length: groves }, () => Array<string>(GROVE_SIZE).fill('-'));
  for (const r of rows.results) {
    const g = Math.floor((r.plot - 1) / GROVE_SIZE);
    if (g >= groves) continue;
    cells[g][slotOfPlot(r.plot)] = packSlot(r.state, r.cranes);
    plants[g][slotOfPlot(r.plot)] = String.fromCharCode(97 + Math.max(0, (PLANT_IDS as readonly string[]).indexOf(r.plant)));
    lamps[g][slotOfPlot(r.plot)] = packLamp(r.lamp);
  }
  return {
    groves, total: rows.results.length, slots: cells.map((c) => c.join('')), plants: plants.map((c) => c.join('')),
    lamps: lamps.map((c) => c.join('')),
  };
}

/** Where a live corner is. */
export async function cornerPlace(env: Env, slug: string): Promise<{ slug: string; plot: number; grove: number; slot: number; x: number; z: number } | null> {
  const r = await env.DB.prepare("SELECT plot FROM corners WHERE slug = ? AND status = 'live' AND plot IS NOT NULL").bind(slug).first<{ plot: number }>();
  if (!r) return null;
  const p = plotPlace(r.plot);
  return { slug, plot: r.plot, grove: p.grove, slot: p.slot, x: Math.round(p.x * 100) / 100, z: Math.round(p.z * 100) / 100 };
}

/** The first corners outward from the well, for the plain list under the 3D garden. */
export async function firstCorners(env: Env, limit: number): Promise<{ corners: GardenCorner[]; more: boolean }> {
  const hourAgo = now() - 3600;
  const { results } = await env.DB.prepare(
    `${GARDEN_SELECT} WHERE c.status = 'live' AND c.plot IS NOT NULL GROUP BY c.id ORDER BY c.plot LIMIT ?`,
  )
    .bind(limit + 1)
    .all<any>();
  return { corners: results.slice(0, limit).map((r) => toGardenCorner(r, hourAgo)), more: results.length > limit };
}

/** 0..4, log-scaled. Used for the soft lamp dot in the list; never shown as a number there. */
export function lampLevel(cranes: number): number {
  if (cranes <= 0) return 0;
  return Math.min(4, 1 + Math.floor(Math.log10(cranes)));
}
