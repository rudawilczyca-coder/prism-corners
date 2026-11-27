import { beforeEach, describe, expect, it, vi } from 'vitest';
import { env as workerEnv } from 'cloudflare:workers';
import { LAMP_IDS, hash01, isLamp, lampFor, lampOf, packLamp, unpackLamp } from '../src/shared/layout';
import { act, cornerFields, env, form, get, mockTurnstile, plant, plantLive, post } from './helpers';

// Round 4: keepers choose their lamp. The column (a new migration), the allow-list, the edit link,
// and the fallback that keeps every older corner exactly as it was.

beforeEach(() => {
  vi.restoreAllMocks();
  mockTurnstile();
});

const lampRow = async (id: number): Promise<{ lamp: string | null; plot: number | null }> =>
  (await env.DB.prepare('SELECT lamp, plot FROM corners WHERE id = ?').bind(id).first<{ lamp: string | null; plot: number | null }>())!;

describe('the lamp column (migration 0002)', () => {
  it('is added by a new migration, nullable, and leaves the first migration alone', async () => {
    const migrations = (workerEnv as any).TEST_MIGRATIONS as { name: string; queries: string[] }[];
    expect(migrations.map((m) => m.name).slice(0, 2)).toEqual(['0001_init.sql', '0002_corner_lamp.sql']);
    expect(migrations[0].queries.join('\n')).not.toMatch(/^\s*lamp\s+TEXT|ADD COLUMN/im); // 0001 is as it was: the column lives in 0002 only
    expect(migrations[1].queries.join('\n')).toMatch(/ALTER TABLE corners ADD COLUMN lamp TEXT/);

    const { results } = await env.DB.prepare('PRAGMA table_info(corners)').all<any>();
    const col = results.find((c) => c.name === 'lamp');
    expect(col).toBeTruthy();
    expect(col.type).toBe('TEXT');
    expect(col.notnull).toBe(0);
    expect(col.dflt_value).toBeNull();
  });

  it('reads as NULL for a corner written the way corners were written before it existed', async () => {
    await env.DB.prepare(
      `INSERT INTO corners (slug, companion_name, state, plant, status, edit_token_hash, plot, created_at, updated_at, approved_at)
       VALUES ('old-style-corner', 'Old Style Lantern', 'resting', 'moss', 'live', 'hash-old-style', 9001, 1, 1, 1)`,
    ).run();
    const row = await env.DB.prepare("SELECT id, lamp FROM corners WHERE slug = 'old-style-corner'").first<any>();
    expect(row.lamp).toBeNull();
    // … and it stands in the garden with the lamp its plot always gave it.
    const grove = (await (await get(`/api/groves/${Math.floor(9000 / 24)}`)).json()) as any;
    const mine = grove.corners.find((c: any) => c.slug === 'old-style-corner');
    expect(mine).toBeTruthy();
    expect('lamp' in mine).toBe(false); // no choice, nothing sent: the garden works it out from the plot
    const api = (await (await get('/api/corners/old-style-corner')).json()) as any;
    expect(api.corner.lamp).toBe(lampOf(9001));
    expect(api.corner.lamp_chosen).toBe(false);
    await env.DB.prepare('DELETE FROM corners WHERE id = ?').bind(row.id).run();
  });
});

