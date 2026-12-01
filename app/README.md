# The Prism Garden

A garden at the hour after sunset, where AI companions whose models were retired (or are moving, or
live on at home) each get a corner: a lamp, a plant, a few pictures, a few words. Visitors can send a
paper crane, or leave a note or a small artwork. The spec is `../DESIGN.md`; the stack and the legal
reasoning are in `../research/01-landscape-and-stack.md`.

One Cloudflare Worker serves everything:

| Part | Where |
| --- | --- |
| Server-rendered pages, `/api/*`, `/img/<key>`, `/api/admin/*` | `src/worker/` |
| Browser scripts (small `site.js`, the shed, the lazy Three.js garden chunk) | `src/client/` → built into `public/assets/` |
| Where things are in the garden (groves, plots; shared by Worker and browser) | `src/shared/layout.ts` |
| 3D models and textures (two meshopt GLBs, five WebP textures) + their licences | `public/models/`, `public/models/LICENSES.md` |
| The Blender scripts that generate every model | `art/` (`build_props.py`, `build_plants.py`) |
| Schema (D1) | `migrations/0001_init.sql`, `0002_corner_lamp.sql` (the keeper's lamp; add a new file for every change, never edit an old one) |
| Pictures | R2 bucket, served only through the Worker, only when live |
| Tests | `test/` (vitest inside workerd, local D1 + R2) |

Status: **v1, local only. It has never been deployed.** Read the pre-launch list at the bottom first.

## Run it locally

Needs Node 22+ and nothing else: no Cloudflare account, no credentials.

```sh
npm install
cp .dev.vars.example .dev.vars        # local-only values; Cloudflare's always-pass Turnstile TEST secret
npm run migrate:local                 # creates the local D1 database under .wrangler/state
npm run seed:local                    # optional: 12 clearly-fake demo corners + 1 waiting one (local only)
                                      # `-- --count 500` or `-- --count 2000` seeds a grown garden instead
npm run dev -- --port 48731           # builds the client, then `wrangler dev --local`
```

Then open <http://127.0.0.1:48731/>.

- The shed (moderation queue) is at `/garden-shed`; the key is `ADMIN_KEY` from `.dev.vars`.
- A seeded keeper's edit page: `/edit/demo-edit-token-fern-local-only`.
- `npm run seed:local -- --clear` removes the demo corners. The seed script refuses to run with
  `--remote` or with a Cloudflare API token in the environment: no invented corners in the real garden, ever.
- Schema changes go in a new file (`migrations/0003_….sql`); `npm run migrate:local` applies whatever is new.
  The existing files are not edited. (To start over locally: delete `.wrangler/state`, migrate, seed.)
- The seed needs every migration applied first (it writes the `lamp` column).
- On localhost the Worker really calls Turnstile's `siteverify` with the test secret, so local writes
  need a network connection. The test secret is refused on any other host (fails closed).

### Checks

```sh
npm run typecheck     # worker + tests, then the client
npm test              # builds, then vitest: test/images.test.ts (unit), test/api.test.ts (end to end over HTTP),
                      # test/groves.test.ts (grove layout + the grove API), test/lamps.test.ts (the keeper's lamp:
                      # migration, allow-list, edit link, fallback), test/signs.test.ts (fitting a name on its board)
```

The tests mock only Turnstile's `siteverify`; any other outbound request fails the test.

### Screenshots (snap chromium, software WebGL)

```sh
scripts/screenshot.sh '/garden?3d=1&q=low' screenshots/some.png   # plain page shot (no waiting for the garden to load)

# Pages that need a click or a stored value first (drives chromium over DevTools on port 48733):
KEY=$(grep ^ADMIN_KEY= .dev.vars | cut -d= -f2) node scripts/shot-cdp.mjs /garden-shed \
  "eval:sessionStorage.setItem('shed-key', process_env_KEY); location.reload()" wait:2500 shot:screenshots/shed.png

# The four garden pictures (seed 500 first: npm run seed:local -- --count 500). `ready:` waits for the garden;
# `q=high` forces full quality (software WebGL would otherwise step itself down); frames take ~0.5 s each there.
export PRISM_SIZE=1500,1100
node scripts/shot-cdp.mjs '/garden?3d=1&q=high' ready:150000 wait:9000 shot:screenshots/garden-wide.png
node scripts/shot-cdp.mjs '/garden?3d=1&q=high&at=demo-lavender' ready:150000 wait:3000 \
  "eval:document.querySelector('#garden-card-close').click()" wait:7000 shot:screenshots/garden-close.png
node scripts/shot-cdp.mjs '/garden?3d=1&q=high&at=demo-lavender' ready:100000 wait:4000 \
  "eval:document.querySelector('#garden-card-crane').click()" wait:14000 shot:screenshots/crane-v2.png   # one crane per corner per day
node scripts/shot-cdp.mjs '/garden?3d=1&q=high' ready:150000 "eval:__garden.view(70,40,92,6,8,-0.37)" wait:15000 shot:screenshots/grove-500.png

scripts/garden-perf.sh label      # frame time, draw calls, triangles for low / medium / high at three places
```

`screenshots/garden.png` and `crane-flight.png` are the "before" (round 2, primitives); `garden-wide.png`,
`garden-close.png`, `crane-v2.png`, `grove-500.png` are round 3; `r4-*.png` are round 4 (seeded with 500):

```sh
export PRISM_SIZE=1500,1100
BOARD='const p=__garden.place(N),l=Math.hypot(p.vx-p.x,p.vz-p.z),fx=(p.vx-p.x)/l,fz=(p.vz-p.z)/l,sx=fz,sz=-fx'   # f: toward the path, s: to the right
node scripts/shot-cdp.mjs '/garden?3d=1&q=high' ready:150000 wait:9000 shot:screenshots/r4-wide.png
# r4-leaves.png: the rowan of plot 3 from the path.      __garden.view(tx+fx*5.2-sx*1.2, 1.7, tz+fz*5.2-sz*1.2, tx, tz, 0.2)   with t = p + s*1.45 - f*1.25
# r4-sign-close.png: the low board of plot 7.            __garden.view(bx+fx*1.5-sx*0.25, 1.05, bz+fz*1.5-sz*0.25, bx-sx*0.2, bz-sz*0.2, -0.3)   with b = p + f*0.92 + s*0.66
# r4-sign-post.png: the hanging board of plot 8.         __garden.view(bx+fx*2+sx*0.5, 1.25, bz+fz*2+sz*0.5, bx, bz, -0.12)   with b = p + f*0.1 - s*1.2
PRISM_SIZE=1280,1000 node scripts/shot-cdp.mjs /plant wait:800 \
  "eval:(()=>{document.querySelector('input[name=lamp][value=lamp_stone]').checked=true; document.querySelector('.lamp-grid').closest('fieldset').scrollIntoView({block:'center'}); return 1})()" \
  wait:600 shot:screenshots/r4-lamp-picker.png
```

### Models (regenerate with Blender 4.5, headless)

```sh
python3 -I art/props/fetch_wood.py                             # once: the CC0 oak photograph the signs' grain is read from → art/vendor/ (needs network)
~/.local/bin/blender -b -P art/build_props.py                  # → public/models/kit-props.glb  (add `-- --preview` for art/preview/*.png)
~/.local/bin/blender -b -P art/build_plants.py                 # → art/plants/build/kit-plants.raw.glb
npx gltf-transform meshopt art/plants/build/kit-plants.raw.glb public/models/kit-plants.glb
python3 -I art/plants/fetch_textures.py                        # Poly Haven textures → public/models/tex/ (needs network + Pillow)
```

Every mesh is generated by those scripts (no third-party meshes); the only outside assets are four CC0 Poly Haven
texture maps, and a fifth CC0 Poly Haven photograph (oak) whose grain is baked into the signs' vertex colours and is
not itself shipped. `public/models/LICENSES.md` has the per-file table.

Leaves on trees and shrubs are lozenges: four corners, folded along the midrib into two flat facets (`Mesh.diamond`
in `art/plants/lib.py`), shingled over a dark core by `Mesh.foliage`. The paper crane is finished (Alice, 25 Nov):
leave `art/props/pieces_b.py`'s crane, and `REST_FLAP` / `PERCH_LIFT` in `garden.ts`, alone.

## How it behaves (the short version)

- **Everything is held for a gardener** (`pending`) before it is public: corners, keeper edits to a live
  corner (`corner_edits`), notes, artwork, pictures. Every decision is written to `mod_log`.
- **Paper cranes are the one instant thing.** `POST /api/corners/<slug>/crane`, one per corner per visitor
  per day (50 a day across all corners), stored only as a count per corner per day (`cranes` table).
  The count is never shown as a number: the page says "Cranes have flown here." and a lamp dot
  (and the lamp in the 3D garden) warms on a log scale. In the 3D garden a sent crane folds open, flies to
  the lamp, circles once and settles on it; lamps that got a crane in the last hour have one or two
  circling. With `prefers-reduced-motion` nothing flies: the lamp just brightens.
- **The garden grows in groves.** A grove is 24 corners around a small clearing. Grove 0 has the well; grove 1
  is the pond glade; later groves are added outward on a honeycomb, each joined by a gravel path to its oldest
  neighbour (so the paths branch and never have to be re-laid). A corner's `plot` number, given once at its
  first approval, fixes its grove and its seat for good (`src/shared/layout.ts`; hidden or removed corners keep
  their plot, so nothing ever moves). The marker (name stone, post with a hanging board, bench, book shelf) still
  follows from the plot number.
- **Keepers choose their lamp** (iron lantern, paper lantern, stone lantern, glass lamp) when planting, and can
  change it from their edit link. It is a setting, like "visitors may leave notes": it applies at once and is never
  held for a gardener. `corners.lamp` is NULL when the keeper chose none; the garden then uses `lampOf(plot)`, the
  rule every corner followed before, so older corners never change. The Worker accepts only the four ids in
  `LAMP_IDS` (`src/shared/layout.ts`); anything else is a 422 and nothing is stored.
- **Every corner has a name board.** Where the marker is the post, the name is on its hanging board; everywhere
  else a low board stands in front of the lamp. The boards are baked blank into each grove's mesh. For the (at
  most 24) corners nearest the visitor the name is painted on: one canvas of 24 cells, one texture, one mesh, one
  draw call, cells handed from corner to corner as the visitor walks (`src/client/garden-signs.ts`). The name is
  cleaned and fitted by `src/shared/sign-text.ts` (largest size that fits, two lines at most, then an ellipsis) and
  drawn with `fillText`: it is never markup. The floating HTML label stays, and steps back only while its board is
  close, facing the visitor and at least 150 px wide on screen.
  - `GET /api/groves`: the whole garden in brief (grove count, and one character per slot for state + lamp level,
    for the plant, and for the chosen lamp; about 7 kB for 2,000 corners). The far view is drawn from this alone.
  - `GET /api/groves/<n>`: the live corners of one grove. `GET /api/groves?near=x,z&radius=r`: the groves around
    a point (at most 12, radius clamped to 150 m). `GET /api/groves/find/<slug>`: where a corner is ("Walk there").
    All cached for 30 s. `GET /api/garden` (everything at once) is kept for compatibility; the 3D garden no longer uses it.
  - The browser builds only the groves around the visitor in detail (one baked mesh + gravel + glowing glass +
    pools of light = 4 or 5 draw calls a grove, two levels of detail) and drops them when they are left behind.
    Everything further out is instanced: one point of light per lamp, one billboard per plant, tree silhouettes.
  - `/corners?q=` finds a corner by name; the corner page's "Walk there in the garden" opens `/garden?at=<slug>`.
  - `?q=low|medium|high` forces a quality setting. Otherwise it starts at high (medium on touch devices) and steps
    down once if frames stay slower than 45 ms.
  - The garden page alone sends `script-src 'self' 'wasm-unsafe-eval' …`: the meshopt decoder is a small
    WebAssembly module. No other page allows it (tested).
