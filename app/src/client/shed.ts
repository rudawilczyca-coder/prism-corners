// The garden shed: the gardeners' queue. A thin client for /api/admin/*.
// The page itself holds nothing. Every request carries the bearer key, checked on the server.
// The key is kept in sessionStorage (this tab only) and never put in a URL.
//
// Gardener-only interface, so its few strings live here rather than in strings.ts.
// TODO(before launch): replace the shared key with Cloudflare Access.

const T = {
  keyLabel: 'Gardener key',
  nameLabel: 'Your name, for the log',
  open: 'Open the shed',
  wrongKey: 'That key did not open the shed.',
  locked: 'Too many wrong keys from this address today.',
  notConfigured: 'The shed is not set up: ADMIN_KEY is missing on the server.',
  lock: 'Lock the shed',
  refresh: 'Look again',
  waiting: 'Waiting',
  browse: 'Browse',
  log: 'Log',
  empty: 'Nothing is waiting.',
  approve: 'Approve',
  hide: 'Hide',
  remove: 'Remove',
  close: 'Close the report',
  reason: 'Reason (needed to hide or remove)',
  note: 'Words for the keeper (optional; needed for “Another reason”)',
  resolution: 'What was decided',
  showPictures: 'Show pictures',
  flagged: 'check on them',
  done: 'Done.',
  failed: 'That did not work: ',
  holds: 'Holds',
  holdOpen: 'Keep as evidence…',
  holdWhy: 'Why this is held (who asked, case or report number)',
  holdPlace: 'Place a hold',
  holdNote: 'A hold copies this as it is now and keeps its pictures, even if the keeper deletes it. It stays out of the garden either way. Release it when the reason is over.',
  holdsEmpty: 'Nothing is held.',
  showReleased: 'Show released holds too',
  releaseWhy: 'Why it can go now',
  release: 'Release the hold',
  releaseNote: 'Releasing finishes any deletion the keeper asked for while it was held.',
  kept: 'What was kept',
  download: 'Download the record',
  linkOpen: 'New edit link…',
  linkWhy: 'Who asked, and what proved the corner is theirs (OPS.md section 6)',
  linkMake: 'Make a new link',
  linkNote: 'The keeper’s old link stops working at once. The new one is shown here only once: copy it and send it to the keeper privately, never in a public reply.',
  linkShown: 'New link (shown once):',
  csam: 'If you suspect a picture shows child sexual abuse: do not open or share it. Remove it with the reason “illegal”, and follow OPS.md (preserve, report to Dyżurnet.pl, tell Alice).',
};

type Item = Record<string, any>;
const root = document.getElementById('shed')!;
let key = sessionStorage.getItem('shed-key') || '';
let gardener = sessionStorage.getItem('shed-name') || '';
let reasons: Record<string, string> = {};
let view: 'waiting' | 'browse' | 'log' | 'holds' = 'waiting';
let showReleased = false;

function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, any> = {}, ...kids: (Node | string | null | undefined)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else if (v !== false && v != null) el.setAttribute(k, String(v));
  }
  for (const kid of kids) if (kid != null) el.append(kid);
  return el;
}

async function api(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch('/api/admin' + path, {
    ...init,
    headers: { authorization: `Bearer ${key}`, 'x-gardener': gardener, accept: 'application/json', ...(init.headers || {}) },
  });
}

