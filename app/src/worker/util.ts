// Small shared helpers: env type, safe HTML templating, hashing, text cleaning.

export interface Env {
  DB: D1Database;
  IMAGES: R2Bucket;
  ASSETS: Fetcher;
  TURNSTILE_SITEKEY: string;
  TURNSTILE_SECRET?: string;
  ADMIN_KEY?: string;
  IP_SALT?: string;
  SITE_URL?: string;
  /** "on" opens picture uploads (corner pictures and visitors' artwork). Anything else, or nothing, keeps them closed. */
  PICTURES?: string;
}

/**
 * Picture uploads are closed unless PICTURES is exactly "on". Alice decided on 24 Nov 2026 that the garden
 * opens with words and cranes only, until CSAM scanning coverage is confirmed (README, pre-launch item 2).
 * Fails closed: a missing or misspelt value means closed.
 */
export const picturesOpen = (env: Env): boolean => env.PICTURES === 'on';

/** Marks a string as already-safe HTML. Everything else is escaped by html``. */
export class Raw {
  constructor(public readonly s: string) {}
  toString(): string {
    return this.s;
  }
}
export const raw = (s: string): Raw => new Raw(s);

export function esc(v: unknown): string {
  return String(v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function render(v: unknown): string {
  if (v === null || v === undefined || v === false || v === true) return '';
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(render).join('');
  return esc(v);
}

/** Tagged template: interpolated values are HTML-escaped unless they are Raw (or arrays of Raw). */
export function html(strings: TemplateStringsArray, ...vals: unknown[]): Raw {
  let out = strings[0];
  for (let i = 0; i < vals.length; i++) out += render(vals[i]) + strings[i + 1];
  return new Raw(out);
}

/** Fill {name} placeholders in a UI string (result is plain text, escaped later by html``). */
export function fill(s: string, vars: Record<string, string | number>): string {
  return s.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? String(vars[k]) : `{${k}}`));
}

export const now = (): number => Math.floor(Date.now() / 1000);
export const utcDay = (t: number = now()): string => new Date(t * 1000).toISOString().slice(0, 10);
export function nextUtcMidnight(t: number = now()): number {
  return Math.floor(t / 86400) * 86400 + 86400;
}

export async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** 192 random bits, base64url. Used for edit tokens. */
export function randomToken(bytes = 24): string {
  const a = crypto.getRandomValues(new Uint8Array(bytes));
  let s = '';
  for (const b of a) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function randomSuffix(len = 5): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const a = crypto.getRandomValues(new Uint8Array(len));
  return [...a].map((b) => alphabet[b % alphabet.length]).join('');
}

export function slugify(name: string): string {
  const base = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ł/g, 'l')
    .replace(/Ł/g, 'L')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
  return `${base || 'corner'}-${randomSuffix()}`;
}

/** One-line text: trimmed, control characters and line breaks removed, whitespace collapsed. */
export function cleanLine(v: unknown, max: number): string {
  if (typeof v !== 'string') return '';
  return v
    .replace(/[\u0000-\u001f\u007f​-‏‪-‮⁦-⁩]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max + 1); // one over, so the caller can report "too long"
}

/** Multi-line text: line breaks kept (max two in a row), other control characters removed. */
export function cleanText(v: unknown): string {
  if (typeof v !== 'string') return '';
  return v
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f​-‏‪-‮⁦-⁩]/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Count user-perceived length roughly (code points), so emoji don't count double. */
export const len = (s: string): number => [...s].length;

export function hasLink(s: string): boolean {
  return /(https?:\/\/|www\.)\S/i.test(s);
}

export function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });
}

export function redirect(location: string, status = 303): Response {
  return new Response(null, { status, headers: { location, 'cache-control': 'no-store' } });
}

export function wantsHtml(req: Request): boolean {
  return (req.headers.get('accept') || '').includes('text/html');
}

/** Constant-time string comparison (compares SHA-256 digests, so length does not leak). */
export async function safeEqual(a: string, b: string): Promise<boolean> {
  const [ha, hb] = await Promise.all([sha256Hex(a), sha256Hex(b)]);
  let diff = 0;
  for (let i = 0; i < ha.length; i++) diff |= ha.charCodeAt(i) ^ hb.charCodeAt(i);
  return diff === 0;
}

export function isLocalHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname === '::1';
}

/** "November 2026": we show months, not timestamps. */
export function monthYear(t: number, locale = 'en-GB'): string {
  return new Date(t * 1000).toLocaleDateString(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' });
}
