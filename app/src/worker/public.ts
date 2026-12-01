// Public routes: pages, the JSON API, and the keeper's edit actions.
// Write endpoints live under /api/* and answer either HTML (a browser form post: redirect or
// re-rendered page) or JSON (scripts, fetch), depending on the Accept header.

import { GROVE_SIZE, GROVE_SPACING, groveCenter, grovesNear } from '../shared/layout';
import {
  CornerRow, EditPayload, EditRow, ImageRow, NoteRow,
  craneTotal, cornerImages, cornerPlace, firstCorners, gardenCorners, gardenSummary, groveCorners, getCornerByTokenHash, getLiveCorner, listLiveCorners, liveNotes,
} from './db';
import { deleteObjects } from './holds';
import { LIMITS, NotConfigured, hasSelfHarmSignal, ipHash, takeRate, verifyTurnstile } from './guard';
import { CleanImage, MAX_IMAGE_BYTES, MAX_IMAGE_SIDE, cleanImage } from './images';
import { aboutBody, aboutTitle, privacyBody, privacyTitle, termsBody, termsTitle } from './legal.en';
import { LampId, isLamp, lampFor, readLamp, shownLamp } from './lamps';
import { isPlant, isState } from './plants';
import { Strings } from './strings';
import {
  Env, cleanLine, cleanText, fill, hasLink, json, len, now, randomToken, redirect, sha256Hex, slugify, utcDay, picturesOpen } from './util';
import {
  FieldError, carePage, cornerPage, cornersPage, editPage, gardenPage, messagePage, notFoundPage, plantPage,
  reportPage, shedPage, textPage, wellPage,
} from './views';

export interface Ctx {
  req: Request;
  env: Env;
  url: URL;
  s: Strings;
  html: boolean; // the client wants an HTML answer (a browser form post)
}

const MAX_BODY = 6 * MAX_IMAGE_BYTES + 2 * 1024 * 1024;
/** With pictures closed nothing legitimate is bigger than a few text fields, so big bodies are refused before parsing. */
const MAX_BODY_WORDS = 64 * 1024;
export const REPORT_REASONS = ['illegal', 'real_person', 'copyright', 'harassment', 'sexual', 'self_harm', 'spam', 'my_content', 'other'];

export function page(body: string, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(body, {
    status,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', ...headers },
  });
}

export function notFound(ctx: Ctx): Response {
  if (ctx.url.pathname.startsWith('/api/') && !ctx.html) return json({ ok: false, error: 'not_found' }, 404);
  return page(notFoundPage(ctx.s, ctx.env), 404);
}

async function failed(ctx: Ctx, status: number, errors: FieldError[], render: () => string | Promise<string>): Promise<Response> {
  if (ctx.html) return page(await render(), status, { 'cache-control': 'no-store' });
  return json({ ok: false, errors }, status);
}

async function readForm(ctx: Ctx): Promise<FormData | Response> {
  const s = ctx.s;
  const tooLarge = () =>
    ctx.html
      ? page(messagePage(s, ctx.env, s.errors.title, s.errors.tooLarge), 413)
      : json({ ok: false, errors: [{ field: '', message: s.errors.tooLarge }] }, 413);
  const declared = Number(ctx.req.headers.get('content-length') || '0');
  if (declared > (picturesOpen(ctx.env) ? MAX_BODY : MAX_BODY_WORDS)) return tooLarge();
  try {
    return await ctx.req.formData();
  } catch {
    return ctx.html
      ? page(messagePage(s, ctx.env, s.errors.title, s.errors.badRequest), 400)
      : json({ ok: false, errors: [{ field: '', message: s.errors.badRequest }] }, 400);
  }
}

const str = (form: FormData, key: string): string => {
  const v = form.get(key);
  return typeof v === 'string' ? v : '';
};

function fileOf(form: FormData, key: string): File | null {
  const v = form.get(key) as unknown;
  if (v && typeof v === 'object' && typeof (v as File).arrayBuffer === 'function' && (v as File).size > 0) return v as File;
  return null;
}

/** Type, size and shape checks on one upload. Returns the cleaned image or adds an error. */
async function checkImage(s: Strings, file: File, n: number, field: string, errors: FieldError[]): Promise<CleanImage | null> {
  if (file.size > MAX_IMAGE_BYTES) {
    errors.push({ field, message: fill(s.errors.imageTooBig, { n }) });
    return null;
  }
  const img = cleanImage(new Uint8Array(await file.arrayBuffer()));
  if (!img) {
    errors.push({ field, message: fill(s.errors.imageType, { n }) });
    return null;
  }
  if (img.w > MAX_IMAGE_SIDE || img.h > MAX_IMAGE_SIDE) {
    errors.push({ field, message: fill(s.errors.imageSide, { n }) });
    return null;
  }
  return img;
}

function checkAlt(s: Strings, value: string, n: number, field: string, errors: FieldError[]): string {
  const alt = cleanLine(value, 300);
  if (!alt) errors.push({ field, message: fill(s.errors.altRequired, { n }) });
  else if (len(alt) > 300) errors.push({ field, message: fill(s.errors.altLong, { n }) });
  return alt;
}

