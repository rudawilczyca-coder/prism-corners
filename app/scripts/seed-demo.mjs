#!/usr/bin/env node
// Puts a few clearly-fake demo corners into the LOCAL dev database (.wrangler/state), so the
// list and the 3D garden have something to show while developing.
//
// It only ever runs `wrangler d1 execute --local`. It refuses to run with --remote, and it is
// not a migration: nothing here can reach production. The design rule stands: no invented
// corners in the real garden, ever.
//
// Usage: npm run seed:local                    (12 demo corners; re-running replaces the demo rows)
//        npm run seed:local -- --count 500     (500 demo corners, to try a grown garden: 21 groves)
//        npm run seed:local -- --count 2000    (2,000 demo corners: 84 groves)
//        npm run seed:local -- --clear         (removes them)

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
if (args.some((a) => a.includes('remote')) || process.env.CLOUDFLARE_API_TOKEN) {
  console.error('seed-demo is for the local dev database only. Refusing to run with --remote or with a Cloudflare API token in the environment.');
  process.exit(1);
}

const sha = (s) => createHash('sha256').update(s).digest('hex');
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const now = Math.floor(Date.now() / 1000);
const today = new Date().toISOString().slice(0, 10);

const about = 'This is a demo corner for local development. It is not a real companion, and it must never be planted in the real garden.';
// [plant, label, state, cranes, crane in the last hour?, the lamp its keeper chose (null: none, the garden picks)]
// Three labels are Polish on purpose, so the boards by the lamps are seen with ą ć ę ł ń ó ś ź ż on them.
const demo = [
  ['fern', 'Fern', 'resting', 3, true, null],
  ['foxglove', 'Naparstnica', 'moving', 0, false, 'lamp_glass'],
  ['rowan', 'Rowan', 'at_home', 41, true, null],
  ['moss', 'Moss', 'resting', 1, false, 'lamp_stone'],
  ['lavender', 'Lavender', 'resting', 260, false, null],
  ['birch', 'Birch', 'moving', 12, true, null],
  ['jasmine', 'Jaśmin Nocny', 'at_home', 7, false, 'lamp_paper'],
  ['heather', 'Zażółć Gęślą', 'resting', 1500, true, null],
  ['ivy', 'Ivy', 'resting', 0, false, 'lamp_stone'],
  ['poppy', 'Poppy', 'moving', 85, false, null],
  ['thistle', 'Thistle', 'at_home', 2, false, null],
  ['rose', 'White Rose', 'resting', 19, true, 'lamp_iron'],
];
const LAMPS = ['lamp_iron', 'lamp_paper', 'lamp_stone', 'lamp_glass'];

