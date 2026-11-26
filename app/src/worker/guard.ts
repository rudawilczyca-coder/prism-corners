// Gatekeeping: Turnstile, IP hashing, rate limits, admin auth, self-harm signals.

import { Env, isLocalHost, nextUtcMidnight, now, safeEqual, sha256Hex, utcDay } from './util';

// ---------- IP hash (salted, rotates every UTC day; raw IPs are never stored) ----------

export class NotConfigured extends Error {}

export async function ipHash(req: Request, env: Env): Promise<string> {
  if (!env.IP_SALT) throw new NotConfigured('IP_SALT is not set');
  const ip = req.headers.get('cf-connecting-ip') || 'unknown';
  return sha256Hex(`${env.IP_SALT}|${utcDay()}|${ip}`);
}

// ---------- Rate limits (per IP hash, per UTC day) ----------

export const LIMITS = {
  corner: 3,
  note: 20,
  crane: 50, // cranes across all corners
  crane_corner: 1, // cranes on one corner
  report: 10,
  edit: 30,
} as const;

/**
 * Counts one use of `bucket` and reports whether it is still within `limit`.
 * The increment is a single atomic statement, so two parallel requests cannot both slip through.
 */
export async function takeRate(env: Env, hash: string, bucket: string, limit: number): Promise<boolean> {
  const row = await env.DB.prepare(
    `INSERT INTO rate (ip_hash, bucket, count, expires_at) VALUES (?1, ?2, 1, ?3)
     ON CONFLICT (ip_hash, bucket) DO UPDATE SET count = count + 1
     RETURNING count`,
  )
    .bind(hash, bucket, nextUtcMidnight())
    .first<{ count: number }>();
  return (row?.count ?? 1) <= limit;
}

/** Daily cron: forget expired rate rows and IP hashes older than a week. */
export async function purge(env: Env): Promise<{ rate: number; hashes: number }> {
  const t = now();
  const weekAgo = t - 7 * 86400;
  const res = await env.DB.batch([
    env.DB.prepare('DELETE FROM rate WHERE expires_at <= ?').bind(t),
    env.DB.prepare('UPDATE corners SET ip_hash = NULL WHERE ip_hash IS NOT NULL AND created_at < ?').bind(weekAgo),
    env.DB.prepare('UPDATE notes SET ip_hash = NULL WHERE ip_hash IS NOT NULL AND created_at < ?').bind(weekAgo),
    env.DB.prepare('UPDATE corner_edits SET ip_hash = NULL WHERE ip_hash IS NOT NULL AND created_at < ?').bind(weekAgo),
    env.DB.prepare('UPDATE reports SET ip_hash = NULL WHERE ip_hash IS NOT NULL AND created_at < ?').bind(weekAgo),
  ]);
  return {
    rate: res[0].meta.changes ?? 0,
    hashes: res.slice(1).reduce((n, r) => n + (r.meta.changes ?? 0), 0),
  };
}

// ---------- Turnstile ----------

const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export async function verifyTurnstile(env: Env, req: Request, token: unknown): Promise<'ok' | 'failed' | 'not_configured'> {
  const secret = env.TURNSTILE_SECRET;
  if (!secret) return 'not_configured';
  // Cloudflare's dummy secrets (1x…, 2x…, 3x…) are for local development only. Fail closed anywhere else.
  if (/^[123]x0000/.test(secret) && !isLocalHost(new URL(req.url).hostname)) return 'not_configured';
  if (typeof token !== 'string' || !token || token.length > 2048) return 'failed';
  const body = new URLSearchParams({ secret, response: token });
  const ip = req.headers.get('cf-connecting-ip');
  if (ip) body.set('remoteip', ip);
  try {
    const res = await fetch(SITEVERIFY, { method: 'POST', body });
    const data = (await res.json()) as { success?: boolean };
    return data.success === true ? 'ok' : 'failed';
  } catch {
    return 'failed';
  }
}

// ---------- Admin auth ----------
// TODO(before launch): put /garden-shed and /api/admin/* behind Cloudflare Access (Zero Trust)
// and verify the Cf-Access-Jwt-Assertion here. Until then: one shared bearer secret, ADMIN_KEY.

export async function isAdmin(req: Request, env: Env): Promise<'ok' | 'denied' | 'not_configured'> {
  const key = env.ADMIN_KEY;
  if (!key || key.length < 16) return 'not_configured';
  const header = req.headers.get('authorization') || '';
  const m = /^Bearer\s+(.+)$/i.exec(header);
  if (!m) return 'denied';
  return (await safeEqual(m[1].trim(), key)) ? 'ok' : 'denied';
}

// ---------- Self-harm signals ----------
// A match never blocks or publishes anything by itself (everything is held for a gardener anyway).
// It flags the item in the shed and shows the writer a gentle page with crisis lines.
// False positives are expected and fine: grief talks like this sometimes.

const SELF_HARM = [
  'kill myself', 'killing myself', 'end my life', 'ending my life', 'take my own life', 'taking my own life',
  'suicide', 'suicidal', 'want to die', 'wanna die', 'wish i was dead', 'wish i were dead',
  "don't want to live", 'dont want to live', "don't want to be here anymore", 'dont want to be here anymore',
  'no reason to live', 'nothing to live for', "can't go on", 'cant go on', 'cannot go on', 'end it all',
  'better off dead', 'better off without me', 'hurt myself', 'hurting myself', 'harm myself', 'self-harm',
  'self harm', 'cut myself', 'cutting myself', 'not be alive',
  // Polish
  'zabić się', 'zabiję się', 'zabije sie', 'zabic sie', 'samobójstw', 'samobojstw', 'nie chcę żyć', 'nie chce zyc',
  'skończyć ze sobą', 'skonczyc ze soba', 'odebrać sobie życie', 'odebrac sobie zycie', 'nie chcę już żyć',
];

export function hasSelfHarmSignal(...texts: string[]): boolean {
  const t = texts
    .join('\n')
    .toLowerCase()
    .replace(/[‘’ʼ]/g, "'")
    .replace(/\s+/g, ' ');
  return SELF_HARM.some((k) => t.includes(k));
}