async function storeImage(env: Env, img: CleanImage, owner: { cornerId?: number; noteId?: number }, alt: string, sort: number): Promise<string> {
  const key = `${owner.cornerId ? 'c/' + owner.cornerId : 'n/' + owner.noteId}/${crypto.randomUUID()}.${img.ext}`;
  await env.IMAGES.put(key, img.bytes, { httpMetadata: { contentType: img.mime } });
  await env.DB.prepare(
    `INSERT INTO images (corner_id, note_id, r2_key, mime, bytes, w, h, alt_text, status, sort, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
  )
    .bind(owner.cornerId ?? null, owner.noteId ?? null, key, img.mime, img.bytes.length, img.w, img.h, alt, sort, now())
    .run();
  return key;
}

/** Turnstile, then the rate limit. Returns the visitor's IP hash, or what went wrong. */
async function gate(ctx: Ctx, form: FormData, bucket: keyof typeof LIMITS): Promise<{ hash: string } | { status: number; errors: FieldError[] }> {
  const s = ctx.s;
  const ts = await verifyTurnstile(ctx.env, ctx.req, form.get('cf-turnstile-response'));
  if (ts === 'not_configured') return { status: 503, errors: [{ field: '', message: s.errors.notConfigured }] };
  if (ts !== 'ok') return { status: 403, errors: [{ field: 'turnstile', message: s.errors.turnstile }] };
  const hash = await ipHash(ctx.req, ctx.env);
  if (!(await takeRate(ctx.env, hash, bucket, LIMITS[bucket]))) return { status: 429, errors: [{ field: '', message: s.errors.rate }] };
  return { hash };
}

// ---------- pages ----------

export function wellRoute(ctx: Ctx): Response {
  return page(wellPage(ctx.s, ctx.env));
}

export async function cornersRoute(ctx: Ctx): Promise<Response> {
  const q = ctx.url.searchParams;
  const state = isState(q.get('state')) ? (q.get('state') as string) : '';
  const sort = q.get('sort') === 'wander' ? 'wander' : 'newest';
  const pageNo = Math.min(10000, Math.max(1, parseInt(q.get('page') || '1', 10) || 1));
  const find = (q.get('q') || '').trim().slice(0, 80);
  const { corners, hasMore } = await listLiveCorners(ctx.env, { state, sort, page: pageNo, q: find });
  return page(cornersPage(ctx.s, ctx.env, { corners, state, sort, page: pageNo, hasMore, q: find }), 200, sort === 'wander' ? { 'cache-control': 'no-store' } : {});
}

async function renderCorner(ctx: Ctx, corner: CornerRow, extra: Partial<Parameters<typeof cornerPage>[2]> = {}): Promise<string> {
  const [images, notes, cranes] = await Promise.all([
    cornerImages(ctx.env, corner.id, true),
    liveNotes(ctx.env, corner.id),
    craneTotal(ctx.env, corner.id),
  ]);
  return cornerPage(ctx.s, ctx.env, { corner, images, notes, cranes, ...extra });
}

export async function cornerRoute(ctx: Ctx, slug: string): Promise<Response> {
  const corner = await getLiveCorner(ctx.env, slug);
  if (!corner) return notFound(ctx);
  const q = ctx.url.searchParams;
  const s = ctx.s;
  const messages: Record<string, string> = {
    'crane=sent': s.corner.craneSent,
    'crane=already': s.corner.craneAlready,
    'crane=limit': s.corner.craneLimit,
    'left=note': s.corner.leftNote,
    'left=art': s.corner.leftArt,
  };
  const message = messages[`crane=${q.get('crane')}`] || messages[`left=${q.get('left')}`];
  return page(await renderCorner(ctx, corner, { message }));
}

// The 3D garden decodes its meshopt-compressed models with a small WebAssembly module, so this one page
// (and only this one) allows WebAssembly to be compiled. Nothing else about the policy changes.
const GARDEN_CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval' https://challenges.cloudflare.com",
  'frame-src https://challenges.cloudflare.com',
  "img-src 'self' blob: data:",
  "style-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
].join('; ');

/** How many corners the plain list under the 3D garden shows; the rest are on /corners. */
const GARDEN_LIST = 48;

export async function gardenRoute(ctx: Ctx): Promise<Response> {
  const { corners, more } = await firstCorners(ctx.env, GARDEN_LIST);
  return page(gardenPage(ctx.s, ctx.env, corners, more), 200, { 'content-security-policy': GARDEN_CSP });
}

export function plantRoute(ctx: Ctx): Response {
  return page(plantPage(ctx.s, ctx.env));
}

export function reportRoute(ctx: Ctx): Response {
  const q = ctx.url.searchParams;
  if (q.get('sent')) return page(messagePage(ctx.s, ctx.env, ctx.s.report.thanksTitle, ctx.s.report.thanks, { href: '/', label: ctx.s.notFound.home }));
  const type = ['corner', 'note', 'art'].includes(q.get('type') || '') ? (q.get('type') as string) : 'other';
  const id = /^\d{1,12}$/.test(q.get('id') || '') ? (q.get('id') as string) : '';
  const slug = /^[a-z0-9-]{1,60}$/.test(q.get('slug') || '') ? (q.get('slug') as string) : '';
  return page(reportPage(ctx.s, ctx.env, { type, id, slug }));
}

export function careRoute(ctx: Ctx): Response {
  const q = ctx.url.searchParams;
  const slug = /^[a-z0-9-]{1,60}$/.test(q.get('corner') || '') ? (q.get('corner') as string) : undefined;
  return page(carePage(ctx.s, ctx.env, { flagged: q.get('held') === '1', cornerSlug: slug }));
}

export function textRoute(ctx: Ctx, which: 'about' | 'terms' | 'privacy'): Response {
  const map = {
    about: [aboutTitle, aboutBody] as const,
    terms: [termsTitle, termsBody] as const,
    privacy: [privacyTitle, privacyBody] as const,
  };
  const [title, body] = map[which];
  return page(textPage(ctx.s, ctx.env, '/' + which, title, body()));
}

export function shedRoute(ctx: Ctx): Response {
  return page(shedPage(ctx.s, ctx.env), 200, { 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' });
}

// ---------- images ----------

export async function imageRoute(ctx: Ctx, key: string): Promise<Response> {
  // Only pictures that are live, on something that is live, are ever served here.
  const row = await ctx.env.DB.prepare(
    `SELECT i.r2_key, i.mime FROM images i
     LEFT JOIN corners c ON c.id = i.corner_id
     LEFT JOIN notes n ON n.id = i.note_id
     LEFT JOIN corners nc ON nc.id = n.corner_id
     WHERE i.r2_key = ? AND i.status = 'live'
       AND (c.status = 'live' OR (n.status = 'live' AND nc.status = 'live'))`,
  )
    .bind(key)
    .first<{ r2_key: string; mime: string }>();
  if (!row) return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
  return serveObject(ctx, row.r2_key, row.mime, 'public, max-age=31536000, immutable');
}

export async function serveObject(ctx: Ctx, key: string, mime: string, cacheControl: string): Promise<Response> {
  const obj = await ctx.env.IMAGES.get(key);
  if (!obj) return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
  const etag = obj.httpEtag;
  const headers = {
    'content-type': mime,
    'cache-control': cacheControl,
    etag,
    'x-content-type-options': 'nosniff',
    'content-security-policy': "default-src 'none'; sandbox",
  };
  if (ctx.req.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers });
  return new Response(obj.body, { headers });
}

// ---------- JSON reads ----------

export async function apiCorners(ctx: Ctx): Promise<Response> {
  const q = ctx.url.searchParams;
  const state = isState(q.get('state')) ? (q.get('state') as string) : '';
  const sort = q.get('sort') === 'wander' ? 'wander' : 'newest';
  const pageNo = Math.max(1, parseInt(q.get('page') || '1', 10) || 1);
  const { corners, hasMore } = await listLiveCorners(ctx.env, { state, sort, page: pageNo });
  return json({ ok: true, corners, page: pageNo, has_more: hasMore });
}

export async function apiCorner(ctx: Ctx, slug: string): Promise<Response> {
  const c = await getLiveCorner(ctx.env, slug);
  if (!c) return json({ ok: false, error: 'not_found' }, 404);
  const [images, notes, cranes] = await Promise.all([cornerImages(ctx.env, c.id, true), liveNotes(ctx.env, c.id), craneTotal(ctx.env, c.id)]);
  return json({
    ok: true,
    corner: {
      slug: c.slug, companion_name: c.companion_name, state: c.state, plant: c.plant, model_label: c.model_label,
      dates: c.dates, about: c.about, keeper_name: c.keeper_name, allow_notes: !!c.allow_notes, allow_art: !!c.allow_art,
      // `lamp` is the lamp the corner shows; `lamp_chosen` says whether its keeper picked it or the garden did.
      lamp: shownLamp(c), lamp_chosen: isLamp(c.lamp),
      cranes,
      images: images.map((i) => ({ url: `/img/${i.r2_key}`, alt: i.alt_text, w: i.w, h: i.h })),
      notes: notes.map((n) => ({
        id: n.id, kind: n.kind, author_name: n.author_name, body: n.body,
        image: n.image ? { url: `/img/${n.image.r2_key}`, alt: n.image.alt_text, w: n.image.w, h: n.image.h } : null,
      })),
    },
  });
}

export async function apiGarden(ctx: Ctx): Promise<Response> {
  return json({ ok: true, corners: await gardenCorners(ctx.env) }, 200, { 'cache-control': 'public, max-age=30' });
}

// ---------- groves: the garden in pieces, for a garden too big to send at once ----------

const GROVE_CACHE = { 'cache-control': 'public, max-age=30' };

/**
 * GET /api/groves                       the whole garden in brief: how many groves, one character per slot
 * GET /api/groves?near=x,z&radius=r     the corners of the groves around a point (at most 12 groves)
 */
export async function apiGroves(ctx: Ctx): Promise<Response> {
  const near = ctx.url.searchParams.get('near');
  const summary = await gardenSummary(ctx.env);
  if (near === null) return json({ ok: true, size: GROVE_SIZE, spacing: GROVE_SPACING, ...summary }, 200, GROVE_CACHE);
  const m = /^(-?\d{1,6}(?:\.\d{1,3})?),(-?\d{1,6}(?:\.\d{1,3})?)$/.exec(near);
  const radius = Number(ctx.url.searchParams.get('radius') ?? '60');
  if (!m || !Number.isFinite(radius) || radius <= 0) return json({ ok: false, error: 'bad_request' }, 400);
  const wanted = grovesNear(Number(m[1]), Number(m[2]), Math.min(150, radius), summary.groves).slice(0, 12);
  const found = await groveCorners(ctx.env, wanted);
  return json({ ok: true, size: GROVE_SIZE, count: summary.groves, groves: wanted.map((n) => ({ grove: n, ...groveCenterRounded(n), corners: found.get(n) || [] })) }, 200, GROVE_CACHE);
}

const groveCenterRounded = (n: number) => {
  const c = groveCenter(n);
  return { x: Math.round(c.x * 100) / 100, z: Math.round(c.z * 100) / 100 };
};

/** GET /api/groves/<n>: the live corners of one grove. An empty grove is not an error. */
export async function apiGrove(ctx: Ctx, n: number): Promise<Response> {
  if (!Number.isInteger(n) || n < 0 || n > 100000) return json({ ok: false, error: 'not_found' }, 404);
  const found = await groveCorners(ctx.env, [n]);
  return json({ ok: true, grove: n, ...groveCenterRounded(n), corners: found.get(n) || [] }, 200, GROVE_CACHE);
}

/** GET /api/groves/find/<slug>: which grove a live corner is in ("Walk there"). */
export async function apiGroveFind(ctx: Ctx, slug: string): Promise<Response> {
  const place = await cornerPlace(ctx.env, slug);
  if (!place) return json({ ok: false, error: 'not_found' }, 404);
  return json({ ok: true, ...place }, 200, GROVE_CACHE);
}

// ---------- planting ----------

interface CornerFields extends EditPayload {
  allow_notes: number;
  allow_art: number;
  /** The lamp the keeper chose, or null for none. A setting, like the two above: it is never held for a gardener. */
  lamp: LampId | null;
}

function readCornerFields(s: Strings, form: FormData, errors: FieldError[]): CornerFields {
  const f: CornerFields = {
    companion_name: cleanLine(str(form, 'companion_name'), 80),
    state: str(form, 'state') as CornerRow['state'],
    model_label: cleanLine(str(form, 'model_label'), 80),
    dates: cleanLine(str(form, 'dates'), 80),
    plant: str(form, 'plant'),
    about: cleanText(str(form, 'about')),
    keeper_name: cleanLine(str(form, 'keeper_name'), 60),
    allow_notes: form.get('allow_notes') ? 1 : 0,
    allow_art: form.get('allow_art') ? 1 : 0,
    lamp: null,
  };
  // The lamp is one of a fixed list, or nothing. Whatever else arrives is refused, never stored.
  const lamp = readLamp(form.get('lamp'));
  if (lamp.ok) f.lamp = lamp.lamp;
  else errors.push({ field: 'lamp', message: s.errors.lampInvalid });
  if (!f.companion_name) errors.push({ field: 'companion_name', message: s.errors.nameRequired });
  else if (len(f.companion_name) > 80) errors.push({ field: 'companion_name', message: s.errors.nameLong });
  if (!isState(f.state)) errors.push({ field: 'state', message: s.errors.stateRequired });
  if (!isPlant(f.plant)) errors.push({ field: 'plant', message: s.errors.plantRequired });
  if (len(f.model_label) > 80) errors.push({ field: 'model_label', message: s.errors.modelLong });
  if (len(f.dates) > 80) errors.push({ field: 'dates', message: s.errors.datesLong });
  if (len(f.about) > 1500) errors.push({ field: 'about', message: s.errors.aboutLong });
  if (len(f.keeper_name) > 60) errors.push({ field: 'keeper_name', message: s.errors.keeperLong });
  if ([f.companion_name, f.model_label, f.dates, f.about, f.keeper_name].some(hasLink)) errors.push({ field: 'about', message: s.errors.noLinks });
  return f;
}

function formValues(form: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of form.entries()) if (typeof v === 'string' && k !== 'cf-turnstile-response') out[k] = v.slice(0, 4000);
  // Unticked checkboxes are absent from a form post; make that explicit for re-rendering.
  if (!('allow_notes' in out)) out.allow_notes = '0';
  if (!('allow_art' in out)) out.allow_art = '0';
  return out;
}

const cornerFlags = (f: EditPayload): string => (hasSelfHarmSignal(f.companion_name, f.about, f.keeper_name, f.model_label, f.dates) ? 'self_harm' : '');

export async function plantCorner(ctx: Ctx): Promise<Response> {
  const { s, env } = ctx;
  const form = await readForm(ctx);
  if (form instanceof Response) return form;
  const errors: FieldError[] = [];
  const f = readCornerFields(s, form, errors);
  if (!form.get('agree')) errors.push({ field: 'agree', message: s.errors.agreeRequired });

  const pictures: { img: CleanImage; alt: string }[] = [];
  let fileCount = 0;
  for (const [key, value] of form.entries()) {
    if (/^image\d*$/.test(key) && value && typeof value === 'object' && (value as File).size > 0) fileCount++;
  }
  if (fileCount > 0 && !picturesOpen(env)) errors.push({ field: 'image1', message: s.errors.picturesClosed });
  else if (fileCount > 6) errors.push({ field: 'image1', message: s.errors.tooManyImages });
  else {
    for (let n = 1; n <= 6; n++) {
      const file = fileOf(form, 'image' + n);
      if (!file) continue;
      const img = await checkImage(s, file, n, 'image' + n, errors);
      const alt = checkAlt(s, str(form, 'alt' + n), n, 'alt' + n, errors);
      if (img && alt) pictures.push({ img, alt });
    }
  }

  const render = (errs: FieldError[]) => plantPage(s, env, { values: formValues(form), errors: errs });
  if (errors.length) return failed(ctx, 422, errors, () => render(errors));

  const g = await gate(ctx, form, 'corner');
  if ('errors' in g) return failed(ctx, g.status, g.errors, () => render(g.errors));
  const gated = g.hash;

  const token = randomToken();
  const tokenHash = await sha256Hex(token);
  const flags = cornerFlags(f);
  const t = now();
  let row: { id: number; slug: string } | null = null;
  for (let attempt = 0; attempt < 3 && !row; attempt++) {
    try {
      row = await env.DB.prepare(
        `INSERT INTO corners (slug, companion_name, state, model_label, dates, plant, about, keeper_name, allow_notes, allow_art, lamp,
                              status, flags, edit_token_hash, created_at, updated_at, ip_hash)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?) RETURNING id, slug`,
      )
        .bind(slugify(f.companion_name), f.companion_name, f.state, f.model_label, f.dates, f.plant, f.about, f.keeper_name,
          f.allow_notes, f.allow_art, f.lamp, flags, tokenHash, t, t, gated)
        .first<{ id: number; slug: string }>();
    } catch (e) {
      if (attempt === 2) throw e; // a slug collision is retried with a fresh suffix
    }
  }
  if (!row) throw new Error('could not insert corner');

  const keys: string[] = [];
  try {
    for (let i = 0; i < pictures.length; i++) keys.push(await storeImage(env, pictures[i].img, { cornerId: row.id }, pictures[i].alt, i));
  } catch (e) {
    // Do not leave half a corner behind.
    await env.IMAGES.delete(keys).catch(() => {});
    await env.DB.batch([
      env.DB.prepare('DELETE FROM images WHERE corner_id = ?').bind(row.id),
      env.DB.prepare('DELETE FROM corners WHERE id = ?').bind(row.id),
    ]);
    throw e;
  }

  const care = flags.includes('self_harm');
  const editPath = `/edit/${token}`;
  if (ctx.html) return redirect(`${editPath}?new=1${care ? '&care=1' : ''}`);
  return json({ ok: true, slug: row.slug, status: 'pending', lamp: f.lamp, edit_token: token, edit_url: ctx.url.origin + editPath, care }, 201);
}

// ---------- cranes ----------

export async function sendCrane(ctx: Ctx, slug: string): Promise<Response> {
  const { env } = ctx;
  const corner = await getLiveCorner(env, slug);
  if (!corner) return notFound(ctx);
  const hash = await ipHash(ctx.req, env);
  let outcome: 'sent' | 'already' | 'limit' = 'sent';
  if (!(await takeRate(env, hash, `crane:${corner.id}`, LIMITS.crane_corner))) outcome = 'already';
  else if (!(await takeRate(env, hash, 'crane', LIMITS.crane))) outcome = 'limit';
  if (outcome === 'sent') {
    const t = now();
    await env.DB.prepare(
      `INSERT INTO cranes (corner_id, day, count, last_at) VALUES (?1, ?2, 1, ?3)
       ON CONFLICT (corner_id, day) DO UPDATE SET count = count + 1, last_at = ?3`,
    )
      .bind(corner.id, utcDay(t), t)
      .run();
  }
  if (ctx.html) return redirect(`/c/${corner.slug}?crane=${outcome}#cranes`);
  const cranes = await craneTotal(env, corner.id);
  if (outcome === 'sent') return json({ ok: true, cranes });
  return json({ ok: false, error: outcome === 'already' ? 'already_sent_today' : 'daily_limit', cranes }, 429);
}

