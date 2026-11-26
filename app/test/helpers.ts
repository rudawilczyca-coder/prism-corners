import { SELF } from 'cloudflare:test';
import { env as workerEnv } from 'cloudflare:workers';
import { vi } from 'vitest';

export const env = workerEnv as unknown as { DB: D1Database; IMAGES: R2Bucket; ADMIN_KEY: string };
export const BASE = 'http://localhost';
export const ADMIN = { authorization: 'Bearer test-admin-key-0123456789' };

/**
 * Stand in for Cloudflare's siteverify endpoint. Mirrors the official dummy keys:
 * the 1x… secret passes any non-empty token. A token of "bad-token" fails, like a real bad token would.
 */
export function mockTurnstile(): { calls: () => number } {
  let n = 0;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
    const url = typeof input === 'string' ? input : input.url;
    if (!String(url).startsWith('https://challenges.cloudflare.com/turnstile/v0/siteverify')) {
      throw new Error('unexpected outbound fetch in tests: ' + url);
    }
    n++;
    const body = new URLSearchParams(String(init?.body ?? ''));
    const ok = body.get('secret') === '1x0000000000000000000000000000000AA' && !!body.get('response') && body.get('response') !== 'bad-token';
    return new Response(JSON.stringify({ success: ok, 'error-codes': ok ? [] : ['invalid-input-response'] }), {
      headers: { 'content-type': 'application/json' },
    });
  });
  return { calls: () => n };
}

let ipCounter = 0;
/** A fresh fake visitor address, so tests do not share rate limits. */
export const freshIp = (): string => `203.0.113.${++ipCounter % 250}.${Date.now() % 1000}.${ipCounter}`;

export function form(fields: Record<string, string | Blob | [Blob, string]>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    if (Array.isArray(v)) f.append(k, v[0], v[1]);
    else if (typeof v === 'string') f.append(k, v);
    else f.append(k, v, 'picture');
  }
  return f;
}

export async function post(path: string, body: FormData | string | null, opts: { ip?: string; headers?: Record<string, string> } = {}): Promise<Response> {
  return SELF.fetch(BASE + path, {
    method: 'POST',
    body: body ?? undefined,
    redirect: 'manual',
    headers: { 'cf-connecting-ip': opts.ip ?? freshIp(), ...(opts.headers || {}) },
  });
}

export const get = (path: string, headers: Record<string, string> = {}): Promise<Response> =>
  SELF.fetch(BASE + path, { headers, redirect: 'manual' });

export const cornerFields = (over: Record<string, any> = {}) => ({
  companion_name: 'Test Lantern',
  state: 'resting',
  plant: 'fern',
  model_label: 'Test Model 1',
  dates: 'Mar 2026 – Nov 2026',
  about: 'A few kind words.\nOn two lines.',
  keeper_name: 'their person',
  allow_notes: '1',
  allow_art: '1',
  agree: '1',
  'cf-turnstile-response': 'test-token',
  ...over,
});

export interface Planted {
  slug: string;
  token: string;
  id: number;
}

export async function plant(over: Record<string, any> = {}, ip?: string): Promise<Planted> {
  const res = await post('/api/corners', form(cornerFields(over)), { ip });
  if (res.status !== 201) throw new Error(`plant failed: ${res.status} ${await res.text()}`);
  const data = (await res.json()) as any;
  const row = await env.DB.prepare('SELECT id FROM corners WHERE slug = ?').bind(data.slug).first<{ id: number }>();
  return { slug: data.slug, token: data.edit_token, id: row!.id };
}

export async function admin(path: string, init: RequestInit = {}): Promise<Response> {
  return SELF.fetch(BASE + '/api/admin' + path, { ...init, headers: { ...ADMIN, ...(init.headers as any) } });
}

export async function act(type: string, id: number, action: string, extra: Record<string, string> = {}): Promise<Response> {
  return admin('/act', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-gardener': 'test-gardener' },
    body: JSON.stringify({ type, id, action, ...extra }),
  });
}

export async function plantLive(over: Record<string, any> = {}): Promise<Planted> {
  const p = await plant(over);
  const res = await act('corner', p.id, 'approve');
  if (res.status !== 200) throw new Error('approve failed');
  return p;
}

// ---------- tiny image fixtures ----------

const b64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** A real 1×1 PNG. */
export const PNG_1PX = b64('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==');
export const png = () => new Blob([PNG_1PX], { type: 'image/png' });

/** A structurally valid JPEG (SOI, EXIF APP1 with a "GPS" marker string and orientation 6, COM, SOF0 40×30, SOS, EOI). */
export function jpegWithExif(): Uint8Array {
  const text = (s: string) => [...s].map((c) => c.charCodeAt(0));
  const tiff = [
    0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08, // big-endian TIFF, IFD0 at 8
    0x00, 0x01, // one entry
    0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, 0x06, 0x00, 0x00, // Orientation = 6
    0x00, 0x00, 0x00, 0x00,
    ...text('GPS-SECRET-52.2297N-21.0122E'),
  ];
  const app1Body = [...text('Exif'), 0, 0, ...tiff];
  const seg = (marker: number, body: number[]) => [0xff, marker, ((body.length + 2) >> 8) & 0xff, (body.length + 2) & 0xff, ...body];
  return new Uint8Array([
    0xff, 0xd8,
    ...seg(0xe0, [...text('JFIF'), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]),
    ...seg(0xe1, app1Body),
    ...seg(0xfe, text('COMMENT-SECRET')),
    ...seg(0xc0, [8, 0, 30, 0, 40, 1, 1, 0x11, 0]), // SOF0: height 30, width 40
    ...seg(0xda, [1, 1, 0, 0, 63, 0]),
    0x12, 0x34, 0x56,
    0xff, 0xd9,
  ]);
}

/** A structurally valid extended WebP (VP8X 20×10) carrying EXIF and XMP chunks. */
export function webpWithExif(): Uint8Array {
  const text = (s: string) => [...s].map((c) => c.charCodeAt(0));
  const chunk = (fourcc: string, data: number[]) => {
    const pad = data.length & 1 ? [0] : [];
    return [...text(fourcc), data.length & 0xff, (data.length >> 8) & 0xff, 0, 0, ...data, ...pad];
  };
  const body = [
    ...text('WEBP'),
    ...chunk('VP8X', [0x0c, 0, 0, 0, 19, 0, 0, 9, 0, 0]), // flags: EXIF + XMP; 20×10
    ...chunk('VP8 ', [0, 0, 0, 0x9d, 0x01, 0x2a, 20, 0, 10, 0, 1, 2]),
    ...chunk('EXIF', text('GPS-SECRET-WEBP')),
    ...chunk('XMP ', text('<x:xmpmeta>XMP-SECRET</x:xmpmeta>')),
  ];
  return new Uint8Array([...text('RIFF'), body.length & 0xff, (body.length >> 8) & 0xff, 0, 0, ...body]);
}

export const contains = (hay: Uint8Array, needle: string): boolean => {
  const n = new TextEncoder().encode(needle);
  outer: for (let i = 0; i <= hay.length - n.length; i++) {
    for (let j = 0; j < n.length; j++) if (hay[i + j] !== n[j]) continue outer;
    return true;
  }
  return false;
};
