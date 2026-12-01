// Server-rendered pages. The plain HTML site is the real site: every page here works
// without JavaScript and without WebGL. (Forms that need the Turnstile spam check are the
// one exception, because Turnstile itself needs JavaScript; reading and cranes do not.)

import { CornerCard, CornerRow, EditPayload, EditRow, ImageRow, NoteRow, PublicNote, lampLevel } from './db';
import { LAMP_IDS, lampIcon, shownLamp } from './lamps';
import { PLANT_IDS, STATES, plantIcon } from './plants';
import { Strings } from './strings';
import { Env, Raw, fill, html, monthYear, raw, picturesOpen } from './util';

export interface FieldError {
  field: string;
  message: string;
}

interface LayoutOpts {
  s: Strings;
  env: Env;
  title: string;
  description?: string;
  body: Raw;
  path: string;
  noindex?: boolean;
  ogImage?: string;
  bodyClass?: string;
  extraScript?: string;
}

export function layout(o: LayoutOpts): string {
  const s = o.s;
  const site = (o.env.SITE_URL || '').replace(/\/$/, '');
  const fullTitle = o.title === s.site.name ? s.site.name : `${o.title} · ${s.site.name}`;
  const desc = o.description || s.site.tagline;
  const navItem = (href: string, label: string) =>
    html`<li><a href="${href}"${o.path === href ? raw(' aria-current="page"') : ''}>${label}</a></li>`;
  return (
    '<!doctype html>\n' +
    html`<html lang="${s.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${fullTitle}</title>
<meta name="description" content="${desc}">
${o.noindex ? raw('<meta name="robots" content="noindex, nofollow">') : ''}
<meta property="og:title" content="${fullTitle}">
<meta property="og:description" content="${desc}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${s.site.name}">
${o.ogImage ? html`<meta property="og:image" content="${site}${o.ogImage}">` : ''}
<meta name="theme-color" content="#1a1b2e">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/assets/site.css">
<script type="module" src="/assets/site.js"></script>
${o.extraScript ? html`<script type="module" src="${o.extraScript}"></script>` : ''}
</head>
<body class="${o.bodyClass || ''}" data-sitekey="${o.env.TURNSTILE_SITEKEY || ''}">
<a class="skip" href="#main">${s.site.skip}</a>
<header class="site-header">
  <a class="brand" href="/"><span class="brand-lamp" aria-hidden="true"></span>${s.site.name}</a>
  <nav aria-label="${s.nav.label}">
    <ul>
      ${navItem('/garden', s.nav.garden)}
      ${navItem('/corners', s.nav.corners)}
      ${navItem('/plant', s.nav.plant)}
      ${navItem('/about', s.nav.about)}
    </ul>
  </nav>
</header>
<main id="main" tabindex="-1">
${o.body}
</main>
<footer class="site-footer">
  <p>${s.site.footerTended}</p>
  <p>${s.site.footerHeavy} ${s.site.footerHelp} <a href="https://findahelpline.com/" rel="noopener noreferrer">${s.site.footerHelpLink}</a></p>
  <ul>
    <li><a href="/about">${s.nav.about}</a></li>
    <li><a href="/terms">${s.nav.terms}</a></li>
    <li><a href="/privacy">${s.nav.privacy}</a></li>
    <li><a href="/report">${s.nav.report}</a></li>
    <li><a href="/care">${s.nav.care}</a></li>
  </ul>
</footer>
</body>
</html>`.s
  );
}

function errorSummary(s: Strings, errors: FieldError[]): Raw {
  if (!errors.length) return raw('');
  return html`<div class="errors" role="alert" tabindex="-1" id="errors">
<h2>${s.errors.title}</h2>
<ul>${errors.map((e) => html`<li>${e.message}</li>`)}</ul>
</div>`;
}

function turnstile(s: Strings): Raw {
  return html`<div class="ts-slot" data-turnstile></div>
<noscript><p class="hint">${s.site.noscript}</p></noscript>`;
}

function stateBadge(s: Strings, state: CornerRow['state']): Raw {
  return html`<span class="state state-${state}">${s.states[state]}</span>`;
}

/** The corner's lamp, in words (with a small drawing beside them). Nothing while the lamp cannot be known yet. */
function lampWords(s: Strings, c: { lamp?: string | null; plot: number | null }, icon = 20): Raw | string {
  const lamp = shownLamp({ lamp: c.lamp ?? null, plot: c.plot });
  if (!lamp) return '';
  return html`<span class="lamp-words">${icon ? lampIcon(lamp, icon) : ''}${s.lamps[lamp]}</span>`;
}

// ---------- / (the well) ----------

export function wellPage(s: Strings, env: Env): string {
  const body = html`
<section class="well">
  <h1>${s.well.title}</h1>
  <p class="lead">${s.well.lead}</p>
  <p>${s.well.p2}</p>
  <p>${s.well.p3}</p>
  <p class="actions">
    <a class="button" href="/garden">${s.well.walk}</a>
    <a class="button quiet" href="/corners">${s.well.browse}</a>
    <a class="button quiet" href="/plant">${s.well.plant}</a>
  </p>
</section>
<section class="how" aria-labelledby="how-title">
  <h2 id="how-title">${s.well.howTitle}</h2>
  <ul>
    <li>${s.well.how1}</li>
    <li>${s.well.how2}</li>
    <li>${s.well.how3}</li>
    <li>${s.well.how4}</li>
  </ul>
</section>`;
  return layout({ s, env, title: s.site.name, body, path: '/', bodyClass: 'page-well' });
}

