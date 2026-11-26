// Progressive enhancement for the plain site. Nothing here is needed to read the garden.
//  - loads the Turnstile spam check only where a form needs it (and only when that form is opened)
//  - re-encodes pictures in the browser before upload (max 1600 px, WebP or JPEG): strips EXIF/GPS
//  - sends paper cranes without a page reload
//  - copy button for the private edit link
//  - starts the 3D garden on /garden, if WebGL is there and motion is welcome

const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel);
const $$ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => [...root.querySelectorAll<T>(sel)];

// ---------- Turnstile, loaded lazily ----------

let turnstileLoading: Promise<void> | null = null;
function loadTurnstile(): Promise<void> {
  if (!turnstileLoading) {
    turnstileLoading = new Promise((resolve, reject) => {
      const el = document.createElement('script');
      el.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      el.async = true;
      el.onload = () => resolve();
      el.onerror = () => reject(new Error('turnstile'));
      document.head.append(el);
    });
  }
  return turnstileLoading;
}

function mountTurnstile(slot: HTMLElement): void {
  if (slot.dataset.mounted) return;
  slot.dataset.mounted = '1';
  const sitekey = document.body.dataset.sitekey;
  if (!sitekey) return;
  loadTurnstile()
    .then(() => (window as any).turnstile.render(slot, { sitekey, theme: 'dark' }))
    .catch(() => delete slot.dataset.mounted);
}

for (const slot of $$('[data-turnstile]')) {
  const details = slot.closest('details');
  if (!details || details.open) mountTurnstile(slot);
  else details.addEventListener('toggle', () => details.open && mountTurnstile(slot));
}

// ---------- pictures: re-encode before upload ----------

const MAX_SIDE = 1600;

async function decode(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if ('createImageBitmap' in window) {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      /* fall through to <img> */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

const toBlob = (c: HTMLCanvasElement, type: string, q: number) => new Promise<Blob | null>((res) => c.toBlob(res, type, q));

/** Draws the picture onto a canvas and saves it again. What comes out has no EXIF, no GPS, no camera data. */
async function reencode(file: File): Promise<File> {
  const src = await decode(file);
  const w = 'naturalWidth' in src ? src.naturalWidth : src.width;
  const h = 'naturalHeight' in src ? src.naturalHeight : src.height;
  if (!w || !h) throw new Error('empty image');
  const scale = Math.min(1, MAX_SIDE / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no canvas');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
  if ('close' in src) src.close();
  let blob = await toBlob(canvas, 'image/webp', 0.86);
  let ext = 'webp';
  if (!blob || blob.type !== 'image/webp') {
    // No WebP encoder here (older Safari): JPEG on a white ground.
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    blob = await toBlob(canvas, 'image/jpeg', 0.88);
    ext = 'jpg';
  }
  if (!blob) throw new Error('encode failed');
  return new File([blob], `picture.${ext}`, { type: blob.type });
}

function showPreview(input: HTMLInputElement, file: File | null): void {
  let box = input.parentElement?.nextElementSibling as HTMLElement | null;
  if (!box || !box.classList.contains('preview')) {
    box = document.createElement('p');
    box.className = 'preview';
    input.parentElement?.after(box);
  }
  const old = box.querySelector('img');
  if (old) URL.revokeObjectURL(old.src);
  box.textContent = '';
  if (!file) {
    box.remove();
    return;
  }
  const img = document.createElement('img');
  img.alt = '';
  img.src = URL.createObjectURL(file);
  box.append(img, `${Math.max(1, Math.round(file.size / 1024))} KB`);
}

for (const input of $$<HTMLInputElement>('input[type=file][data-reencode]')) {
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    if (!file) return showPreview(input, null);
    const form = input.form;
    const submit = form ? $<HTMLButtonElement>('button[type=submit]', form) : null;
    if (submit) submit.disabled = true;
    try {
      const out = await reencode(file);
      const dt = new DataTransfer();
      dt.items.add(out);
      input.files = dt.files;
      showPreview(input, out);
    } catch {
      // Could not read it as a picture here. Leave the original; the server checks type and size
      // again and strips metadata itself.
      showPreview(input, null);
    } finally {
      if (submit) submit.disabled = false;
    }
    // Prefill the description, as the design asks: "A picture of {name}".
    const alt = input.dataset.alt ? (document.getElementById(input.dataset.alt) as HTMLInputElement | null) : null;
    const template = form?.dataset.altPrefill;
    if (alt && !alt.value && template) {
      const name = (form?.elements.namedItem('companion_name') as HTMLInputElement | null)?.value.trim();
      alt.value = template.replace('{name}', name || '…');
    }
    if (alt) alt.required = true;
    revealSlots();
  });
}

// On the planting form, show one empty picture slot at a time.
function revealSlots(): void {
  const slots = $$('.picture-slot');
  let emptyShown = false;
  for (const slot of slots) {
    const input = $<HTMLInputElement>('input[type=file]', slot);
    const alt = $<HTMLInputElement>('input:not([type=file])', slot);
    const filled = !!input?.files?.length || !!alt?.value;
    slot.hidden = !filled && emptyShown;
    if (!filled) emptyShown = true;
  }
}
revealSlots();

// ---------- cranes ----------

for (const form of $$<HTMLFormElement>('form[data-crane]')) {
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const button = $<HTMLButtonElement>('button', form);
    const line = $('[data-crane-line]');
    const status = $('[data-crane-status]');
    if (button) button.disabled = true;
    try {
      const res = await fetch(form.action, { method: 'POST', headers: { accept: 'application/json' } });
      const data = (await res.json()) as { ok: boolean; error?: string; cranes?: number };
      const d = form.dataset;
      const text = data.ok ? d.sent : data.error === 'already_sent_today' ? d.already : d.limit;
      if (data.ok && typeof data.cranes === 'number') {
        // No number is shown; the lamp dot warms a step when the (log-scaled) level changes.
        if (line) line.textContent = (data.cranes === 1 ? d.one : d.many) || '';
        const lamp = $('[data-crane-lamp]');
        if (lamp) {
          const level = Math.min(4, 1 + Math.floor(Math.log10(data.cranes)));
          for (let i = 0; i <= 4; i++) lamp.classList.toggle(`lamp-${i}`, i === level);
        }
        $('.crane-icon', form)?.classList.add('flown');
      }
      if (status && text) status.textContent = text;
    } catch {
      form.submit(); // fall back to the plain form post
    } finally {
      if (button) button.disabled = false;
    }
  });
}