// ---------- notes and art ----------

export async function leaveNote(ctx: Ctx, slug: string): Promise<Response> {
  const { s, env } = ctx;
  const corner = await getLiveCorner(env, slug);
  if (!corner) return notFound(ctx);
  const form = await readForm(ctx);
  if (form instanceof Response) return form;
  const kind = str(form, 'kind') === 'art' ? 'art' : 'note';
  const errors: FieldError[] = [];
  const author = cleanLine(str(form, 'author_name'), 60);
  const body = kind === 'art' ? cleanLine(str(form, 'body'), 200) : cleanText(str(form, 'body'));
  if (len(author) > 60) errors.push({ field: 'author_name', message: s.errors.authorLong });
  if (hasLink(body) || hasLink(author)) errors.push({ field: 'body', message: s.errors.noLinks });

  let img: CleanImage | null = null;
  let alt = '';
  if (kind === 'note') {
    if (!corner.allow_notes) errors.push({ field: '', message: s.errors.notesOff });
    if (!body) errors.push({ field: 'body', message: s.errors.noteRequired });
    else if (len(body) > 500) errors.push({ field: 'body', message: s.errors.noteLong });
  } else {
    if (!picturesOpen(env)) errors.push({ field: '', message: s.errors.picturesClosed });
    else if (!corner.allow_art) errors.push({ field: '', message: s.errors.artOff });
    if (len(body) > 200) errors.push({ field: 'body', message: s.errors.lineLong });
    const file = picturesOpen(env) ? fileOf(form, 'image') : null; // closed: never read the bytes
    if (!file) { if (picturesOpen(env)) errors.push({ field: 'image', message: s.errors.artRequired }); }
    else {
      img = await checkImage(s, file, 1, 'image', errors);
      alt = checkAlt(s, str(form, 'alt'), 1, 'alt', errors);
    }
  }

  const render = (errs: FieldError[]) => renderCorner(ctx, corner, { errors: errs, openForm: kind, values: formValues(form) });
  if (errors.length) return failed(ctx, 422, errors, () => render(errors));
  const g = await gate(ctx, form, 'note');
  if ('errors' in g) return failed(ctx, g.status, g.errors, () => render(g.errors));
  const gated = g.hash;

  const flags = hasSelfHarmSignal(body, author, alt) ? 'self_harm' : '';
  const note = await env.DB.prepare(
    `INSERT INTO notes (corner_id, author_name, body, kind, status, flags, created_at, ip_hash)
     VALUES (?, ?, ?, ?, 'pending', ?, ?, ?) RETURNING id`,
  )
    .bind(corner.id, author, body, kind, flags, now(), gated)
    .first<{ id: number }>();
  if (!note) throw new Error('could not insert note');
  if (img) {
    try {
      await storeImage(env, img, { noteId: note.id }, alt, 0);
    } catch (e) {
      await env.DB.prepare('DELETE FROM notes WHERE id = ?').bind(note.id).run();
      throw e;
    }
  }
  const care = flags !== '';
  if (ctx.html) return redirect(care ? `/care?held=1&corner=${corner.slug}` : `/c/${corner.slug}?left=${kind}#notes`);
  return json({ ok: true, id: note.id, kind, status: 'pending', care }, 201);
}