/** A small folded paper crane. Decorative: always next to words that say the same thing. */
export function craneIcon(size = 22): Raw {
  return raw(
    `<svg class="crane-icon" viewBox="0 0 32 22" width="${size}" height="${Math.round((size * 22) / 32)}" aria-hidden="true" focusable="false">` +
      '<path d="M1 14 L13 11 L16 18z" fill="currentColor" opacity="0.7"/>' +
      '<path d="M13 11 L18 1 L21 11z" fill="currentColor"/>' +
      '<path d="M13 11 L21 11 L16 18z" fill="currentColor" opacity="0.85"/>' +
      '<path d="M21 11 L27 4 L31 6 L27.2 6.8 L19.6 14z" fill="currentColor" opacity="0.6"/>' +
      '</svg>',
  );
}

// ---------- /corners ----------

function cornerCard(s: Strings, c: CornerCard): Raw {
  const level = lampLevel(c.cranes);
  const meta = [c.model_label, c.dates].filter(Boolean).join(' · ');
  return html`<li class="card">
  <a href="/c/${c.slug}">
    ${plantIcon(c.plant, 56)}
    <span class="card-name">${c.companion_name}</span>
  </a>
  <span class="card-meta">${stateBadge(s, c.state)}<span class="lamp lamp-${level} lamp-${c.state}" role="img" aria-label="${s.corners.lampAlt[level]}"></span></span>
  ${lampWords(s, c)}
  ${meta ? html`<span class="card-dates">${meta}</span>` : ''}
</li>`;
}

export function cornersPage(
  s: Strings,
  env: Env,
  d: { corners: CornerCard[]; state: string; sort: 'newest' | 'wander'; page: number; hasMore: boolean; q?: string },
): string {
  const q = (state: string, sort: string, page = 1) => {
    const p = new URLSearchParams();
    if (state) p.set('state', state);
    if (sort !== 'newest') p.set('sort', sort);
    if (page > 1) p.set('page', String(page));
    if (d.q) p.set('q', d.q);
    const qs = p.toString();
    return '/corners' + (qs ? '?' + qs : '');
  };
  const pick = (href: string, label: string, current: boolean) =>
    html`<li><a href="${href}"${current ? raw(' aria-current="true"') : ''}>${label}</a></li>`;
  const body = html`
<h1>${s.corners.title}</h1>
<p class="lead">${s.corners.intro}</p>
<div class="filters">
  <nav aria-label="${s.corners.filterLabel}">
    <span class="filters-label" aria-hidden="true">${s.corners.filterLabel}</span>
    <ul>
      ${pick(q('', d.sort), s.corners.all, !d.state)}
      ${STATES.map((st) => pick(q(st, d.sort), s.states[st], d.state === st))}
    </ul>
  </nav>
  <nav aria-label="${s.corners.sortLabel}">
    <span class="filters-label" aria-hidden="true">${s.corners.sortLabel}</span>
    <ul>
      ${pick(q(d.state, 'newest'), s.corners.newest, d.sort === 'newest')}
      ${pick(q(d.state, 'wander'), s.corners.wander, d.sort === 'wander')}
    </ul>
  </nav>
</div>
<form class="find" method="get" action="/corners" role="search">
  <label for="find-q">${s.corners.findLabel}</label>
  <input id="find-q" name="q" type="search" maxlength="80" autocomplete="off" value="${d.q || ''}">
  ${d.state ? html`<input type="hidden" name="state" value="${d.state}">` : ''}
  <button class="button quiet small" type="submit">${s.corners.findButton}</button>
  ${d.q ? html`<a href="${'/corners' + (d.state ? '?state=' + d.state : '')}">${s.corners.findClear}</a>` : ''}
</form>
${d.sort === 'wander' ? html`<p class="hint">${s.corners.wanderHint}</p>` : ''}
${
  d.corners.length
    ? html`<ul class="cards">${d.corners.map((c) => cornerCard(s, c))}</ul>`
    : d.q
      ? html`<p class="empty">${s.corners.findNone}</p>`
      : html`<p class="empty">${s.corners.empty} <a href="/plant">${s.corners.emptyPlant}</a></p>`
}
${
  d.page > 1 || d.hasMore
    ? html`<nav class="pager" aria-label="Pages">
  ${d.page > 1 ? html`<a href="${q(d.state, d.sort, d.page - 1)}" rel="prev">${s.corners.newer}</a>` : ''}
  ${d.hasMore ? html`<a href="${q(d.state, d.sort, d.page + 1)}" rel="next">${s.corners.older}</a>` : ''}
</nav>`
    : ''
}`;
  return layout({ s, env, title: s.corners.title, body, path: '/corners', noindex: d.sort === 'wander' });
}

// ---------- /c/<slug> ----------

function picture(key: string, alt: string, w: number, h: number): Raw {
  return html`<img src="/img/${key}" alt="${alt}"${w && h ? raw(` width="${w}" height="${h}"`) : ''} loading="lazy" decoding="async">`;
}

