#!/usr/bin/env node
// Headless screenshots that need a click or a stored value first (the shed with its key, a crane
// in flight). Drives snap chromium over the DevTools protocol; no dependencies (Node 22+ WebSocket).
// Local development only.
//
// Usage: node scripts/shot-cdp.mjs <url-path> <step>...
//   step:  eval:<javascript>   run in the page
//          wait:<ms>           wait in real time
//          shot:<file.png>     save a screenshot
//          ready:<ms>          wait until the 3D garden says it is ready (at most this long)
//          media:reduce        pretend the device asks for reduced motion, then load the page again
//          preload:<js>        run this in every new page before its own scripts, then load the page again
// Page errors and console errors are printed as they happen.
// Env:   PRISM_BASE (default http://127.0.0.1:48731), PRISM_CDP_PORT (default 48733), PRISM_SIZE (1280,900)
// Example (the shed; the key comes from .dev.vars and is never put in a URL):
//   KEY=$(grep ^ADMIN_KEY= .dev.vars | cut -d= -f2) node scripts/shot-cdp.mjs /garden-shed \
//     "eval:sessionStorage.setItem('shed-key', process_env_KEY); location.reload()" wait:2500 shot:screenshots/shed.png
// (`process_env_KEY` is replaced by the JSON-quoted value of $KEY.)

import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

// If this shell sends Node's traffic through a proxy, loopback must not go that way.
if (!/127\.0\.0\.1/.test(process.env.NO_PROXY || '') && (process.env.HTTP_PROXY || process.env.http_proxy)) {
  const env = { ...process.env, NO_PROXY: [process.env.NO_PROXY, '127.0.0.1', 'localhost'].filter(Boolean).join(',') };
  env.no_proxy = env.NO_PROXY;
  process.exit(spawnSync(process.execPath, process.argv.slice(1), { stdio: 'inherit', env }).status ?? 1);
}

const [path, ...steps] = process.argv.slice(2);
if (!path || !steps.length) {
  console.error('usage: shot-cdp.mjs <url-path> <eval:js | wait:ms | shot:file.png>...');
  process.exit(2);
}
const base = process.env.PRISM_BASE || 'http://127.0.0.1:48731';
const port = Number(process.env.PRISM_CDP_PORT || 48733);
const size = process.env.PRISM_SIZE || '1280,900';
// Snap chromium can only write inside its own area.
const work = join(homedir(), 'snap/chromium/common/prism-shot-cdp');
rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn(
  'chromium',
  [
    '--headless=new', '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist', '--hide-scrollbars', `--window-size=${size}`, `--user-data-dir=${join(work, 'profile')}`,
    `--remote-debugging-port=${port}`, '--remote-debugging-address=127.0.0.1', `--remote-allow-origins=*`, 'about:blank',
  ],
  { cwd: work, stdio: 'ignore' },
);

let failed = false;
try {
  let target;
  for (let i = 0; i < 80 && !target; i++) {
    await sleep(250);
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      target = list.find((t) => t.type === 'page');
    } catch {}
  }
  if (!target) throw new Error('chromium did not open a DevTools port');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = (e) => rej(new Error('could not connect to DevTools: ' + (e?.message || e?.error?.message || '')));
  });
  let seq = 0;
  const waiting = new Map();
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.method === 'Runtime.exceptionThrown') console.error('page error:', msg.params.exceptionDetails?.exception?.description || msg.params.exceptionDetails?.text);
    if (msg.method === 'Runtime.consoleAPICalled' && (msg.params.type === 'error' || msg.params.type === 'warning')) {
      console.error(`console.${msg.params.type}:`, msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 600));
    }
    if (msg.id && waiting.has(msg.id)) {
      const { res, rej } = waiting.get(msg.id);
      waiting.delete(msg.id);
      if (msg.error) rej(new Error(msg.error.message));
      else res(msg.result);
    }
  };
  const send = (method, params = {}) =>
    new Promise((res, rej) => {
      const id = ++seq;
      waiting.set(id, { res, rej });
      ws.send(JSON.stringify({ id, method, params }));
    });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.navigate', { url: base + path });
  await sleep(2500);
  for (const step of steps) {
    const kind = step.slice(0, step.indexOf(':'));
    const arg = step.slice(step.indexOf(':') + 1);
    if (kind === 'wait') await sleep(Number(arg));
    else if (kind === 'media') {
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: arg }] });
      await send('Page.navigate', { url: base + path });
      await sleep(2500);
    } else if (kind === 'preload') {
      await send('Page.addScriptToEvaluateOnNewDocument', { source: arg });
      await send('Page.navigate', { url: base + path });
      await sleep(2500);
    } else if (kind === 'ready') {
      const t0 = Date.now();
      for (;;) {
        const r = await send('Runtime.evaluate', { expression: "document.documentElement.dataset.garden === 'ready'", returnByValue: true });
        if (r.result?.value) break;
        if (Date.now() - t0 > Number(arg)) throw new Error('the garden was not ready after ' + arg + ' ms');
        await sleep(250);
      }
      console.log('ready after', Date.now() - t0, 'ms');
    }
    else if (kind === 'eval') {
      const js = arg.replace(/process_env_([A-Z_]+)/g, (_, k) => JSON.stringify(process.env[k] ?? ''));
      const r = await send('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error('eval failed: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
      if (r.result?.value !== undefined) console.log('eval →', JSON.stringify(r.result.value));
    } else if (kind === 'shot') {
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      mkdirSync(dirname(arg) || '.', { recursive: true });
      writeFileSync(arg, Buffer.from(data, 'base64'));
      console.log('saved', arg);
    } else throw new Error('unknown step: ' + step);
  }
  ws.close();
} catch (e) {
  failed = true;
  console.error(String(e?.message || e));
} finally {
  chrome.kill('SIGTERM');
  await sleep(300);
  rmSync(work, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