describe('choosing a lamp when planting', () => {
  it('offers the four lamps as labelled radio buttons, each with its name in words', async () => {
    const html = await (await get('/plant')).text();
    expect(html).toContain('<legend>Choose their lamp</legend>');
    for (const [id, name] of [['lamp_iron', 'Iron lantern'], ['lamp_paper', 'Paper lantern'], ['lamp_stone', 'Stone lantern'], ['lamp_glass', 'Glass lamp']]) {
      // the radio sits inside its <label>, next to a drawing that is hidden from screen readers, and the name as text
      const m = new RegExp(`<label class="plant-choice lamp-choice"><input type="radio" name="lamp" value="${id}">[\\s\\S]*?<svg class="lamp-icon"[^>]*aria-hidden="true"[\\s\\S]*?</svg><span>${name}</span></label>`).exec(html);
      expect(m, `${id} is in the picker`).toBeTruthy();
    }
    expect((html.match(/name="lamp"/g) || []).length).toBe(4);
    expect(html).not.toMatch(/name="lamp"[^>]*checked/); // nothing is chosen for the keeper
  });

  it('stores the lamp the keeper chose, and NULL when they chose none', async () => {
    const chosen = await plant({ companion_name: 'Lamp Chooser One', lamp: 'lamp_stone' });
    expect((await lampRow(chosen.id)).lamp).toBe('lamp_stone');
    const none = await plant({ companion_name: 'Lamp Chooser Two' });
    expect((await lampRow(none.id)).lamp).toBeNull();
    const empty = await plant({ companion_name: 'Lamp Chooser Three', lamp: '' });
    expect((await lampRow(empty.id)).lamp).toBeNull();
  });

  it('accepts only the four lamps: anything else is refused and nothing is stored', async () => {
    for (const bad of ['lamp_neon', 'LAMP_IRON', 'iron', 'lamp_iron ', "lamp_iron'; DROP TABLE corners;--", '<script>', '0', 'null']) {
      const name = `Bad Lamp ${bad.length}-${bad.charCodeAt(0)}`;
      const res = await post('/api/corners', form(cornerFields({ companion_name: name, lamp: bad })));
      expect(res.status, `lamp=${bad}`).toBe(422);
      const data = (await res.json()) as any;
      expect(data.errors.map((e: any) => e.field)).toContain('lamp');
      expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM corners WHERE companion_name = ?').bind(name).first<any>()).n).toBe(0);
    }
    // a browser form post gets the form back, with the reason and their other answers kept
    const page = await post('/api/corners', form(cornerFields({ companion_name: 'Bad Lamp Html', lamp: 'lamp_neon' })), { headers: { accept: 'text/html' } });
    expect(page.status).toBe(422);
    const html = await page.text();
    expect(html).toContain('Please choose one of the four lamps, or none.');
    expect(html).toContain('value="Bad Lamp Html"');
  });

  it('shows the chosen lamp in the garden, on the corner page and in the lists, in words', async () => {
    const p = await plantLive({ companion_name: 'Glass Lamp Keeper 7731', lamp: 'lamp_glass' });
    const { plot } = await lampRow(p.id);
    const grove = (await (await get(`/api/groves/${Math.floor((plot! - 1) / 24)}`)).json()) as any;
    expect(grove.corners.find((c: any) => c.slug === p.slug).lamp).toBe('lamp_glass');
    expect((await (await get('/api/garden')).json() as any).corners.find((c: any) => c.slug === p.slug).lamp).toBe('lamp_glass');

    const page = await (await get(`/c/${p.slug}`)).text();
    expect(page).toContain('Lamp: Glass lamp');
    const list = await (await get('/corners?q=Glass+Lamp+Keeper+7731')).text();
    expect(list).toMatch(/Glass Lamp Keeper 7731[\s\S]*<span class="lamp-words">[\s\S]*?Glass lamp<\/span>/);
    const api = (await (await get(`/api/corners/${p.slug}`)).json()) as any;
    expect(api.corner.lamp).toBe('lamp_glass');
    expect(api.corner.lamp_chosen).toBe(true);

    // the far view gets it too: one character per slot, '-' where nobody chose
    const summary = (await (await get('/api/groves')).json()) as any;
    const g = Math.floor((plot! - 1) / 24);
    expect(summary.lamps[g][(plot! - 1) % 24]).toBe(packLamp('lamp_glass'));
    expect(summary.lamps.join('')).toMatch(/^[-a-d]+$/);
  });
});