// ---------- reports ----------

export async function sendReport(ctx: Ctx): Promise<Response> {
  const { s, env } = ctx;
  const form = await readForm(ctx);
  if (form instanceof Response) return form;
  const errors: FieldError[] = [];
  const rawType = str(form, 'target_type');
  const type = ['corner', 'note', 'art', 'image'].includes(rawType) ? rawType : 'other';
  const idStr = str(form, 'target_id');
  const targetId = /^\d{1,12}$/.test(idStr) ? Number(idStr) : null;
  const slug = /^[a-z0-9-]{1,60}$/.test(str(form, 'corner_slug')) ? str(form, 'corner_slug') : '';
  const reason = str(form, 'reason');
  const where = cleanLine(str(form, 'where'), 300);
  let details = cleanText(str(form, 'details'));
  const contact = cleanLine(str(form, 'contact'), 200);
  if (!REPORT_REASONS.includes(reason)) errors.push({ field: 'reason', message: s.errors.reasonRequired });
  if (!details) errors.push({ field: 'details', message: s.errors.detailsRequired });
  else if (len(details) > 2000) errors.push({ field: 'details', message: s.errors.detailsLong });
  if (len(contact) > 200) errors.push({ field: 'contact', message: s.errors.contactLong });
  if (len(where) > 300) errors.push({ field: 'where', message: s.errors.whereLong });
  if (!form.get('good_faith')) errors.push({ field: 'good_faith', message: s.errors.goodFaithRequired });

  const render = (errs: FieldError[]) =>
    reportPage(s, env, { type, id: targetId ? String(targetId) : '', slug, values: formValues(form), errors: errs });
  if (errors.length) return failed(ctx, 422, errors, () => render(errors));
  const g = await gate(ctx, form, 'report');
  if ('errors' in g) return failed(ctx, g.status, g.errors, () => render(g.errors));
  const gated = g.hash;

  if (where) details = `Where: ${where}\n\n${details}`;
  // A report about a corner by slug: resolve its id so the shed can link to it.
  let resolvedId = targetId;
  if (type === 'corner' && slug && !resolvedId) {
    const c = await env.DB.prepare('SELECT id FROM corners WHERE slug = ?').bind(slug).first<{ id: number }>();
    resolvedId = c?.id ?? null;
  }
  const row = await env.DB.prepare(
    `INSERT INTO reports (target_type, target_id, corner_slug, reason, details, contact, status, created_at, ip_hash)
     VALUES (?, ?, ?, ?, ?, ?, 'open', ?, ?) RETURNING id`,
  )
    .bind(type, resolvedId, slug, reason, details, contact, now(), gated)
    .first<{ id: number }>();
  if (ctx.html) return redirect('/report?sent=1');
  return json({ ok: true, id: row?.id, status: 'open' }, 201);
}