const status = h('p', { role: 'status', class: 'hint' });
const say = (text: string) => (status.textContent = text);
const when = (t: number) => new Date(t * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';

function gate(message = ''): void {
  const keyInput = h('input', { id: 'shed-key', type: 'password', autocomplete: 'current-password', required: true });
  const nameInput = h('input', { id: 'shed-name', autocomplete: 'nickname', maxlength: 40, value: gardener });
  root.replaceChildren(
    h('form', {
      class: 'shed-bar',
      onsubmit: async (e: Event) => {
        e.preventDefault();
        key = keyInput.value.trim();
        gardener = nameInput.value.trim();
        await open();
      },
    },
      h('p', {}, h('label', { for: 'shed-key' }, T.keyLabel), keyInput),
      h('p', {}, h('label', { for: 'shed-name' }, T.nameLabel), nameInput),
      h('button', { class: 'button', type: 'submit' }, T.open),
    ),
    h('p', { role: 'alert' }, message),
  );
  keyInput.focus();
}

async function open(): Promise<void> {
  const res = await api('/reasons');
  if (res.status === 503) return gate(T.notConfigured);
  if (res.status === 429) return gate(T.locked);
  if (!res.ok) return gate(T.wrongKey);
  reasons = (await res.json()).reasons;
  sessionStorage.setItem('shed-key', key);
  sessionStorage.setItem('shed-name', gardener);
  await render();
}

async function picture(img: Item): Promise<HTMLElement> {
  const fig = h('figure', {});
  try {
    const res = await api(img.url.replace('/api/admin', ''));
    const blob = await res.blob();
    fig.append(h('img', { src: URL.createObjectURL(blob), alt: img.alt_text || '' }));
  } catch {
    fig.append('(picture could not be loaded)');
  }
  fig.append(h('figcaption', { class: 'hint' }, `Description: “${img.alt_text}” · ${img.w}×${img.h} · ${Math.round((img.bytes || 0) / 1024)} KB · ${img.status}`));
  return fig;
}

function pictures(list: Item[]): HTMLElement | null {
  if (!list.length) return null;
  const box = h('div', { class: 'shed-images' });
  const button = h('button', {
    class: 'button quiet small', type: 'button',
    onclick: async () => {
      button.remove();
      for (const img of list) box.append(await picture(img));
    },
  }, `${T.showPictures} (${list.length})`);
  // Descriptions are shown first, pictures only when asked for.
  return h('div', {}, h('ul', { class: 'hint' }, ...list.map((i) => h('li', {}, `Picture: “${i.alt_text}”`))), button, box);
}

function rows(pairs: [string, string | Node | null | undefined][]): HTMLElement {
  const dl = h('dl', {});
  for (const [k, v] of pairs) if (v !== null && v !== undefined && v !== '') dl.append(h('dt', {}, k), h('dd', {}, v));
  return dl;
}

function actions(item: Item, allowed: string[], uid: string): HTMLElement {
  const select = h('select', { id: `reason-${uid}` }, h('option', { value: '' }, ''), ...Object.entries(reasons).map(([k, v]) => h('option', { value: k }, v)));
  const text = h('input', { id: `text-${uid}`, maxlength: 500 });
  const run = async (action: string) => {
    const res = await api('/act', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type: item.type, id: item.id, action, reason_code: select.value, reason_text: text.value }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      say(`${T.done} ${item.type} ${item.id}: ${data.status}`);
      await render();
    } else say(T.failed + (data.error || res.status));
  };
  const btn = (action: string, label: string, cls = 'button quiet small') =>
    allowed.includes(action) ? h('button', { class: cls, type: 'button', onclick: () => run(action) }, label) : null;
  if (item.type === 'report') {
    return h('div', { class: 'shed-act' }, h('p', {}, h('label', { for: `text-${uid}` }, T.resolution), text), btn('close', T.close, 'button small'));
  }
  return h('div', { class: 'shed-act' },
    btn('approve', T.approve, 'button small'),
    h('p', {}, h('label', { for: `reason-${uid}` }, T.reason), select),
    h('p', {}, h('label', { for: `text-${uid}` }, T.note), text),
    btn('hide', T.hide),
    btn('remove', T.remove, 'button danger-button small'),
  );
}

// Corners, notes and pictures can be held, whatever their status: a removed thing may be exactly the evidence.
function holdForm(item: Item): HTMLElement | null {
  if (!['corner', 'note', 'image'].includes(item.type)) return null;
  const uid = `hold-${item.type}-${item.id}`;
  const why = h('input', { id: uid, maxlength: 1000, required: true });
  const place = async () => {
    if (!why.value.trim()) return say(T.failed + 'reason_text_required');
    const res = await api('/hold', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type: item.type, id: item.id, reason: why.value }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) say(`${T.done} hold ${data.hold}: ${item.type} ${item.id}, ${data.objects} picture(s) kept.`);
    else say(T.failed + (data.error || res.status));
  };
  return h('details', { class: 'shed-hold' },
    h('summary', {}, T.holdOpen),
    h('p', { class: 'hint' }, T.holdNote),
    h('p', {}, h('label', { for: uid }, T.holdWhy), why),
    h('button', { class: 'button quiet small', type: 'button', onclick: place }, T.holdPlace),
  );
}