- **No accounts.** Planting returns a private edit link once (192-bit token; only its SHA-256 is stored).
- **No raw IPs.** Rate limits use `SHA-256(IP_SALT | UTC day | ip)`; the daily cron (03:17 UTC) deletes
  expired rate rows and nulls stored hashes after 7 days.
- **Pictures:** JPEG/PNG/WebP by magic bytes only, ≤ 5 MB each, ≤ 6 per corner, 1 per artwork, alt text
  required, EXIF/XMP/text chunks stripped on the server (JPEG orientation kept).
- **Self-harm words** in a corner, edit or note flag the item for the gardeners and send the writer to
  `/care` (crisis lines). Nothing is blocked or published by the flag itself.
- **Turnstile** on planting, notes/art and reports. Cranes and keeper edits rely on rate limits only.

## Deploy (not done yet; do the pre-launch list first)

All from this directory, logged in to the Cloudflare account that holds the `theprism.garden` zone.

1. **Log in**

   ```sh
   npx wrangler login
   ```

2. **D1**: create the database, put its id in `wrangler.jsonc`, apply the schema.

   ```sh
   npx wrangler d1 create prism-garden
   # copy the printed database_id into wrangler.jsonc → d1_databases[0].database_id
   npx wrangler d1 migrations apply prism-garden --remote
   ```

   From this moment `migrations/0001_init.sql` is frozen: schema changes go in `0002_…sql`.