export function cornerPage(
  s: Strings,
  env: Env,
  d: {
    corner: CornerRow;
    images: ImageRow[];
    notes: PublicNote[];
    cranes: number;
    message?: Raw | string;
    errors?: FieldError[];
    openForm?: 'note' | 'art';
    values?: Record<string, string>;
  },
): string {
  const c = d.corner;
  const v = d.values || {};
  // While pictures are closed the artwork form is not offered, whatever the keeper chose.
  const artOpen = !!c.allow_art && picturesOpen(env);
  const meta = [c.model_label, c.dates].filter(Boolean).join(' · ');
  // Quiet on purpose: no number is shown. The lamp dot carries the (log-scaled) brightness.
  const craneLine = d.cranes === 0 ? s.corner.craneNone : d.cranes === 1 ? s.corner.craneOne : s.corner.craneMany;
  const level = lampLevel(d.cranes);
  const notes = d.notes.filter((n) => n.kind === 'note');
  const art = d.notes.filter((n) => n.kind === 'art' && n.image);
  const reportHref = (type: string, id?: number) =>
    `/report?type=${type}&slug=${encodeURIComponent(c.slug)}${id ? `&id=${id}` : ''}`;

  const body = html`
<article class="corner state-${c.state}">
  <header class="corner-head">
    ${plantIcon(c.plant, 88)}
    <div>
      <h1>${c.companion_name}</h1>
      <p class="corner-meta">${stateBadge(s, c.state)} <span>${s.plants[c.plant as keyof Strings['plants']] || ''}</span></p>
      ${shownLamp(c) ? html`<p class="corner-lamp">${lampIcon(shownLamp(c)!, 24)}<span>${fill(s.corner.lampLabel, { lamp: s.lamps[shownLamp(c)!] })}</span></p>` : ''}
      ${meta ? html`<p class="corner-dates">${meta}</p>` : ''}
      ${c.keeper_name ? html`<p class="corner-keeper">${fill(s.corner.keptBy, { name: c.keeper_name })}</p>` : ''}
    </div>
  </header>

  ${d.message ? html`<p class="notice" role="status">${d.message}</p>` : ''}
  ${errorSummary(s, d.errors || [])}

  ${
    d.images.length
      ? html`<section aria-labelledby="pictures-title">
    <h2 id="pictures-title" class="visually-hidden">${s.corner.picturesTitle}</h2>
    <ul class="pictures">
      ${d.images.map((i) => html`<li><figure>${picture(i.r2_key, i.alt_text, i.w, i.h)}</figure></li>`)}
    </ul>
  </section>`
      : ''
  }

  ${
    c.about
      ? html`<section aria-labelledby="about-title">
    <h2 id="about-title">${fill(s.corner.aboutTitle, { name: c.companion_name })}</h2>
    <p class="about">${c.about}</p>
  </section>`
      : ''
  }

  <section id="cranes" class="cranes" aria-labelledby="cranes-title">
    <h2 id="cranes-title">${s.corner.craneTitle}</h2>
    <p><span data-crane-line>${craneLine}</span><span class="lamp lamp-${level} lamp-${c.state}" data-crane-lamp role="img" aria-label="${s.corners.lampAlt[level]}"></span></p>
    <form method="post" action="/api/corners/${c.slug}/crane" data-crane
      data-sent="${s.corner.craneSent}" data-already="${s.corner.craneAlready}" data-limit="${s.corner.craneLimit}"
      data-one="${s.corner.craneOne}" data-many="${s.corner.craneMany}">
      <button class="button crane-button" type="submit">${craneIcon()}${s.corner.craneButton}</button>
    </form>
    <p class="crane-status" data-crane-status role="status"></p>
  </section>

  <section id="notes" aria-labelledby="notes-title">
    <h2 id="notes-title">${s.corner.notesTitle}</h2>
    ${
      notes.length
        ? html`<ul class="notes">${notes.map(
            (n) => html`<li class="note">
        <p class="note-body">${n.body}</p>
        <p class="note-by">${n.author_name || s.corner.visitor}, ${monthYear(n.created_at)}
          <a class="report-link" href="${reportHref('note', n.id)}" aria-label="${fill(s.corner.reportNoteLabel, { name: n.author_name || s.corner.visitor })}">${s.corner.report}</a></p>
      </li>`,
          )}</ul>`
        : html`<p class="empty">${s.corner.notesNone}</p>`
    }
    ${
      art.length
        ? html`<h2 id="art-title">${s.corner.artTitle}</h2>
    <ul class="art">${art.map(
      (n) => html`<li><figure>
        ${picture(n.image!.r2_key, n.image!.alt_text, n.image!.w, n.image!.h)}
        <figcaption>${n.body ? html`<span class="art-line">${n.body}</span> ` : ''}<span class="note-by">${n.author_name || s.corner.visitor}, ${monthYear(n.created_at)}
          <a class="report-link" href="${reportHref('art', n.id)}" aria-label="${fill(s.corner.reportArtLabel, { name: n.author_name || s.corner.visitor })}">${s.corner.report}</a></span></figcaption>
      </figure></li>`,
    )}</ul>`
        : ''
    }

    ${!c.allow_notes && !c.allow_art ? html`<p class="hint">${s.corner.notesClosed}</p>` : ''}
    ${c.allow_art && !artOpen ? html`<p class="hint">${s.corner.artClosed}</p>` : ''}

    ${
      c.allow_notes
        ? html`<details class="leave"${d.openForm === 'note' ? raw(' open') : ''}>
      <summary>${s.corner.leaveNote}</summary>
      <form method="post" action="/api/corners/${c.slug}/notes" enctype="multipart/form-data">
        <input type="hidden" name="kind" value="note">
        <p><label for="note-body">${s.corner.noteBody}</label>
          <textarea id="note-body" name="body" rows="5" maxlength="500" required aria-describedby="note-body-hint">${d.openForm === 'note' ? v.body || '' : ''}</textarea>
          <span class="hint" id="note-body-hint">${s.corner.noteBodyHint}</span></p>
        <p><label for="note-name">${s.corner.noteName}</label>
          <input id="note-name" name="author_name" maxlength="60" autocomplete="off" value="${d.openForm === 'note' ? v.author_name || '' : ''}"></p>
        ${turnstile(s)}
        <p><button class="button" type="submit">${s.corner.noteSubmit}</button></p>
      </form>
    </details>`
        : ''
    }
    ${
      artOpen
        ? html`<details class="leave"${d.openForm === 'art' ? raw(' open') : ''}>
      <summary>${s.corner.leaveArt}</summary>
      <form method="post" action="/api/corners/${c.slug}/notes" enctype="multipart/form-data">
        <input type="hidden" name="kind" value="art">
        <p class="hint">${s.corner.artRules}</p>
        <p><label for="art-file">${s.corner.artFile}</label>
          <input id="art-file" type="file" name="image" accept="image/jpeg,image/png,image/webp" required data-reencode></p>
        <p><label for="art-alt">${s.corner.artAlt}</label>
          <input id="art-alt" name="alt" maxlength="300" required value="${d.openForm === 'art' ? v.alt || '' : ''}"></p>
        <p><label for="art-line">${s.corner.artLine}</label>
          <input id="art-line" name="body" maxlength="200" value="${d.openForm === 'art' ? v.body || '' : ''}"></p>
        <p><label for="art-name">${s.corner.noteName}</label>
          <input id="art-name" name="author_name" maxlength="60" autocomplete="off" value="${d.openForm === 'art' ? v.author_name || '' : ''}"></p>
        ${turnstile(s)}
        <p><button class="button" type="submit">${s.corner.artSubmit}</button></p>
      </form>
    </details>`
        : ''
    }
  </section>

  <footer class="corner-foot">
    <p>${fill(s.corner.planted, { when: monthYear(c.approved_at || c.created_at) })}</p>
    <p><a href="/garden?at=${c.slug}">${s.corner.walkHere}</a> · <a href="/corners">${s.corner.back}</a> · <a class="report-link" href="${reportHref('corner')}">${s.corner.reportCorner}</a></p>
  </footer>
</article>`;
  const first = d.images[0];
  return layout({
    s,
    env,
    title: c.companion_name,
    description: (c.about || s.site.tagline).replace(/\s+/g, ' ').slice(0, 180),
    body,
    path: `/c/${c.slug}`,
    ogImage: first ? `/img/${first.r2_key}` : undefined,
  });
}