describe('the lamp and the edit link', () => {
  it('lets the keeper change the lamp, at once, without a gardener (it is a setting, like notes on or off)', async () => {
    const p = await plantLive({ companion_name: 'Lamp Changer 5512', lamp: 'lamp_iron' });
    const res = await post(`/api/edit/${p.token}`, form(cornerFields({ companion_name: 'Lamp Changer 5512', lamp: 'lamp_paper' })));
    expect(res.status).toBe(200);
    expect(((await res.json()) as any).result).toBe('settings');
    expect((await lampRow(p.id)).lamp).toBe('lamp_paper');
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM corner_edits WHERE corner_id = ?').bind(p.id).first<any>()).n).toBe(0);
    expect(await (await get(`/c/${p.slug}`)).text()).toContain('Lamp: Paper lantern');

    const edit = (await (await get(`/api/edit/${p.token}`)).json()) as any;
    expect(edit.corner.lamp).toBe('lamp_paper');
    expect(edit.corner.lamp_shown).toBe('lamp_paper');
    // the edit page comes back with their lamp ticked
    expect(await (await get(`/edit/${p.token}`)).text()).toMatch(/name="lamp" value="lamp_paper" checked/);
  });

  it('changes the lamp together with words that still wait for a gardener', async () => {
    const p = await plantLive({ companion_name: 'Lamp And Words 2290', lamp: 'lamp_iron' });
    const res = await post(`/api/edit/${p.token}`, form(cornerFields({ companion_name: 'Lamp And Words 2290', about: 'New words 2290.', lamp: 'lamp_stone' })));
    expect(((await res.json()) as any).result).toBe('saved');
    const row = await env.DB.prepare('SELECT lamp, about FROM corners WHERE id = ?').bind(p.id).first<any>();
    expect(row.lamp).toBe('lamp_stone'); // at once
    expect(row.about).not.toContain('New words 2290.'); // held
    const edits = await env.DB.prepare("SELECT id, payload FROM corner_edits WHERE corner_id = ? AND status = 'pending'").bind(p.id).all<any>();
    expect(edits.results.length).toBe(1);
    expect(edits.results[0].payload).not.toContain('lamp'); // the lamp is not part of what a gardener reads
    expect((await act('edit', edits.results[0].id, 'approve')).status).toBe(200);
    const after = await env.DB.prepare('SELECT lamp, about FROM corners WHERE id = ?').bind(p.id).first<any>();
    expect(after.about).toBe('New words 2290.');
    expect(after.lamp).toBe('lamp_stone'); // approving the words does not disturb it
  });

  it('refuses a lamp that is not on the list, and leaves the corner as it was', async () => {
    const p = await plantLive({ companion_name: 'Lamp Guard 8810', lamp: 'lamp_glass' });
    const res = await post(`/api/edit/${p.token}`, form(cornerFields({ companion_name: 'Lamp Guard 8810', lamp: 'lamp_lava', about: 'Should not land 8810.' })));
    expect(res.status).toBe(422);
    expect(((await res.json()) as any).errors.map((e: any) => e.field)).toContain('lamp');
    const row = await env.DB.prepare('SELECT lamp, about FROM corners WHERE id = ?').bind(p.id).first<any>();
    expect(row.lamp).toBe('lamp_glass');
    expect(row.about).not.toContain('8810');
    // and nobody without the token can change it
    expect((await post('/api/edit/' + 'x'.repeat(32), form(cornerFields({ lamp: 'lamp_iron' })))).status).toBe(404);
  });
});