// A keeper who lost their link (OPS.md section 6). The server only keeps a hash, so this can only make a new one.
function linkForm(item: Item): HTMLElement | null {
  if (item.type !== 'corner') return null;
  const uid = `link-${item.id}`;
  const why = h('input', { id: uid, maxlength: 1000, required: true });
  const out = h('p', { class: 'shed-link' });
  const make = async () => {
    if (!why.value.trim()) return say(T.failed + 'reason_text_required');
    const res = await api(`/corner/${item.id}/new-link`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ reason: why.value }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return say(T.failed + (data.error || res.status));
    why.value = '';
    out.replaceChildren(T.linkShown, ' ', h('input', { readonly: true, value: data.edit_url, onfocus: (e: Event) => (e.target as HTMLInputElement).select() }));
    say(`${T.done} corner ${item.id}: new edit link made.`);
  };
  return h('details', { class: 'shed-hold' },
    h('summary', {}, T.linkOpen),
    h('p', { class: 'hint' }, T.linkNote),
    h('p', {}, h('label', { for: uid }, T.linkWhy), why),
    h('button', { class: 'button quiet small', type: 'button', onclick: make }, T.linkMake),
    out,
  );
}

function card(item: Item, title: string, body: (Node | null)[], allowed: string[]): HTMLElement {
  const flags: string[] = item.flags || [];
  return h('article', { class: 'shed-item' + (flags.length ? ' flagged' : '') },
    h('h3', {}, title, ...flags.map((f) => h('span', { class: 'flag' }, f === 'self_harm' ? `self-harm words: ${T.flagged}` : f))),
    ...body,
    allowed.length ? actions(item, allowed, `${item.type}-${item.id}`) : null,
    holdForm(item),
    linkForm(item),
  );
}

const cornerRows = (c: Item) =>
  rows([
    ['Name', c.companion_name], ['State', c.state], ['Model', c.model_label], ['Dates', c.dates], ['Plant', c.plant], ['Lamp', c.lamp || '(the garden chooses)'],
    ['Keeper', c.keeper_name], ['Words', c.about], ['Slug', c.slug], ['Sent', c.created_at ? when(c.created_at) : ''],
    ['Reason on file', c.removal_reason],
  ]);

function editRows(e: Item): HTMLElement {
  const fields = ['companion_name', 'state', 'model_label', 'dates', 'plant', 'keeper_name', 'about'];
  const dl = h('dl', {});
  for (const f of fields) {
    const before = e.current?.[f] ?? '';
    const after = e.proposed?.[f] ?? '';
    if (before === after) continue;
    dl.append(h('dt', {}, f), h('dd', {}, h('span', { class: 'hint' }, `was: ${before || '(empty)'}`), '\n', h('span', { class: 'changed' }, after || '(empty)')));
  }
  for (const [id, alt] of Object.entries(e.proposed?.image_alts || {})) dl.append(h('dt', {}, `picture ${id} description`), h('dd', {}, h('span', { class: 'changed' }, String(alt))));
  return dl;
}

async function renderWaiting(box: HTMLElement): Promise<void> {
  const res = await api('/pending');
  if (!res.ok) return gate(T.wrongKey);
  const d = await res.json();
  const total = Object.values(d.counts as Record<string, number>).reduce((a, b) => a + b, 0);
  box.append(h('p', {}, `Corners ${d.counts.corners} · changes ${d.counts.edits} · notes and art ${d.counts.notes} · pictures ${d.counts.images} · reports ${d.counts.reports}`));
  if (!total) box.append(h('p', { class: 'empty' }, T.empty));
  for (const r of d.reports) {
    box.append(card(r, `Report ${r.id}: ${r.reason}`, [rows([
      ['About', `${r.target_type}${r.target_id ? ' ' + r.target_id : ''}`],
      ['Corner', r.corner_slug ? h('a', { href: `/c/${r.corner_slug}`, target: '_blank', rel: 'noopener' }, r.corner_slug) : ''],
      ['Details', r.details], ['Contact', r.contact], ['Sent', when(r.created_at)],
    ])], ['close']));
  }
  for (const c of d.corners) box.append(card(c, `New corner: ${c.companion_name}`, [cornerRows(c), pictures(c.images)], ['approve', 'hide', 'remove']));
  for (const e of d.edits) box.append(card(e, `Change to corner: ${e.corner_slug}`, [editRows(e), rows([['Sent', when(e.created_at)]])], ['approve', 'remove']));
  for (const n of d.notes) {
    box.append(card(n, `${n.kind === 'art' ? 'Artwork' : 'Note'} for ${n.corner_name}`, [
      rows([['From', n.author_name || 'a visitor'], ['Words', n.body], ['Corner', n.corner_slug], ['Sent', when(n.created_at)]]),
      n.image ? pictures([n.image]) : null,
    ], ['approve', 'hide', 'remove']));
  }
  for (const i of d.images) box.append(card(i, `New picture for ${i.corner_name}`, [rows([['Corner', i.corner_slug], ['Sent', when(i.created_at)]]), pictures([i])], ['approve', 'hide', 'remove']));
}