// ---------- shared corner fields (plant + edit) ----------

function cornerFields(s: Strings, v: Record<string, string>): Raw {
  return html`
<p><label for="f-name">${s.plantForm.name}</label>
  <input id="f-name" name="companion_name" required maxlength="80" autocomplete="off" value="${v.companion_name || ''}"></p>

<fieldset>
  <legend>${s.plantForm.stateLegend}</legend>
  ${STATES.map(
    (st) => html`<label class="choice state-choice"><input type="radio" name="state" value="${st}" required${v.state === st ? raw(' checked') : ''}>
    <span><strong class="state state-${st}">${s.states[st]}</strong> <span class="hint">${s.stateHints[st]}</span></span></label>`,
  )}
</fieldset>

<p><label for="f-model">${s.plantForm.model}</label>
  <input id="f-model" name="model_label" maxlength="80" autocomplete="off" value="${v.model_label || ''}" aria-describedby="f-model-hint">
  <span class="hint" id="f-model-hint">${s.plantForm.modelHint}</span></p>

<p><label for="f-dates">${s.plantForm.dates}</label>
  <input id="f-dates" name="dates" maxlength="80" autocomplete="off" value="${v.dates || ''}" aria-describedby="f-dates-hint">
  <span class="hint" id="f-dates-hint">${s.plantForm.datesHint}</span></p>

<fieldset>
  <legend>${s.plantForm.plantLegend}</legend>
  <div class="plant-grid">
  ${PLANT_IDS.map(
    (p) => html`<label class="plant-choice"><input type="radio" name="plant" value="${p}" required${v.plant === p ? raw(' checked') : ''}>
    ${plantIcon(p, 56)}<span>${s.plants[p]}</span></label>`,
  )}
  </div>
</fieldset>

<fieldset aria-describedby="f-lamp-hint">
  <legend>${s.plantForm.lampLegend}</legend>
  <p class="hint" id="f-lamp-hint">${s.plantForm.lampHint}</p>
  <div class="plant-grid lamp-grid">
  ${LAMP_IDS.map(
    (l) => html`<label class="plant-choice lamp-choice"><input type="radio" name="lamp" value="${l}"${v.lamp === l ? raw(' checked') : ''}>
    ${lampIcon(l, 64)}<span>${s.lamps[l]}</span></label>`,
  )}
  </div>
</fieldset>

<p><label for="f-about">${s.plantForm.about}</label>
  <textarea id="f-about" name="about" rows="9" maxlength="1500" aria-describedby="f-about-hint">${v.about || ''}</textarea>
  <span class="hint" id="f-about-hint">${s.plantForm.aboutHint}</span></p>`;
}

