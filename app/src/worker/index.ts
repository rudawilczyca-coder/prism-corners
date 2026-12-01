// The Prism Garden: Worker entry. Static assets (CSS, built JS) are served by Workers Static Assets
// before this code runs; everything else (pages, /api/*, /img/*) comes through here.

import { adminRoute } from './admin';
import { NotConfigured, purge } from './guard';
import { retentionPurge } from './retention';
import * as P from './public';
import { strings } from './strings';
import { Env, json, wantsHtml } from './util';
import { messagePage } from './views';

const CSP = [
  "default-src 'self'",
  "script-src 'self' https://challenges.cloudflare.com",
  'frame-src https://challenges.cloudflare.com',
  "img-src 'self' blob: data:",
  "style-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
].join('; ');

function harden(res: Response): Response {
  const out = new Response(res.body, res);
  const h = out.headers;
  if (!h.has('content-security-policy')) h.set('content-security-policy', CSP);
  h.set('x-content-type-options', 'nosniff');
  if (!h.has('referrer-policy')) h.set('referrer-policy', 'same-origin');
  h.set('x-frame-options', 'DENY');
  h.set('permissions-policy', 'camera=(), microphone=(), geolocation=(), interest-cohort=()');
  return out;
}

async function route(ctx: P.Ctx): Promise<Response> {
  const { req, url } = ctx;
  const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname;
  const get = req.method === 'GET' || req.method === 'HEAD';
  const post = req.method === 'POST';
  let m: RegExpExecArray | null;

  if (!get && !post) return json({ ok: false, error: 'method_not_allowed' }, 405, { allow: 'GET, HEAD, POST' });

  // Cross-site form posts are refused. (There are no cookies to steal, but nobody else's page
  // should be able to plant or report in a visitor's name.)
  if (post) {
    const origin = req.headers.get('origin');
    if (origin && origin !== 'null') {
      let host = '';
      try {
        host = new URL(origin).host;
      } catch {}
      if (host !== url.host) return json({ ok: false, error: 'bad_origin' }, 403);
    } else if (origin === 'null') return json({ ok: false, error: 'bad_origin' }, 403);
  }

  if (path.startsWith('/api/admin/')) return adminRoute(ctx, path.slice('/api/admin'.length));

  if (get) {
    if (path === '/') return P.wellRoute(ctx);
    if (path === '/corners') return P.cornersRoute(ctx);
    if (path === '/garden') return P.gardenRoute(ctx);
    if (path === '/plant') return P.plantRoute(ctx);
    if (path === '/report') return P.reportRoute(ctx);
    if (path === '/care') return P.careRoute(ctx);
    if (path === '/about' || path === '/terms' || path === '/privacy') return P.textRoute(ctx, path.slice(1) as 'about');
    if (path === '/garden-shed') return P.shedRoute(ctx);
    if ((m = /^\/c\/([a-z0-9-]{1,60})$/.exec(path))) return P.cornerRoute(ctx, m[1]);
    if ((m = /^\/img\/((?:c|n)\/\d+\/[a-f0-9-]{36}\.(?:jpg|png|webp))$/.exec(path))) return P.imageRoute(ctx, m[1]);
    if ((m = /^\/edit\/([^/]+)\/img\/(\d+)$/.exec(path))) return P.editImageRoute(ctx, m[1], Number(m[2]));
    if ((m = /^\/edit\/([^/]+)$/.exec(path))) return P.editRoute(ctx, m[1]);
    if (path === '/api/corners') return P.apiCorners(ctx);
    if (path === '/api/garden') return P.apiGarden(ctx);
    if (path === '/api/groves') return P.apiGroves(ctx);
    if ((m = /^\/api\/groves\/(\d{1,6})$/.exec(path))) return P.apiGrove(ctx, Number(m[1]));
    if ((m = /^\/api\/groves\/find\/([a-z0-9-]{1,60})$/.exec(path))) return P.apiGroveFind(ctx, m[1]);
    if ((m = /^\/api\/corners\/([a-z0-9-]{1,60})$/.exec(path))) return P.apiCorner(ctx, m[1]);
    if ((m = /^\/api\/edit\/([^/]+)$/.exec(path))) return P.apiEditGet(ctx, m[1]);
    return P.notFound(ctx);
  }

  if (path === '/api/corners') return P.plantCorner(ctx);
  if (path === '/api/reports') return P.sendReport(ctx);
  if ((m = /^\/api\/corners\/([a-z0-9-]{1,60})\/crane$/.exec(path))) return P.sendCrane(ctx, m[1]);
  if ((m = /^\/api\/corners\/([a-z0-9-]{1,60})\/notes$/.exec(path))) return P.leaveNote(ctx, m[1]);
  if ((m = /^\/api\/edit\/([^/]+)$/.exec(path))) return P.saveEdit(ctx, m[1]);
  if ((m = /^\/api\/edit\/([^/]+)\/images$/.exec(path))) return P.addEditImage(ctx, m[1]);
  if ((m = /^\/api\/edit\/([^/]+)\/images\/(\d+)\/remove$/.exec(path))) return P.removeEditImage(ctx, m[1], Number(m[2]));
  if ((m = /^\/api\/edit\/([^/]+)\/notes\/(\d+)\/(hide|unhide)$/.exec(path))) return P.keeperNote(ctx, m[1], Number(m[2]), m[3] as 'hide');
  if ((m = /^\/api\/edit\/([^/]+)\/delete$/.exec(path))) return P.deleteCorner(ctx, m[1]);
  return P.notFound(ctx);
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const s = strings(req);
    const ctx: P.Ctx = { req, env, url, s, html: wantsHtml(req) };
    try {
      return harden(await route(ctx));
    } catch (e) {
      const notConfigured = e instanceof NotConfigured;
      if (!notConfigured) console.error('unhandled', (e as Error)?.stack || e);
      const status = notConfigured ? 503 : 500;
      const message = notConfigured ? s.errors.notConfigured : s.errors.badRequest;
      if (ctx.html) return harden(P.page(messagePage(s, env, s.errors.title, message), status));
      return harden(json({ ok: false, error: notConfigured ? 'not_configured' : 'internal_error' }, status));
    }
  },

  // Daily purge (see "triggers" in wrangler.jsonc): rate rows and IP hashes (guard.ts),
  // then what retention says has been removed for long enough (retention.ts).
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      purge(env)
        .then((r) => console.log('purge', JSON.stringify(r)))
        .then(() => retentionPurge(env))
        .then((r) => console.log('retention', JSON.stringify(r))),
    );
  },
} satisfies ExportedHandler<Env>;