let browseType = 'corner';
let browseStatus = 'live';
async function renderBrowse(box: HTMLElement): Promise<void> {
  const typeSel = h('select', { id: 'browse-type' }, ...['corner', 'note', 'image', 'edit', 'report'].map((t) => h('option', { value: t, selected: t === browseType }, t)));
  const statuses = browseType === 'report' ? ['open', 'closed'] : ['live', 'pending', 'hidden', 'removed'];
  if (!statuses.includes(browseStatus)) browseStatus = statuses[0];
  const statusSel = h('select', { id: 'browse-status' }, ...statuses.map((t) => h('option', { value: t, selected: t === browseStatus }, t)));
  typeSel.addEventListener('change', () => { browseType = typeSel.value; void render(); });
  statusSel.addEventListener('change', () => { browseStatus = statusSel.value; void render(); });
  box.append(h('div', { class: 'shed-bar' }, h('p', {}, h('label', { for: 'browse-type' }, 'Kind'), typeSel), h('p', {}, h('label', { for: 'browse-status' }, 'Status'), statusSel)));
  const res = await api(`/items?type=${browseType}&status=${browseStatus}&limit=100`);
  if (!res.ok) return gate(T.wrongKey);
  const d = await res.json();
  if (!d.items.length) box.append(h('p', { class: 'empty' }, 'Nothing here.'));
  for (const it of d.items as Item[]) {
    const can =
      it.type === 'report' ? (it.status === 'open' ? ['close'] : [])
      : it.type === 'edit' ? (it.status === 'pending' ? ['approve', 'remove'] : [])
      : it.status === 'live' ? ['hide', 'remove']
      : it.status === 'removed' ? []
      : ['approve', 'hide', 'remove'].filter((a) => !(a === 'hide' && it.status === 'hidden'));
    if (it.type === 'corner') box.append(card(it, `${it.companion_name} (${it.status})`, [cornerRows(it)], can));
    else if (it.type === 'note') box.append(card(it, `${it.kind} ${it.id} on ${it.corner_slug} (${it.status})`, [
      rows([['From', it.author_name || 'a visitor'], ['Words', it.body], ['Hidden by', it.hidden_by], ['Reason on file', it.removal_reason]]),
      it.image_url ? pictures([{ url: it.image_url, alt_text: '(artwork)', status: it.status }]) : null,
    ], can));
    else if (it.type === 'image') box.append(card(it, `Picture ${it.id} (${it.status})`, [rows([['Reason on file', it.removal_reason]]), pictures([it])], can));
    else if (it.type === 'edit') box.append(card(it, `Change ${it.id} to ${it.corner_slug} (${it.status})`, [rows([['Proposed', it.payload], ['Reason on file', it.removal_reason]])], can));
    else box.append(card(it, `Report ${it.id}: ${it.reason} (${it.status})`, [rows([['About', `${it.target_type} ${it.target_id ?? ''}`], ['Corner', it.corner_slug], ['Details', it.details], ['Contact', it.contact], ['Decided', it.resolution]])], can));
  }
}