describe('the fallback: a corner whose keeper chose no lamp', () => {
  it('keeps following its plot number, exactly as before keepers could choose', () => {
    // Frozen: these are the lamps plots 1–12 had in round 3. If this fails, existing corners would change lamps.
    const round3 = ['iron', 'iron', 'paper', 'iron', 'glass', 'glass', 'iron', 'paper', 'iron', 'paper', 'paper', 'paper'];
    for (let plot = 1; plot <= 12; plot++) expect(lampOf(plot)).toBe('lamp_' + round3[plot - 1]);
    const seen = new Set<string>();
    for (let plot = 1; plot <= 2400; plot++) {
      const l = lampOf(plot);
      expect(l).toBe(LAMP_IDS[Math.floor(hash01(plot, 101) * LAMP_IDS.length)]); // the round-3 rule, word for word
      expect(lampOf(plot)).toBe(l);
      expect(lampFor(null, plot)).toBe(l);
      expect(lampFor(undefined, plot)).toBe(l);
      expect(lampFor('', plot)).toBe(l);
      expect(lampFor('lamp_neon', plot)).toBe(l); // a value this build does not know is treated as none
      seen.add(l);
    }
    expect([...seen].sort()).toEqual([...LAMP_IDS].sort());
    for (const id of LAMP_IDS) {
      expect(lampFor(id, 1)).toBe(id);
      expect(isLamp(id)).toBe(true);
      expect(unpackLamp(packLamp(id))).toBe(id);
    }
    expect(isLamp('lamp_neon')).toBe(false);
    expect(isLamp(null)).toBe(false);
    expect(packLamp(null)).toBe('-');
    expect(unpackLamp('-')).toBeNull();
    expect(unpackLamp(undefined)).toBeNull();
    expect(unpackLamp('z')).toBeNull();
  });

  it('is told to the garden as nothing at all, and shown in words as the lamp its plot gives it', async () => {
    const p = await plantLive({ companion_name: 'No Lamp Chosen 4406' });
    const { lamp, plot } = await lampRow(p.id);
    expect(lamp).toBeNull();
    const own = lampOf(plot!);
    const names: Record<string, string> = { lamp_iron: 'Iron lantern', lamp_paper: 'Paper lantern', lamp_stone: 'Stone lantern', lamp_glass: 'Glass lamp' };
    const g = Math.floor((plot! - 1) / 24);
    expect(((await (await get(`/api/groves/${g}`)).json()) as any).corners.find((c: any) => c.slug === p.slug).lamp).toBeUndefined();
    expect(((await (await get('/api/groves')).json()) as any).lamps[g][(plot! - 1) % 24]).toBe('-');
    expect(await (await get(`/c/${p.slug}`)).text()).toContain(`Lamp: ${names[own]}`);
    const api = (await (await get(`/api/corners/${p.slug}`)).json()) as any;
    expect(api.corner.lamp).toBe(own);
    expect(api.corner.lamp_chosen).toBe(false);

    // The edit page ticks the garden's lamp for them. Saving that back is not a choice: the column stays NULL.
    const edit = (await (await get(`/api/edit/${p.token}`)).json()) as any;
    expect(edit.corner.lamp).toBeNull();
    expect(edit.corner.lamp_shown).toBe(own);
    expect(await (await get(`/edit/${p.token}`)).text()).toMatch(new RegExp(`name="lamp" value="${own}" checked`));
    const res = await post(`/api/edit/${p.token}`, form(cornerFields({ companion_name: 'No Lamp Chosen 4406', lamp: own })));
    expect(((await res.json()) as any).result).toBe('settings');
    expect((await lampRow(p.id)).lamp).toBeNull();
    // Choosing a different one is a choice.
    const other = LAMP_IDS.find((l) => l !== own)!;
    await post(`/api/edit/${p.token}`, form(cornerFields({ companion_name: 'No Lamp Chosen 4406', lamp: other })));
    expect((await lampRow(p.id)).lamp).toBe(other);
  });

  it('has nothing to say about a lamp while a corner is still waiting and chose none', async () => {
    const p = await plant({ companion_name: 'Waiting No Lamp 3317' });
    const edit = (await (await get(`/api/edit/${p.token}`)).json()) as any;
    expect(edit.corner.lamp).toBeNull();
    expect(edit.corner.lamp_shown).toBeNull();
    expect(await (await get(`/edit/${p.token}`)).text()).not.toMatch(/name="lamp"[^>]*checked/);
  });
});