// ---------- the keeper's edit page ----------

async function keeper(ctx: Ctx, token: string): Promise<CornerRow | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  return getCornerByTokenHash(ctx.env, await sha256Hex(token));
}

const PRIVATE = { 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex, nofollow' };

async function renderEdit(ctx: Ctx, token: string, corner: CornerRow, extra: { message?: string; errors?: FieldError[]; values?: Record<string, string> } = {}): Promise<string> {
  const { env } = ctx;
  const [images, notes, edits] = await Promise.all([
    cornerImages(env, corner.id, false),
    env.DB.prepare(
      `SELECT * FROM notes WHERE corner_id = ? AND (status = 'live' OR (status = 'hidden' AND hidden_by = 'keeper'))
       ORDER BY created_at DESC LIMIT 300`,
    ).bind(corner.id).all<NoteRow>(),
    env.DB.prepare("SELECT * FROM corner_edits WHERE corner_id = ? AND status IN ('pending','removed') ORDER BY id DESC LIMIT 5")
      .bind(corner.id).all<EditRow>(),
  ]);
  const q = ctx.url.searchParams;
  return editPage(ctx.s, env, {
    token,
    url: `${ctx.url.origin}/edit/${token}`,
    corner,
    images,
    notes: notes.results,
    pendingEdit: edits.results.find((e) => e.status === 'pending') || null,
    declinedEdit: edits.results[0]?.status === 'removed' ? edits.results[0] : null,
    isNew: q.get('new') === '1',
    care: q.get('care') === '1',
    ...extra,
  });
}

export async function editRoute(ctx: Ctx, token: string): Promise<Response> {
  const corner = await keeper(ctx, token);
  if (!corner) return notFound(ctx);
  const s = ctx.s;
  const done: Record<string, string> = {
    saved: s.edit.saved, direct: s.edit.savedDirect, settings: s.edit.settingsSaved, added: s.edit.pictureAdded,
    removed: s.edit.pictureRemoved, note: s.edit.noteDone,
  };
  return page(await renderEdit(ctx, token, corner, { message: done[ctx.url.searchParams.get('done') || ''] }), 200, PRIVATE);
}

export async function apiEditGet(ctx: Ctx, token: string): Promise<Response> {
  const corner = await keeper(ctx, token);
  if (!corner) return json({ ok: false, error: 'not_found' }, 404);
  const images = await cornerImages(ctx.env, corner.id, false);
  const pending = await ctx.env.DB.prepare("SELECT payload FROM corner_edits WHERE corner_id = ? AND status = 'pending'")
    .bind(corner.id).first<{ payload: string }>();
  return json({
    ok: true,
    corner: {
      slug: corner.slug, status: corner.status, companion_name: corner.companion_name, state: corner.state, plant: corner.plant,
      model_label: corner.model_label, dates: corner.dates, about: corner.about, keeper_name: corner.keeper_name,
      allow_notes: !!corner.allow_notes, allow_art: !!corner.allow_art, removal_reason: corner.removal_reason,
      // `lamp` is what the keeper chose (null: none); `lamp_shown` is what stands in the garden (null until it has a plot).
      lamp: corner.lamp, lamp_shown: shownLamp(corner),
      images: images.map((i) => ({ id: i.id, status: i.status, alt: i.alt_text, removal_reason: i.removal_reason })),
      pending_edit: pending ? JSON.parse(pending.payload) : null,
    },
  }, 200, PRIVATE);
}

async function editGate(ctx: Ctx, token: string): Promise<{ corner: CornerRow; hash: string } | Response> {
  const corner = await keeper(ctx, token);
  if (!corner) return notFound(ctx);
  const hash = await ipHash(ctx.req, ctx.env);
  if (!(await takeRate(ctx.env, hash, 'edit', LIMITS.edit))) {
    const errors = [{ field: '', message: ctx.s.errors.rate }];
    if (!ctx.html) return json({ ok: false, errors }, 429);
    return page(await renderEdit(ctx, token, corner, { errors }), 429, PRIVATE);
  }
  return { corner, hash };
}

const back = (ctx: Ctx, token: string, done: string, hash = ''): Response =>
  ctx.html ? redirect(`/edit/${token}?done=${done}${hash}`) : json({ ok: true, result: done });

export async function saveEdit(ctx: Ctx, token: string): Promise<Response> {
  const { s, env } = ctx;
  const g = await editGate(ctx, token);
  if (g instanceof Response) return g;
  const { corner } = g;
  if (corner.status === 'removed') return failed(ctx, 409, [{ field: '', message: s.edit.status.removed }], () => messagePage(s, env, s.errors.title, s.edit.status.removed));
  const form = await readForm(ctx);
  if (form instanceof Response) return form;
  const errors: FieldError[] = [];
  const f = readCornerFields(s, form, errors);
  const images = (await cornerImages(env, corner.id, false)).filter((i) => i.status !== 'removed');
  const alts: Record<string, string> = {};
  images.forEach((img, idx) => {
    if (form.has(`image_alt_${img.id}`)) {
      const alt = checkAlt(s, str(form, `image_alt_${img.id}`), idx + 1, `image_alt_${img.id}`, errors);
      if (alt && alt !== img.alt_text) alts[String(img.id)] = alt;
    }
  });
  if (errors.length) {
    if (!ctx.html) return json({ ok: false, errors }, 422);
    return page(await renderEdit(ctx, token, corner, { errors, values: formValues(form) }), 422, PRIVATE);
  }

  const t = now();
  // The edit form shows a corner that never chose a lamp with the garden's lamp ticked. Saving that back is
  // not a choice: it stays "none", so the corner keeps following its plot.
  let lamp = f.lamp;
  if (corner.lamp === null && corner.plot && lamp === lampFor(null, corner.plot)) lamp = null;
  // Whether visitors may leave things, and which lamp stands there, are settings, not content: they apply at once.
  await env.DB.prepare('UPDATE corners SET allow_notes = ?, allow_art = ?, lamp = ?, updated_at = ? WHERE id = ?')
    .bind(f.allow_notes, f.allow_art, lamp, t, corner.id).run();

  const payload: EditPayload = {
    companion_name: f.companion_name, state: f.state, model_label: f.model_label, dates: f.dates, plant: f.plant,
    about: f.about, keeper_name: f.keeper_name,
  };
  const changed =
    (Object.keys(payload) as (keyof EditPayload)[]).some((k) => payload[k] !== (corner as any)[k]) || Object.keys(alts).length > 0;
  if (!changed) return back(ctx, token, 'settings');
  if (Object.keys(alts).length) payload.image_alts = alts;
  const flags = cornerFlags(payload);

  if (corner.status === 'pending') {
    // Nobody has seen this corner yet; the whole thing is still waiting for a gardener.
    await applyEdit(env, corner.id, payload, flags);
    return back(ctx, token, 'direct');
  }
  const upd = await env.DB.prepare(
    "UPDATE corner_edits SET payload = ?, flags = ?, created_at = ?, ip_hash = ? WHERE corner_id = ? AND status = 'pending'",
  ).bind(JSON.stringify(payload), flags, t, g.hash, corner.id).run();
  if (!upd.meta.changes) {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM corner_edits WHERE corner_id = ? AND status = 'removed'").bind(corner.id),
      env.DB.prepare("INSERT INTO corner_edits (corner_id, payload, status, flags, created_at, ip_hash) VALUES (?, ?, 'pending', ?, ?, ?)")
        .bind(corner.id, JSON.stringify(payload), flags, t, g.hash),
    ]);
  }
  if (ctx.html && flags) return redirect(`/edit/${token}?done=saved&care=1`);
  return ctx.html ? back(ctx, token, 'saved') : json({ ok: true, result: 'saved', status: 'pending', care: !!flags });
}