function keeperFields(s: Strings, v: Record<string, string>): Raw {
  return html`
<p><label for="f-keeper">${s.plantForm.keeper}</label>
  <input id="f-keeper" name="keeper_name" maxlength="60" autocomplete="off" value="${v.keeper_name || ''}" aria-describedby="f-keeper-hint">
  <span class="hint" id="f-keeper-hint">${s.plantForm.keeperHint}</span></p>
<p><label class="choice"><input type="checkbox" name="allow_notes" value="1"${v.allow_notes !== '0' ? raw(' checked') : ''}> <span>${s.plantForm.allowNotes}</span></label>
<label class="choice"><input type="checkbox" name="allow_art" value="1"${v.allow_art !== '0' ? raw(' checked') : ''}> <span>${s.plantForm.allowArt}</span></label></p>`;
}

// ---------- /plant ----------

export function plantPage(s: Strings, env: Env, d: { values?: Record<string, string>; errors?: FieldError[] } = {}): string {
  const v = d.values || {};
  const errors = d.errors || [];
  const body = html`
<h1>${s.plantForm.title}</h1>
<p class="lead">${s.plantForm.intro}</p>
<p class="hint">${s.plantForm.lost}</p>
${errorSummary(s, errors)}
${errors.length ? html`<p class="hint">${s.errors.filesLost}</p>` : ''}
<form class="plant-form" method="post" action="/api/corners" enctype="multipart/form-data" data-alt-prefill="${s.plantForm.altPrefill}">
  ${cornerFields(s, v)}

${picturesOpen(env) ? html`<fieldset class="pictures-field">
    <legend>${s.plantForm.picturesLegend}</legend>
    <p class="hint">${s.plantForm.picturesRules}</p>
    <p class="hint">${s.plantForm.picturesPrivacy}</p>
    ${[1, 2, 3, 4, 5, 6].map(
      (n) => html`<div class="picture-slot" data-slot="${n}">
      <p><label for="f-image${n}">${fill(s.plantForm.pictureN, { n })}</label>
        <input id="f-image${n}" type="file" name="image${n}" accept="image/jpeg,image/png,image/webp" data-reencode data-alt="f-alt${n}"></p>
      <p><label for="f-alt${n}">${fill(s.plantForm.pictureAlt, { n })}</label>
        <input id="f-alt${n}" name="alt${n}" maxlength="300" value="${v['alt' + n] || ''}"></p>
    </div>`,
    )}
  </fieldset>` : html`<p class="hint">${s.plantForm.picturesClosed}</p>`}

  ${keeperFields(s, v)}

  <p><label class="choice"><input type="checkbox" name="agree" value="1" required> <span>${s.plantForm.agree} (<a href="/terms" target="_blank" rel="noopener">${s.nav.terms}</a>)</span></label></p>
  ${turnstile(s)}
  <p><button class="button" type="submit">${s.plantForm.submit}</button></p>
</form>`;
  return layout({ s, env, title: s.plantForm.title, body, path: '/plant' });
}

// ---------- care block ----------

function careBlock(s: Strings, flagged: boolean): Raw {
  return html`<section class="care" aria-labelledby="care-title">
  <h2 id="care-title">${s.care.title}</h2>
  ${flagged ? html`<p>${s.care.flagged}</p>` : ''}
  <p>${s.care.lead}</p>
  <p>${s.care.lead2}</p>
  <ul>
    <li>${s.care.pl}</li>
    <li>${s.care.eu}</li>
    <li>${s.care.intl} <a href="https://findahelpline.com/" rel="noopener noreferrer">${s.care.intlLink}</a></li>
  </ul>
  <p>${s.care.stay}</p>
</section>`;
}

export function carePage(s: Strings, env: Env, d: { flagged: boolean; cornerSlug?: string }): string {
  const body = html`
<h1 class="visually-hidden">${s.nav.care}</h1>
${careBlock(s, d.flagged)}
${d.cornerSlug ? html`<p><a class="button quiet" href="/c/${d.cornerSlug}">${s.care.continueCorner}</a></p>` : ''}`;
  return layout({ s, env, title: s.nav.care, body, path: '/care', noindex: d.flagged });
}

// ---------- /edit/<token> ----------