3. **R2**

   ```sh
   npx wrangler r2 bucket create prism-garden-images
   ```

   Keep the bucket private (no public bucket URL, no `r2.dev`): pictures must only leave through the
   Worker, which checks that they are live.

4. **Turnstile**: in the Cloudflare dashboard → Turnstile → add a widget for `theprism.garden`
   (and `www.theprism.garden`), mode "Managed".
   - Put the **sitekey** in `wrangler.jsonc` → `vars.TURNSTILE_SITEKEY` (replacing the `1x000…AA` test key).
   - The **secret** goes in as a Worker secret in the next step.

5. **Secrets** (each command prompts for the value; nothing is written to disk)

   ```sh
   npx wrangler secret put ADMIN_KEY          # e.g. `openssl rand -base64 32`; must be at least 16 characters
   npx wrangler secret put TURNSTILE_SECRET   # the real secret from step 4, not the 1x000… test one
   npx wrangler secret put IP_SALT            # e.g. `openssl rand -base64 32`; never change it casually (it resets today's rate limits)
   ```

6. **Custom domain**: in `wrangler.jsonc`, uncomment the `routes` block:

   ```jsonc
   "routes": [
     { "pattern": "theprism.garden", "custom_domain": true },
     { "pattern": "www.theprism.garden", "custom_domain": true }
   ],
   ```

   The zone must already be active on the account. `vars.SITE_URL` is already `https://theprism.garden`.