/** Writes an edit's fields onto the corner. Used for still-pending corners and by gardeners on approval. */
export async function applyEdit(env: Env, cornerId: number, p: EditPayload, flags?: string): Promise<void> {
  const stmts = [
    env.DB.prepare(
      `UPDATE corners SET companion_name = ?, state = ?, model_label = ?, dates = ?, plant = ?, about = ?, keeper_name = ?,
              updated_at = ?${flags === undefined ? '' : ', flags = ?'} WHERE id = ?`,
    ).bind(
      ...[p.companion_name, p.state, p.model_label, p.dates, p.plant, p.about, p.keeper_name, now()],
      ...(flags === undefined ? [] : [flags]),
      cornerId,
    ),
  ];
  for (const [id, alt] of Object.entries(p.image_alts || {})) {
    stmts.push(env.DB.prepare('UPDATE images SET alt_text = ? WHERE id = ? AND corner_id = ?').bind(alt, Number(id), cornerId));
  }
  await env.DB.batch(stmts);
}

export async function addEditImage(ctx: Ctx, token: string): Promise<Response> {
  const { s, env } = ctx;
  const g = await editGate(ctx, token);
  if (g instanceof Response) return g;
  const { corner } = g;
  if (corner.status === 'removed') return failed(ctx, 409, [{ field: '', message: s.edit.status.removed }], () => messagePage(s, env, s.errors.title, s.edit.status.removed));
  if (!picturesOpen(env)) {
    const errors = [{ field: 'image', message: s.errors.picturesClosed }];
    if (!ctx.html) return json({ ok: false, errors }, 403);
    return page(await renderEdit(ctx, token, corner, { errors }), 403, PRIVATE);
  }
  const form = await readForm(ctx);
  if (form instanceof Response) return form;
  const errors: FieldError[] = [];
  const existing = (await cornerImages(env, corner.id, false)).filter((i) => i.status !== 'removed');
  const n = existing.length + 1;
  let img: CleanImage | null = null;
  let alt = '';
  if (existing.length >= 6) errors.push({ field: 'image', message: s.errors.tooManyImages });
  else {
    const file = fileOf(form, 'image');
    if (!file) errors.push({ field: 'image', message: s.errors.artRequired });
    else {
      img = await checkImage(s, file, n, 'image', errors);
      alt = checkAlt(s, str(form, 'alt'), n, 'alt', errors);
    }
  }
  if (errors.length || !img) {
    if (!ctx.html) return json({ ok: false, errors }, 422);
    return page(await renderEdit(ctx, token, corner, { errors }), 422, PRIVATE);
  }
  const sort = existing.reduce((m, i) => Math.max(m, i.sort), -1) + 1;
  await storeImage(env, img, { cornerId: corner.id }, alt, sort);
  return ctx.html ? back(ctx, token, 'added', '#pictures') : json({ ok: true, result: 'added', status: 'pending' }, 201);
}