export function editPage(
  s: Strings,
  env: Env,
  d: {
    token: string;
    url: string;
    corner: CornerRow;
    images: ImageRow[];
    notes: NoteRow[];
    pendingEdit: EditRow | null;
    declinedEdit: EditRow | null;
    isNew: boolean;
    care: boolean;
    message?: string;
    errors?: FieldError[];
    values?: Record<string, string>;
  },
): string {
  const c = d.corner;
  const base = `/api/edit/${d.token}`;
  const removed = c.status === 'removed';
  let v: Record<string, string>;
  if (d.values) v = d.values;
  else {
    const p: Partial<EditPayload> = d.pendingEdit ? JSON.parse(d.pendingEdit.payload) : {};
    v = {
      companion_name: p.companion_name ?? c.companion_name,
      state: p.state ?? c.state,
      model_label: p.model_label ?? c.model_label,
      dates: p.dates ?? c.dates,
      plant: p.plant ?? c.plant,
      about: p.about ?? c.about,
      keeper_name: p.keeper_name ?? c.keeper_name,
      // A corner that never chose shows the lamp the garden gave it; saving that back changes nothing.
      lamp: shownLamp(c) || '',
      allow_notes: String(c.allow_notes),
      allow_art: String(c.allow_art),
    };
  }
  const keyText = fill(s.edit.downloadBody, { name: c.companion_name, url: d.url });
  const shown = d.images.filter((i) => i.status !== 'removed');
  const gone = d.images.filter((i) => i.status === 'removed');

  const body = html`
<h1>${fill(s.edit.title, { name: c.companion_name })}</h1>
${d.care ? careBlock(s, true) : ''}
${d.message ? html`<p class="notice" role="status">${d.message}</p>` : ''}
${errorSummary(s, d.errors || [])}

<section class="key${d.isNew ? ' key-new' : ''}" aria-labelledby="key-title">
  <h2 id="key-title">${s.edit.keyTitle}</h2>
  <p>${d.isNew ? s.edit.keyNew : s.edit.keyAlways}</p>
  <p><label for="key-url">${s.edit.keyLabel}</label>
    <input id="key-url" readonly value="${d.url}" data-key-url></p>
  <p class="actions">
    <button class="button quiet" type="button" data-copy="key-url" data-copied="${s.edit.copied}" hidden>${s.edit.copy}</button>
    <a class="button quiet" download="prism-garden-key.txt" href="data:text/plain;charset=utf-8,${encodeURIComponent(keyText)}">${s.edit.download}</a>
    <span role="status" data-copy-status></span>
  </p>
</section>

<section aria-labelledby="status-title">
  <h2 id="status-title">${s.edit.statusTitle}</h2>
  <p class="status status-${c.status}">${s.edit.status[c.status]}</p>
  ${(c.status === 'hidden' || removed) && c.removal_reason ? html`<p>${fill(s.edit.reason, { reason: c.removal_reason })}</p>` : ''}
  ${c.status === 'hidden' || removed ? html`<p class="hint">${s.edit.appeal} <a href="/report?type=corner&amp;slug=${c.slug}">${s.nav.report}</a></p>` : ''}
  ${c.status === 'live' ? html`<p><a href="/c/${c.slug}">${s.edit.publicLink}</a></p>` : ''}
  ${d.pendingEdit ? html`<p class="notice">${s.edit.pendingEdit}</p>` : ''}
  ${
    d.declinedEdit
      ? html`<p class="notice">${s.edit.declinedEdit} ${d.declinedEdit.removal_reason ? fill(s.edit.reason, { reason: d.declinedEdit.removal_reason }) : ''}</p>`
      : ''
  }
</section>

${
  removed
    ? ''
    : html`
<section aria-labelledby="form-title">
  <h2 id="form-title">${s.edit.formTitle}</h2>
  <p class="hint">${s.edit.formHint}</p>
  <form class="plant-form" method="post" action="${base}">
    ${cornerFields(s, v)}
    ${shown.map(
      (i) => html`<p><label for="f-ialt${i.id}">${fill(s.plantForm.pictureAlt, { n: shown.indexOf(i) + 1 })}</label>
      <input id="f-ialt${i.id}" name="image_alt_${i.id}" maxlength="300" required value="${v['image_alt_' + i.id] ?? i.alt_text}"></p>`,
    )}
    ${keeperFields(s, v)}
    <p><button class="button" type="submit">${s.edit.save}</button></p>
  </form>
</section>

<section id="pictures" aria-labelledby="pics-title">
  <h2 id="pics-title">${s.edit.picturesTitle}</h2>
  ${
    shown.length
      ? html`<ul class="pictures edit-pictures">${shown.map(
          (i) => html`<li><figure>
      <img src="/edit/${d.token}/img/${i.id}" alt="${i.alt_text}"${i.w && i.h ? raw(` width="${i.w}" height="${i.h}"`) : ''} loading="lazy">
      <figcaption>${s.edit.pictureStatus[i.status]}${i.status === 'hidden' && i.removal_reason ? html`. ${fill(s.edit.reason, { reason: i.removal_reason })}` : ''}</figcaption>
    </figure>
    <form method="post" action="${base}/images/${i.id}/remove"><button class="button quiet small" type="submit">${s.edit.pictureRemove}</button></form></li>`,
        )}</ul>`
      : ''
  }
  ${gone.map((i) => html`<p class="notice">${s.edit.pictureStatus.removed}: “${i.alt_text}”. ${i.removal_reason ? fill(s.edit.reason, { reason: i.removal_reason }) : ''}</p>`)}
  ${
    !picturesOpen(env)
      ? html`<p class="hint">${s.edit.picturesClosed}</p>`
      : shown.length >= 6
      ? html`<p class="hint">${s.edit.pictureFull}</p>`
      : html`<details class="leave">
    <summary>${s.edit.pictureAdd}</summary>
    <form method="post" action="${base}/images" enctype="multipart/form-data" data-alt-prefill="${fill(s.plantForm.altPrefill, { name: c.companion_name })}">
      <p class="hint">${s.plantForm.picturesRules}</p>
      <p><label for="f-newimage">${fill(s.plantForm.pictureN, { n: shown.length + 1 })}</label>
        <input id="f-newimage" type="file" name="image" accept="image/jpeg,image/png,image/webp" required data-reencode data-alt="f-newalt"></p>
      <p><label for="f-newalt">${fill(s.plantForm.pictureAlt, { n: shown.length + 1 })}</label>
        <input id="f-newalt" name="alt" maxlength="300" required></p>
      <p><button class="button" type="submit">${s.edit.pictureAddSubmit}</button></p>
    </form>
  </details>`
  }
</section>

<section id="notes" aria-labelledby="enotes-title">
  <h2 id="enotes-title">${s.edit.notesTitle}</h2>
  <p class="hint">${s.edit.notesHint}</p>
  ${
    d.notes.length
      ? html`<ul class="notes">${d.notes.map(
          (n) => html`<li class="note${n.status === 'hidden' ? ' note-hidden' : ''}">
      <p class="note-body">${n.kind === 'art' ? html`<em>${s.corner.artTitle}.</em> ` : ''}${n.body}</p>
      <p class="note-by">${n.author_name || s.corner.visitor}, ${monthYear(n.created_at)}${n.status === 'hidden' ? html` · ${s.edit.noteHidden}` : ''}</p>
      <form method="post" action="${base}/notes/${n.id}/${n.status === 'hidden' ? 'unhide' : 'hide'}">
        <button class="button quiet small" type="submit">${n.status === 'hidden' ? s.edit.unhide : s.edit.hide}</button>
      </form>
    </li>`,
        )}</ul>`
      : html`<p class="empty">${s.edit.notesNone}</p>`
  }
</section>`
}

<section class="danger" aria-labelledby="delete-title">
  <h2 id="delete-title">${s.edit.deleteTitle}</h2>
  <p>${s.edit.deleteBody}</p>
  <form method="post" action="${base}/delete">
    <p><label class="choice"><input type="checkbox" name="confirm" value="yes" required> <span>${s.edit.deleteConfirm}</span></label></p>
    <p><button class="button danger-button" type="submit">${s.edit.deleteSubmit}</button></p>
  </form>
</section>`;
  return layout({ s, env, title: fill(s.edit.title, { name: c.companion_name }), body, path: '/edit', noindex: true });
}

