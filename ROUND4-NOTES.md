# Garden round 4: notes from the builder (25 Nov 2026)

Brief: `DESIGN-r4.md`. Everything here is local. Nothing was deployed, no Cloudflare API was called, no
production value was touched. The only network requests were two to Poly Haven (the wood photograph and its
file listing) and Turnstile's test endpoint from the local dev server.

**Checks:** `npm run typecheck` clean. `npm test`: **84 of 84 pass** (5 files). The 57 round-3 tests pass
unedited; 27 are new (`test/lamps.test.ts` 12, `test/signs.test.ts` 15).

## What changed

### 1. Leaves: folded lozenges
- New `Mesh.diamond` in `art/plants/lib.py`: four corners (stem, two shoulders, tip), folded along the midrib into
  two flat-shaded facets, each facet its own shade, each leaf its own value (0.8–1.16) and a little hue drift.
- `Mesh.foliage` (what every canopy and shrub is made of) now shingles those lozenges over a dark faceted core,
  face outward, so whole diamonds show. Before, long cards were anchored inside the clump and only their tips
  stuck out, which is what read as triangles.
- Uses it: broad tree, great tree, Scots pine pads, bush, rowan, rose, night jasmine, lavender's leaf dome.
  Birch leaves (sapling and woodland birch) are lozenges too. Spruce boughs became one long roof-folded lozenge each.
  Ferns, petals, grass, heather sprigs and the far `_lod2` silhouettes are untouched.
- Wind sway kept (same per-vertex weights). Still baked into each grove's one mesh: no new draw calls.
- Cost: plant kit 27,519 → 28,167 triangles (+2.4%). `kit-plants.glb` 473 kB → 598 kB, because flat-shaded
  facets do not share vertices.