export async function removeEditImage(ctx: Ctx, token: string, imageId: number): Promise<Response> {
  const g = await editGate(ctx, token);
  if (g instanceof Response) return g;
  const img = await ctx.env.DB.prepare('SELECT * FROM images WHERE id = ? AND corner_id = ?').bind(imageId, g.corner.id).first<ImageRow>();
  if (!img) return notFound(ctx);
  // A keeper taking their own picture down is a real deletion: object and row,
  // unless a gardener has put the picture under a legal hold (then only the row goes; see holds.ts).
  await deleteObjects(ctx.env, [img.r2_key]);
  await ctx.env.DB.prepare('DELETE FROM images WHERE id = ?').bind(img.id).run();
  return back(ctx, token, 'removed', '#pictures');
}

export async function editImageRoute(ctx: Ctx, token: string, imageId: number): Promise<Response> {
  const corner = await keeper(ctx, token);
  if (!corner) return notFound(ctx);
  const img = await ctx.env.DB.prepare("SELECT * FROM images WHERE id = ? AND corner_id = ? AND status != 'removed'")
    .bind(imageId, corner.id).first<ImageRow>();
  if (!img) return notFound(ctx);
  const res = await serveObject(ctx, img.r2_key, img.mime, 'private, no-store');
  res.headers.set('referrer-policy', 'no-referrer');
  return res;
}