async function renderLog(box: HTMLElement): Promise<void> {
  const res = await api('/log?limit=200');
  if (!res.ok) return gate(T.wrongKey);
  const d = await res.json();
  const table = h('table', {}, h('thead', {}, h('tr', {}, ...['When', 'Who', 'Did', 'To', 'Reason'].map((x) => h('th', { scope: 'col' }, x)))));
  const body = h('tbody', {});
  for (const l of d.log as Item[]) {
    body.append(h('tr', {}, h('td', {}, when(l.created_at)), h('td', {}, l.actor), h('td', {}, l.action), h('td', {}, `${l.target_type} ${l.target_id}`), h('td', {}, [l.reason_code, l.reason_text].filter(Boolean).join(': '))));
  }
  table.append(body);
  box.append(table);
}

// Held pictures are never shown, here or anywhere: only the copied rows and how many objects are pinned.
async function renderHolds(box: HTMLElement): Promise<void> {
  const toggle = h('input', { id: 'holds-released', type: 'checkbox', checked: showReleased });
  toggle.addEventListener('change', () => { showReleased = toggle.checked; void render(); });
  box.append(h('p', {}, h('label', { class: 'inline-check', for: 'holds-released' }, toggle, T.showReleased)));
  const res = await api(`/holds?active=${showReleased ? 0 : 1}`);
  if (!res.ok) return gate(T.wrongKey);
  const d = await res.json();
  if (!d.holds.length) box.append(h('p', { class: 'empty' }, T.holdsEmpty));
  for (const hd of d.holds as Item[]) {
    const record = JSON.stringify(hd, null, 2);
    const download = h('a', {
      class: 'button quiet small',
      href: URL.createObjectURL(new Blob([record], { type: 'application/json' })),
      download: `prism-hold-${hd.id}-${hd.target_type}-${hd.target_id}.json`,
    }, T.download);
    const released = hd.released_at != null;
    const uid = `release-${hd.id}`;
    const why = h('input', { id: uid, maxlength: 1000 });
    const release = async () => {
      if (!why.value.trim()) return say(T.failed + 'reason_text_required');
      const r = await api(`/hold/${hd.id}/release`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ reason: why.value }),
      });
      const out = await r.json().catch(() => ({}));
      if (r.ok) {
        say(`${T.done} hold ${hd.id} released; ${out.deleted} object(s) deleted, ${out.still_held_elsewhere} still held by another hold.`);
        await render();
      } else say(T.failed + (out.error || r.status));
    };
    box.append(h('article', { class: 'shed-item' },
      h('h3', {}, `Hold ${hd.id}: ${hd.target_type} ${hd.target_id}${released ? ' (released)' : ''}`),
      rows([
        ['Why', hd.reason], ['By', hd.actor], ['Since', when(hd.created_at)], ['Pictures kept', String(hd.objects)],
        ['Released', released ? `${when(hd.released_at)} by ${hd.released_by}: ${hd.release_reason}` : ''],
      ]),
      h('details', {}, h('summary', {}, T.kept), h('pre', { class: 'shed-record' }, record)),
      h('p', {}, download),
      released ? null : h('div', { class: 'shed-act' },
        h('p', { class: 'hint' }, T.releaseNote),
        h('p', {}, h('label', { for: uid }, T.releaseWhy), why),
        h('button', { class: 'button danger-button small', type: 'button', onclick: release }, T.release),
      ),
    ));
  }
}

async function render(): Promise<void> {
  const tab = (id: typeof view, label: string) =>
    h('button', { class: 'button quiet small', type: 'button', 'aria-pressed': String(view === id), onclick: () => { view = id; void render(); } }, label);
  const box = h('div', {});
  root.replaceChildren(
    h('p', { class: 'notice' }, T.csam),
    h('div', { class: 'shed-tabs' },
      tab('waiting', T.waiting), tab('browse', T.browse), tab('log', T.log), tab('holds', T.holds),
      h('button', { class: 'button quiet small', type: 'button', onclick: () => void render() }, T.refresh),
      h('button', { class: 'button quiet small', type: 'button', onclick: () => { sessionStorage.removeItem('shed-key'); key = ''; gate(); } }, T.lock),
    ),
    status,
    box,
  );
  if (view === 'waiting') await renderWaiting(box);
  else if (view === 'browse') await renderBrowse(box);
  else if (view === 'holds') await renderHolds(box);
  else await renderLog(box);
}

if (key) void open();
else gate();

export {};