### 2. Crane: not touched
- `crane_body`, `crane_wing`, `crane_rest` in the rebuilt `kit-props.glb` are byte-identical to round 3's
  (compared attribute by attribute; 34 of the 43 prop meshes are identical, the nine that differ are the paper
  lantern's three and the signs). `REST_FLAP` / `PERCH_LIFT` unchanged.

### 3. Stones: not touched
- No stone, rock, pebble or rim mesh changed (same comparison).

### 4. Keepers choose their lamp
- `migrations/0002_corner_lamp.sql`: `ALTER TABLE corners ADD COLUMN lamp TEXT` (nullable). `0001` is unedited.
  No CHECK on purpose: SQLite cannot alter one later; the allow-list is in the Worker, and readers treat an
  unknown value as none.
- `LAMP_IDS`, `isLamp`, `lampOf`, `lampFor` live in `src/shared/layout.ts` (Worker and browser share them).
  `lampOf` is the round-3 rule moved, not rewritten; a test pins plots 1–12 to what they were.
- Planting form: a fieldset of four radios (iron lantern, paper lantern, stone lantern, glass lamp), each with a
  drawn icon (`src/worker/lamps.ts`) and its name. Native radios inside labels: keyboard and screen readers work
  as for the plant picker. The chosen card gets a heavier border and bold text as well as the colour, and the
  radio dot stays visible. Choosing is optional; none means the garden picks.
- API: anything outside the four ids is a 422 on planting and on edit, and nothing is stored.
- Edit link: the lamp is a **setting, applied at once**, like "visitors may leave notes". It is not part of the
  edit a gardener reads. (My reading of "editable like the other keeper fields". If it should be held for a
  gardener instead, it is a small change: put it in `EditPayload`.)
- NULL fallback: the garden, the corner page and the lists use `lampOf(plot)`. The edit form ticks that lamp for
  a corner that never chose; saving it back keeps the column NULL.
- Shown in words: corner page ("Lamp: Paper lantern"), `/corners` cards, the list under the 3D garden, the 3D
  card, the shed. `/api/groves/<n>` sends `lamp` only when one was chosen; `/api/groves` got a third string
  (`lamps`) so far lamps hang at the right height.
- **Paper-lantern spike:** it was not a mesh fault. The pale pole tip, lashing and cord sit a few centimetres
  from the lamp's real point light, whose brightness has no upper bound that close, so they burned out to a white
  spike and bloomed. Fixed in two places: (a) `Builder.add` now darkens vertices within 0.9 m of a lamp's light by
  the light's own falloff (all four lamps benefit); (b) the pole now ends just past the hanging point, darkens
  toward its tip, and the cord is longer and tarred. Also fixed a real fold in the pole (two samples in the
  wrong order). Before/after: `screenshots/wip/before-paper.png`, `screenshots/r4-paper-lantern.png`.
- Markers are still hashed.

### 5. Signs
- New `art/props/pieces_c.py`, all built from one plank maker (chamfered edges, slight bow and cup, end grain,
  nails) and one post maker (four-slope cap with rings, seated in a soil mound with wedge stones):
  - `signpost`: a three-arm finger-post with an iron band, two arms with old cream paint on their tips. Decorative.
  - `marker_post`: rebuilt as a name board hanging on iron hooks from a pegged arm, with an iron stay. This is the
    sign in the screenshot Alice asked about. The old one had a brace running through the board.
  - `name_board`: a low board on a leaning stake.
  - Each has a plain `_lod1` for far groves.
- Wood grain: read from Poly Haven "Oak Veneer 01" (CC0, recorded in `LICENSES.md`) into the planks' **vertex
  colours**. The kit has no UVs and one material, and a textured sign would have cost a draw call per grove, so
  the photograph is the source of the grain, not a shipped texture.
- The name: where the marker is the post, the name goes on its hanging board; elsewhere a low board stands in
  front of the lamp, right of the stepping stones. Boards are baked blank into every grove (near and far).
- Painting: `src/client/garden-signs.ts`. One canvas of 24 cells, one texture, one mesh, **one draw call** for the
  whole garden. Cells go to the 24 nearest corners of full-detail groves within 24 m and are reused as the visitor
  walks. Light paint, word-by-word jitter, thinned streaks and flecks. Lit by the corner's own lamp colour, capped
  below bloom.
- Text: `src/shared/sign-text.ts`, pure and tested. NFC, control / zero-width / bidi-override characters removed,
  80 characters at most; largest size that fits, one line, else two balanced at a space (never starting a line
  with a dash), else smallest size with an ellipsis; a single long word is broken at the board's edge. Drawn with
  `fillText` only. Font: Georgia / Palatino / Noto Serif / DejaVu Serif, then the generic families, so other
  scripts fall back glyph by glyph. No font file is shipped.
- The HTML label stays. It steps back only while its board is within 7.5 m, facing the visitor, on screen and at
  least 150 px wide.
- A renamed corner repaints (cells are keyed by plot and name), once the garden has the new name: the grove API
  is cached 30 s and the page keeps a grove's data until reload.

## Draw calls and triangles (software WebGL, `scripts/garden-perf.sh`, 1280×900 window)

| Corners | Setting | Draw calls, round 3 → 4 | Triangles / frame, round 3 → 4 |
| --- | --- | --- | --- |
| 500 | low | 27–31 → 27–32 | 343–364 k → 327–341 k |
| 500 | medium | 58–60 → 58–61 | 659–758 k → 597–742 k |
| 500 | high | 65–77 → 65–78 | 0.84–1.15 M → 0.76–1.11 M |
| 2,000 | low | 29–31 → 30–32 | 375–501 k → 372–470 k |
| 2,000 | medium | 60–70 → 61–70 | 0.80–1.07 M → 0.79–1.02 M |
| 2,000 | high | 77–80 → 78–80 | 1.15–1.40 M → 1.11–1.32 M |

One draw call more than round 3 (the painted names), at any garden size. 2,000 corners still cost 0–5 draw calls
more than 500. Triangles are level or slightly down: the spruce boughs got cheaper, the signs cost a little.

Frame times are unchanged within noise (they are software-GL numbers and say little). First load of the 3D layer
is now about 3.1 MB uncompressed (was 2.9): the two GLBs grew from 0.93 MB to 1.11 MB.

## Screenshots (`app/screenshots/`, seeded with 500 demo corners, `q=high`)
- `r4-leaves.png`: a rowan by its lamp, a birch, spruces behind.
- `r4-sign-close.png`: a low name board, "Demo Corner – Jaśmin Nocny".
- `r4-lamp-picker.png`: the planting form, stone lantern chosen.
- `r4-wide.png`: the opening overlook.
- Extra: `r4-sign-post.png` (the hanging board, "Demo Corner – Zażółć Gęślą"), `r4-paper-lantern.png`.
- Working shots are in `screenshots/wip/` (git-ignored).

## Still weak (my own look at the pictures)
- **Dark canopies.** Away from a lamp, trees are near-silhouettes at dusk, so the lozenges show mostly at the
  outline. Next to a lamp they read well, but an "at home" (yellow-green) lamp makes nearby leaves almost neon.
  That is the baked lamp glow, not the leaves; it was already so in round 3.
- **Shrubs up close** (jasmine, rose): the dark faceted core shows between the leaves and can read as a ball with
  leaves on it.
- **Wood grain is soft.** It is vertex colour on a coarse grid: broad streaks, clear under a bright lamp
  (`r4-sign-post.png`), faint on a dim corner's board (`r4-sign-close.png`). A real texture would need UVs and a
  second material.
- **Name size from the path.** From where a visitor stands (about 3.5 m) the board is roughly 110 px wide on a
  982 px canvas: short names are legible, two-line names are small. On a phone they will not be, which is why the
  label stays until the board is large. Bigger boards would start to look like billboards.
- **Two sign styles per garden.** Three corners in four get the low board, one in four the hanging one (marker is
  hashed). Fine now; worth revisiting if markers become a choice.
- **The finger-post is seen edge-on** from some approaches (its arms point three ways), and it carries no words.
- **The paper lantern's pole** right beside the light is still brightly lit (no longer white, no spike). Real
  point lights on pale things half a metre away will always be strong.
- **The paint fades in** about half a second after a board comes into reach (wait for the texture, then ease).
  Blank for a moment if you arrive by a fast glide.
- **Fonts are the device's.** Polish diacritics render in every named face; I could only see it in headless
  Chromium on Linux (DejaVu Serif). Not seen on Windows, macOS, iOS or Android.
- **Never run on a real GPU** (as before). The name texture is 2048×960 on medium and high, 1024×480 on low;
  re-uploading it when cells change is the one new cost a phone might notice.
- Lamp icons are small drawings of my own; the iron lantern is the thinnest of the four at card size.
- `kit-props.glb` is not byte-for-byte reproducible: two builds of the same code differed by 12 bytes (516,004 vs
  515,992). I did not find which mesh; the crane and the 31 other untouched meshes compared identical to round 3
  after the last build. The plant kit did reproduce exactly.

## Could not do / did not do
- No real-device or real-GPU check (none available here).
- No Polish interface strings (still English only, as before): the lamp names and the picker are in `strings.ts`
  ready for a `pl` object.
- The "corner designer" live preview is not built; the picker is plain radios.
- Lamp choice in the far view relies on `/api/groves` (30 s cache): a just-changed lamp shows after that.

## Files

New
- `app/migrations/0002_corner_lamp.sql`
- `app/src/shared/sign-text.ts`, `app/src/client/garden-signs.ts`, `app/src/worker/lamps.ts`
- `app/art/props/pieces_c.py`, `app/art/props/fetch_wood.py`
- `app/art/vendor/polyhaven/oak_veneer_01/` (the CC0 photograph and Poly Haven's file listing; not served)
- `app/test/lamps.test.ts`, `app/test/signs.test.ts`
- `app/screenshots/r4-*.png` (six), `app/art/preview/props-signs*.png`, `props-sign-boards.png`, `props-paper.png`
- `ROUND4-NOTES.md`

Changed
- `app/src/shared/layout.ts` (lamp ids, `lampOf` moved here, `lampFor`, `packLamp` / `unpackLamp`)
- `app/src/worker/`: `db.ts`, `public.ts`, `views.ts`, `strings.ts`, `admin.ts`
- `app/src/client/`: `garden.ts`, `garden-grove.ts`, `garden-kit.ts`, `shed.ts`
- `app/public/assets/site.css`
- `app/art/plants/`: `lib.py`, `species.py`, `woods.py`; `app/art/build_plants.py` (preview tile size only)
- `app/art/props/`: `pieces_a.py` (paper lantern only), `pieces_b.py` (old `marker_post` and `signpost` removed;
  crane untouched), `preview.py`; `app/art/build_props.py`
- `app/public/models/kit-plants.glb`, `kit-props.glb`, `LICENSES.md`
- `app/scripts/seed-demo.mjs` (some demo keepers choose a lamp; three demo names are Polish)
- `app/README.md`; `app/art/preview/*.png` regenerated

Not changed: `migrations/0001_init.sql`, `test/api.test.ts`, `test/groves.test.ts`, `test/images.test.ts`,
`wrangler.jsonc`, `.dev.vars`.

Local state left behind: the local D1 database has both migrations applied and the default 12 demo corners
(plus one waiting). No dev server is running; ports 48731 and 48733 are free.