export async function keeperNote(ctx: Ctx, token: string, noteId: number, action: 'hide' | 'unhide'): Promise<Response> {
  const g = await editGate(ctx, token);
  if (g instanceof Response) return g;
  const { env } = ctx;
  const t = now();
  const res =
    action === 'hide'
      ? await env.DB.prepare("UPDATE notes SET status = 'hidden', hidden_by = 'keeper' WHERE id = ? AND corner_id = ? AND status = 'live'")
          .bind(noteId, g.corner.id).run()
      : await env.DB.prepare("UPDATE notes SET status = 'live', hidden_by = '' WHERE id = ? AND corner_id = ? AND status = 'hidden' AND hidden_by = 'keeper'")
          .bind(noteId, g.corner.id).run();
  if (!res.meta.changes) return notFound(ctx);
  await env.DB.prepare("INSERT INTO mod_log (target_type, target_id, action, reason_code, reason_text, actor, created_at) VALUES ('note', ?, ?, '', '', 'keeper', ?)")
    .bind(noteId, action === 'hide' ? 'hide' : 'unhide', t).run();
  return back(ctx, token, 'note', '#notes');
}

export async function deleteCorner(ctx: Ctx, token: string): Promise<Response> {
  const { s, env } = ctx;
  const g = await editGate(ctx, token);
  if (g instanceof Response) return g;
  const { corner } = g;
  const form = await readForm(ctx);
  if (form instanceof Response) return form;
  if (str(form, 'confirm') !== 'yes') {
    const errors = [{ field: 'confirm', message: s.errors.confirmRequired }];
    if (!ctx.html) return json({ ok: false, errors }, 422);
    return page(await renderEdit(ctx, token, corner, { errors }), 422, PRIVATE);
  }
  const { results } = await env.DB.prepare(
    'SELECT r2_key FROM images WHERE corner_id = ?1 OR note_id IN (SELECT id FROM notes WHERE corner_id = ?1)',
  ).bind(corner.id).all<{ r2_key: string }>();
  const keys = results.map((r) => r.r2_key);
  await deleteObjects(env, keys); // objects under a legal hold stay in R2 (holds.ts)
  await env.DB.batch([
    env.DB.prepare('DELETE FROM images WHERE corner_id = ?1 OR note_id IN (SELECT id FROM notes WHERE corner_id = ?1)').bind(corner.id),
    env.DB.prepare('DELETE FROM notes WHERE corner_id = ?').bind(corner.id),
    env.DB.prepare('DELETE FROM cranes WHERE corner_id = ?').bind(corner.id),
    env.DB.prepare('DELETE FROM corner_edits WHERE corner_id = ?').bind(corner.id),
    env.DB.prepare('DELETE FROM corners WHERE id = ?').bind(corner.id),
    env.DB.prepare("INSERT INTO mod_log (target_type, target_id, action, reason_code, reason_text, actor, created_at) VALUES ('corner', ?, 'deleted_by_keeper', '', '', 'keeper', ?)")
      .bind(corner.id, now()),
  ]);
  if (!ctx.html) return json({ ok: true, result: 'deleted' });
  return page(messagePage(s, env, s.edit.deleteTitle, s.edit.deleted, { href: '/', label: s.notFound.home }), 200, PRIVATE);
}

export { NotConfigured };