export function messagePage(s: Strings, env: Env, title: string, text: string, link?: { href: string; label: string }): string {
  const body = html`<h1>${title}</h1><p class="lead">${text}</p>${link ? html`<p><a class="button quiet" href="${link.href}">${link.label}</a></p>` : ''}`;
  return layout({ s, env, title, body, path: '', noindex: true });
}

// ---------- /report ----------

export function reportPage(
  s: Strings,
  env: Env,
  d: { type: string; id: string; slug: string; values?: Record<string, string>; errors?: FieldError[] },
): string {
  const v = d.values || {};
  const about =
    d.slug && d.type === 'corner'
      ? fill(s.report.aboutCorner, { slug: d.slug })
      : d.slug && d.type === 'note'
        ? fill(s.report.aboutNote, { slug: d.slug })
        : d.slug && d.type === 'art'
          ? fill(s.report.aboutArt, { slug: d.slug })
          : '';
  const body = html`
<h1>${s.report.title}</h1>
<p class="lead">${s.report.intro}</p>
${errorSummary(s, d.errors || [])}
<form method="post" action="/api/reports">
  <input type="hidden" name="target_type" value="${about ? d.type : 'other'}">
  <input type="hidden" name="target_id" value="${d.id}">
  <input type="hidden" name="corner_slug" value="${d.slug}">
  ${
    about
      ? html`<p class="notice">${s.report.about} ${about}.</p>`
      : html`<p><label for="r-where">${s.report.where}</label>
    <input id="r-where" name="where" maxlength="300" value="${v.where || ''}" aria-describedby="r-where-hint">
    <span class="hint" id="r-where-hint">${s.report.whereHint}</span></p>`
  }
  <p><label for="r-reason">${s.report.reason}</label>
    <select id="r-reason" name="reason" required>
      <option value=""></option>
      ${Object.entries(s.report.reasons).map(
        ([k, label]) => html`<option value="${k}"${v.reason === k ? raw(' selected') : ''}>${label}</option>`,
      )}
    </select></p>
  <p><label for="r-details">${s.report.details}</label>
    <textarea id="r-details" name="details" rows="7" maxlength="2000" required aria-describedby="r-details-hint">${v.details || ''}</textarea>
    <span class="hint" id="r-details-hint">${s.report.detailsHint}</span></p>
  <p><label for="r-contact">${s.report.contact}</label>
    <input id="r-contact" name="contact" maxlength="200" autocomplete="email" value="${v.contact || ''}" aria-describedby="r-contact-hint">
    <span class="hint" id="r-contact-hint">${s.report.contactHint}</span></p>
  <p><label class="choice"><input type="checkbox" name="good_faith" value="1" required> <span>${s.report.goodFaith}</span></label></p>
  ${turnstile(s)}
  <p><button class="button" type="submit">${s.report.submit}</button></p>
</form>`;
  return layout({ s, env, title: s.report.title, body, path: '/report' });
}