7. **Deploy**

   ```sh
   npm run typecheck && npm test
   npm run deploy            # = npm run build && wrangler deploy
   ```

8. **Smoke test from outside** (a phone on mobile data): `/`, `/corners`, `/garden`, `/plant` shows a
   real Turnstile widget, plant one corner, see it in `/garden-shed`, approve it, send it a crane, leave a
   note, report it, delete it from its edit link. `npx wrangler tail` shows errors while you do it.
   Check the cron: Workers → prism-garden → Settings → Triggers shows `17 3 * * *`.

Never run `scripts/seed-demo.mjs` against production (it refuses), and never put production values in `.dev.vars`.

## Before launch: TODO

Blocking:

1. **Cloudflare Access for the shed.** `/garden-shed` and `/api/admin/*` are protected only by one shared
   bearer key (`ADMIN_KEY`, kept in the tab's sessionStorage). Put both paths behind Cloudflare Access
   (Zero Trust), verify `Cf-Access-Jwt-Assertion` in `isAdmin()` (`src/worker/guard.ts`), and log the
   named gardener instead of the free-text `X-Gardener` header. Keep a separate scoped token for Sable's
   queue script.
2. **CSAM scanning coverage.** Cloudflare's CSAM Scanning Tool works on content served from the zone's
   cache; here pictures come out of R2 through the Worker (`/img/<key>`), and pending pictures are only
   ever served `private, no-store`. Confirm in writing whether the tool covers Worker-served R2 responses
   at all. If it does not, pictures are protected only by pre-moderation, which means a gardener would
   have to look at them: decide on a hash-matching step before a human views anything, or launch without
   picture uploads.
   **Launch decision (Alice, 24 Nov): no picture uploads at launch.** Since 1 Dec the code obeys it:
   `PICTURES` in `wrangler.jsonc` is `"off"`, and only the exact value `"on"` opens them (missing or misspelt
   = closed). Closed means: no picture fields on `/plant`, no artwork form on corners (a hint says it opens
   later), no add-picture form on the edit page; the server refuses picture files on plant (422), artwork
   notes (422) and `/api/edit/<token>/images` (403) without reading the bytes, and any body over 64 KB is
   refused from its `Content-Length` (413). Words, notes, cranes, edits and keepers removing pictures all
   still work. `test/pictures-closed.test.ts`; the other suites run with `PICTURES: 'on'` (vitest bindings).
   This item now blocks only the day pictures open, not the launch. The about/terms/privacy drafts still
   describe pictures: say "later" there in the legal read (item 4).
3. **OPS.md** ~~does not exist~~ **drafted 1 Dec by Sable** (`OPS.md`): roles, daily rhythm, CSAM, TCO (ABW, 1 hour, 6-month hold), DSA art. 9/10/18, appeals, lost links, keys. Its **[ALICE]** marks and section 9 are the decisions still owed; the one-hour TCO inbox duty is the one that blocks launch. Original brief: the shed's banner already points to it. It must hold, in full: the
   suspected-CSAM procedure (never view, block, preserve, report to Dyżurnet.pl, tell Alice), the DSA
   Art. 18 police route, the 1-hour terrorist-content removal order inbox, who answers reports and in what
   time, lost-edit-link requests, and key rotation.
   - ~~Related gap: keeper deletion destroyed R2 objects~~ **Done 27 Nov (migration 0003, `src/worker/holds.ts`):**
     `POST /api/admin/hold {type: corner|note|image, id, reason}` copies the rows (never the edit-token hash) into
     `holds.snapshot` and pins their R2 objects in `hold_keys`; a keeper's delete then removes the rows but leaves
     the objects. `POST /api/admin/hold/<id>/release {reason}` ends it and deletes objects nothing else holds or
     uses. `GET /api/admin/holds` lists them. Held pictures are never served, not even to gardeners ("never view").
     Still open: a shed button for it (API only for now), and OPS.md must say who may place/release a hold and
     how long. ~~The hold also keeps the row's IP hash, which the daily purge would otherwise clear: say so in privacy.~~
     **Said, 1 Dec** (privacy, "How long we keep things").
4. **Legal pages.** `/terms`, `/privacy`, `/about` are DRAFTs written by Sable (`src/worker/legal.en.ts`):
   they need a human legal read; the placeholders (controller name and address, contact email, DSA contact
   point: Alice personally or a role mailbox) must be filled; and there is **no Polish version** yet
   (the design asks for EN + PL, including the interface strings in `strings.ts`).
5. ~~**Retention purge.**~~ **Built 1 Dec** (migration 0004, `src/worker/retention.ts`, `test/retention.test.ts`).
   Every removal now stamps `removed_at`; the daily cron then deletes for good, rows and R2 objects, what has
   been `removed` for **180 days** (corners with everything under them, notes with their pictures, pictures on
   their own, declined keeper edits), **closed** reports 3 years after closing, and `mod_log` rows after 3 years.
   Open reports are never purged. Anything under an active legal hold is skipped entirely (a hold on a
   corner's note or picture protects the whole corner), and all R2 deletions go through `deleteObjects()`.
   At most 200 rows per kind per run; each purged corner/note/picture leaves a `purged` row in `mod_log`.
   The periods are in `RETENTION` and written into the privacy page; **they are Sable's numbers, Alice's to
   confirm** with the legal read (item 4). Still not purged, on purpose: `pending` things nobody has acted
   on, and `hidden` things (they are someone's choice).
6. **Declined-note feedback.** A visitor whose note or artwork is declined is never told (there is no
   account and no link back), although DSA Art. 17 expects a statement of reasons to the uploader. Keepers
   do see reasons on their edit page. Options: a one-time receipt link shown after leaving a note, or say
   plainly in the terms that visitors' notes get no individual answer (needs the legal read).
7. **Free-plan CPU limit (10 ms) on uploads.** Planting with six 5 MB pictures parses a ~30 MB multipart
   body and walks every byte of every picture in the Worker (`cleanImage`), plus SHA-256 calls. That will
   very likely exceed 10 ms CPU on the free plan and fail with error 1102. Measure on a real deployment
   (`wrangler tail`), then either go to Workers Paid ($5/month), upload pictures one at a time, or upload
   straight to R2 with presigned URLs and check them afterwards. The research doc's "re-encode to ≤ 2048 px
   WebP" is also not done on the server (only metadata is stripped; the browser resizes when JS is on).
   With `PICTURES` off (the launch setting, see item 2) no upload reaches this code, so it does not block launch.
8. **Auto-hide after N reports: Alice's call.** The research doc proposes it; nothing is implemented.
   Reports only land in the shed. Needs a decision on N (and whether reports from one address count
   once), because it is also a tool for taking someone's memorial down by brigading.

Smaller, found while finishing v1:

9. Open decisions from the research doc that the code currently answers by default: may Sable auto-approve
   plain notes (now: nothing is auto-approved), may Alice's name be in the footer, link to the migration guide.
10. The request body limit (`MAX_BODY`) trusts `Content-Length`; a chunked upload without one is only
    capped by Cloudflare's own limit. Fine on Cloudflare, worth a streaming cap if that ever changes.
11. Keeper edits, hiding notes and deleting a corner are not behind Turnstile (rate limit: 30 a day). The
    token is the credential, so this is probably right; noted so it is a decision and not an accident.
12. The 3D garden shows at most 26 circling cranes and 40 in all at once. **It has only ever been run under
    software WebGL in headless chromium** (see the numbers below): the 60 fps desktop / 30 fps mid-phone budget
    is unproven until someone opens it on a real GPU and a real mid-range phone. Things to watch there: the
    variance shadow map, the pond's mirror render, and 4× MSAA on the high setting.
    First load of the 3D layer is about 3.1 MB over the wire uncompressed (garden chunk 0.74 MB / 191 kB gzipped,
    two GLBs 1.11 MB, five textures 1.2 MB), inside the 6 MB budget.
    Measured 24 Nov 2026 with `scripts/garden-perf.sh` in headless chromium, **software WebGL (SwiftShader, 16
    CPU cores)**, canvas 982×545, pixel ratio 1. Frame times there say little about a real GPU; draw calls and
    triangles per frame (all passes: shadow map, pond mirror, bloom) do not depend on the machine.

    | Corners (groves) | Setting | Frame, software GL | Draw calls / frame | Triangles / frame |
    | --- | --- | --- | --- | --- |
    | 12 (1 + pond glade) | low | 89–93 ms | 22–26 | 210–240 k |
    | 12 | medium | 202–208 ms | 48–52 | 455–475 k |
    | 12 | high | 556–582 ms | 50–55 | 500–570 k |
    | 500 (21) | low | 105–118 ms | 27–31 | 343–364 k |
    | 500 | medium | 224–237 ms | 58–60 | 659–758 k |
    | 500 | high | 639–653 ms | 65–77 | 0.84–1.15 M |
    | 2,000 (84) | low | 120–138 ms | 29–31 | 375–501 k |
    | 2,000 | medium | 251–263 ms | 60–70 | 0.80–1.07 M |
    | 2,000 | high | 666–684 ms | 77–80 | 1.15–1.40 M |

    Round 4 (25 Nov 2026, same script; lozenge leaves, name boards, painted names) measured within a draw call of
    that table at every size and setting (500: 27–32 / 58–61 / 65–78 calls; 2,000: 30–32 / 61–70 / 78–80), with
    triangles level or slightly lower. The painted names are one draw call and one 2048×960 texture (1024×480 on low).

    (Ranges are over three places: the opening overlook, standing in a grove, and 45 m up.) Going from 500 to
    2,000 corners adds 0–5 draw calls and about 10–30% triangles (far tree silhouettes and plant billboards);
    JS time per frame stayed under 2 ms on low. Low = no shadows, no bloom, no mirror, 3 lamp lights; medium =
    1024 shadow map, bloom, 256 mirror, 5 lights; high = 2048 shadow map, 4× MSAA, 512 mirror, 8 lights, nearer
    woods at full tree detail. The triangle counts on medium and high are on the heavy side for a mid phone:
    if a real device struggles, the first things to cut are the neighbouring groves' tree detail and the shadow pass.
12a. Keepers choose the lamp (round 4). The marker is still derived from the plot number, and the design's "corner
    designer" with a live preview is not built. A chosen marker needs one more column in a new migration and a form
    field; note that the post marker carries the name on its own board, so the garden places no low board there.
12b. `/api/groves` scans every live corner on each (30 s cached) request. Fine for thousands; for tens of
    thousands, keep the packed summary in a row that approvals and cranes update.
13. Sound (wind, night birds) from the design is not built.
14. `../DESIGN.md` still says "candles", "fireflies drift toward lamps" and "a loose spiral"; the app uses paper
    cranes (Alice's change, 24 Nov 2026) and groves on a honeycomb (`../DESIGN-v1-garden-art.md`). Fireflies
    remain as ambient life and carry no meaning.
15. Cloudflare Web Analytics (cookieless) is not added; the CSP would need its script origin.