// ---------- the private link ----------

for (const button of $$<HTMLButtonElement>('[data-copy]')) {
  if (!navigator.clipboard) continue;
  button.hidden = false;
  button.addEventListener('click', async () => {
    const input = document.getElementById(button.dataset.copy || '') as HTMLInputElement | null;
    if (!input) return;
    try {
      await navigator.clipboard.writeText(input.value);
      const status = $('[data-copy-status]');
      if (status) status.textContent = button.dataset.copied || '';
    } catch {
      input.select();
    }
  });
}
$<HTMLInputElement>('[data-key-url]')?.addEventListener('focus', (e) => (e.target as HTMLInputElement).select());

// Bring the error summary into view for keyboard and screen-reader users.
$('#errors')?.focus();

// ---------- the 3D garden (only on /garden) ----------

const stage = $('#garden-stage');
if (stage) {
  const status = $('#garden-status')!;
  const strings = JSON.parse($('#garden-strings')?.textContent || '{}');
  const params = new URLSearchParams(location.search);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hasWebGL = (() => {
    try {
      const c = document.createElement('canvas');
      return !!(c.getContext('webgl2') || c.getContext('webgl'));
    } catch {
      return false;
    }
  })();

  const start = async (reducedMotion: boolean) => {
    status.textContent = strings.loading;
    try {
      const { mountGarden } = await import('./garden');
      stage.hidden = false; // the canvas needs a size before the first picture
      const garden = await mountGarden({ stage, strings, reducedMotion, at: params.get('at'), quality: params.get('q') });
      status.textContent = '';
      for (const b of $$<HTMLButtonElement>('[data-go]')) {
        b.hidden = false;
        b.addEventListener('click', () => {
          stage.scrollIntoView({ block: 'center', behavior: reducedMotion ? 'auto' : 'smooth' });
          garden.goTo(b.dataset.go!, true);
        });
      }
    } catch (e) {
      console.error(e);
      stage.hidden = true;
      status.textContent = strings.failed;
    }
  };

  if (!hasWebGL) status.textContent = strings.staying2d;
  else if (reduced && !params.has('3d')) {
    status.textContent = strings.staying2d;
    const force = $<HTMLButtonElement>('#garden-force');
    if (force) {
      $('#garden-actions')!.hidden = false;
      force.hidden = false;
      force.addEventListener('click', () => {
        $('#garden-actions')!.hidden = true;
        void start(true);
      });
    }
  } else void start(reduced);
}

export {};