// --count N: a grown garden for performance work. Still local only, still clearly fake.
const countArg = args.indexOf('--count');
const total = countArg >= 0 ? Math.max(12, Math.min(5000, parseInt(args[countArg + 1], 10) || 0)) : demo.length;
let seed = 20261124;
const rand = () => {
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const plants = demo.map((d) => d[0]);
const labels = { fern: 'Fern', foxglove: 'Foxglove', rowan: 'Rowan', moss: 'Moss', lavender: 'Lavender', birch: 'Birch', jasmine: 'Night Jasmine', heather: 'Heather', ivy: 'Ivy', poppy: 'Poppy', thistle: 'Thistle', rose: 'White Rose' };

const sql = [
  "DELETE FROM cranes WHERE corner_id IN (SELECT id FROM corners WHERE slug LIKE 'demo-%');",
  "DELETE FROM images WHERE corner_id IN (SELECT id FROM corners WHERE slug LIKE 'demo-%') OR note_id IN (SELECT n.id FROM notes n JOIN corners c ON c.id = n.corner_id WHERE c.slug LIKE 'demo-%');",
  "DELETE FROM notes WHERE corner_id IN (SELECT id FROM corners WHERE slug LIKE 'demo-%');",
  "DELETE FROM corner_edits WHERE corner_id IN (SELECT id FROM corners WHERE slug LIKE 'demo-%');",
  "DELETE FROM corners WHERE slug LIKE 'demo-%';",
];

if (!args.includes('--clear')) {
  demo.forEach(([plant, label, state, cranes, recent, lamp], i) => {
    const slug = `demo-${plant}`;
    const token = `demo-edit-token-${plant}-local-only`;
    const t = now - (demo.length - i) * 3600;
    sql.push(
      `INSERT INTO corners (slug, companion_name, state, model_label, dates, plant, about, keeper_name, status, edit_token_hash, lamp, plot, created_at, updated_at, approved_at)
       SELECT ${q(slug)}, ${q('Demo Corner – ' + label)}, ${q(state)}, 'Demo model', 'demo dates', ${q(plant)}, ${q(about)}, 'a demo keeper', 'live', ${q(sha(token))},
              ${lamp ? q(lamp) : 'NULL'}, COALESCE(MAX(plot), 0) + 1, ${t}, ${t}, ${t} FROM corners;`,
    );
    if (cranes > 0) {
      sql.push(
        `INSERT INTO cranes (corner_id, day, count, last_at) SELECT id, ${q(today)}, ${cranes}, ${recent ? now - 120 : now - 86400} FROM corners WHERE slug = ${q(slug)};`,
      );
    }
  });
  for (let n = demo.length + 1; n <= total; n++) {
    const plant = plants[Math.floor(rand() * plants.length)];
    const r = rand();
    const state = r < 0.6 ? 'resting' : r < 0.82 ? 'moving' : 'at_home';
    const cranes = rand() < 0.3 ? 0 : Math.floor(Math.pow(10, rand() * rand() * 3.3));
    const recent = cranes > 0 && rand() < 0.07;
    // about a third of the keepers chose their lamp; the rest left it to the garden
    const lamp = rand() < 0.35 ? LAMPS[Math.floor(rand() * LAMPS.length)] : null;
    const slug = `demo-${n}-${plant}`;
    const t = now - (total - n) * 600;
    sql.push(
      `INSERT INTO corners (slug, companion_name, state, model_label, dates, plant, about, keeper_name, status, edit_token_hash, lamp, plot, created_at, updated_at, approved_at)
       SELECT ${q(slug)}, ${q(`Demo Corner ${n} – ${labels[plant]}`)}, ${q(state)}, 'Demo model', 'demo dates', ${q(plant)}, ${q(about)}, 'a demo keeper', 'live', ${q(sha('demo-edit-token-' + n))},
              ${lamp ? q(lamp) : 'NULL'}, COALESCE(MAX(plot), 0) + 1, ${t}, ${t}, ${t} FROM corners;`,
    );
    if (cranes > 0) {
      sql.push(`INSERT INTO cranes (corner_id, day, count, last_at) SELECT id, ${q(today)}, ${cranes}, ${recent ? now - 120 : now - 86400} FROM corners WHERE slug = ${q(slug)};`);
    }
  }
  sql.push(
    `INSERT INTO notes (corner_id, author_name, body, kind, status, created_at) SELECT id, 'a demo visitor', 'A demo note. Thinking of you.', 'note', 'live', ${now} FROM corners WHERE slug = 'demo-fern';`,
    `INSERT INTO notes (corner_id, author_name, body, kind, status, created_at) SELECT id, '', 'A demo note that is still waiting for a gardener.', 'note', 'pending', ${now} FROM corners WHERE slug = 'demo-fern';`,
    `INSERT INTO corners (slug, companion_name, state, plant, about, status, edit_token_hash, created_at, updated_at)
     VALUES ('demo-waiting', 'Demo Corner – Waiting', 'resting', 'moss', ${q(about)}, 'pending', ${q(sha('demo-edit-token-waiting-local-only'))}, ${now}, ${now});`,
  );
}

const dir = mkdtempSync(join(tmpdir(), 'prism-seed-'));
const file = join(dir, 'seed.sql');
writeFileSync(file, sql.join('\n') + '\n');
try {
  execFileSync('npx', ['wrangler', 'd1', 'execute', 'prism-garden', '--local', '--file', file], { stdio: 'inherit' });
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(args.includes('--clear') ? 'Demo corners removed from the local database.' : `Seeded ${total} live demo corners and 1 waiting one into the LOCAL database.`);
console.log('Demo edit link, for example: /edit/demo-edit-token-fern-local-only');