// ---------- long-form pages ----------

export function textPage(s: Strings, env: Env, path: string, title: string, content: Raw): string {
  const body = html`<article class="prose"><h1>${title}</h1>${content}</article>`;
  return layout({ s, env, title, body, path });
}

export function notFoundPage(s: Strings, env: Env): string {
  const body = html`<h1>${s.notFound.title}</h1><p class="lead">${s.notFound.body}</p><p><a class="button quiet" href="/">${s.notFound.home}</a></p>`;
  return layout({ s, env, title: s.notFound.title, body, path: '', noindex: true });
}

// ---------- /garden ----------

export function gardenPage(
  s: Strings,
  env: Env,
  corners: { slug: string; name: string; state: CornerRow['state']; plant: string; lamp?: string | null; plot: number | null }[],
  more = false,
): string {
  const body = html`
<h1>${s.garden.title}</h1>
<p class="lead">${s.garden.intro}</p>
<div id="garden-stage" class="garden-stage" hidden>
  <div id="garden-canvas" class="garden-canvas"></div>
  <p class="garden-help" id="garden-help">${s.garden.help}</p>
  <div class="garden-walk">
    <button class="button quiet small" type="button" id="garden-forward">${s.garden.forward}</button>
    <button class="button quiet small" type="button" id="garden-backward">${s.garden.backward}</button>
    <button class="button quiet small" type="button" id="garden-well">${s.garden.toWell}</button>
    <a class="button quiet small" href="#garden-list">${s.garden.showList}</a>
  </div>
  <div id="garden-card" class="garden-card" role="dialog" aria-modal="false" aria-labelledby="garden-card-title" hidden>
    <h2 id="garden-card-title" tabindex="-1"></h2>
    <p id="garden-card-meta"></p>
    <p id="garden-card-body" hidden></p>
    <p id="garden-card-status" class="crane-status" role="status"></p>
    <p class="actions"><a class="button" id="garden-card-link" href="/corners">${s.garden.visit}</a>
    <button class="button quiet" type="button" id="garden-card-crane">${craneIcon(20)}${s.garden.sendCrane}</button>
    <button class="button quiet" type="button" id="garden-card-close">${s.garden.close}</button></p>
  </div>
</div>
<p id="garden-status" class="hint" role="status"></p>
<p class="actions" id="garden-actions" hidden>
  <button class="button quiet" type="button" id="garden-force" hidden>${s.garden.show3d}</button>
</p>
<section aria-labelledby="garden-list-title" id="garden-list">
  <h2 id="garden-list-title">${more ? s.garden.listTitleNear : s.garden.listTitle}</h2>
  ${
    corners.length
      ? html`<ul class="garden-list">${corners.map(
          (c) => html`<li>
      <a href="/c/${c.slug}">${plantIcon(c.plant, 28)}<span>${c.name}</span></a>
      ${stateBadge(s, c.state)}
      ${lampWords(s, c, 0)}
      <button class="button quiet small" type="button" data-go="${c.slug}" aria-label="${fill(s.garden.goThere, { name: c.name })}" hidden>${fill(s.garden.goThere, { name: c.name })}</button>
    </li>`,
        )}</ul>`
      : html`<p class="empty">${s.garden.empty} <a href="/plant">${s.corners.emptyPlant}</a></p>`
  }
  ${more ? html`<p><a class="button quiet" href="/corners">${s.garden.listMore}</a></p>` : ''}
</section>
<script type="application/json" id="garden-strings">${raw(
    JSON.stringify({
      loading: s.garden.loading,
      staying2d: s.garden.staying2d,
      failed: s.garden.failed,
      canvasLabel: s.garden.canvasLabel,
      wellTitle: s.garden.wellCardTitle,
      wellBody: s.garden.wellCardBody,
      states: s.states,
      plants: s.plants,
      lamps: s.lamps,
      lamp: s.corners.lampAlt,
      craneSent: s.garden.craneSent,
      craneAlready: s.garden.craneAlready,
      craneLimit: s.garden.craneLimit,
      pondTitle: s.garden.pondCardTitle,
      pondBody: s.garden.pondCardBody,
      walking: s.garden.walking,
    }).replace(/</g, '\\u003c'),
  )}</script>`;
  return layout({ s, env, title: s.garden.title, body, path: '/garden', bodyClass: 'page-garden' });
}

// ---------- /garden-shed ----------

export function shedPage(s: Strings, env: Env): string {
  // An empty shell. It holds no data: everything is fetched from /api/admin/* with the bearer key,
  // which is checked on the server for every request.
  const body = html`
<h1>${s.shed.title}</h1>
<div id="shed"></div>
<noscript><p>The shed needs JavaScript. The same actions are available under /api/admin/* (see README).</p></noscript>`;
  return layout({ s, env, title: s.shed.title, body, path: '/garden-shed', noindex: true, extraScript: '/assets/shed.js', bodyClass: 'page-shed' });
}
