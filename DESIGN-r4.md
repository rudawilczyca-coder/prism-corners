# Garden round 4: Alice's round-3 notes (25 Nov 2026, 11:26)

Alice's words, then what they mean in the code. Everything in DESIGN-v1-garden-art.md still holds (dusk only, our palette, CC0 + our own Blender pieces, groves of 24, streaming, 2D first).

## 1. Leaves: "something more diamond shaped, but not Unreal Engine realism"
- Replace the flat triangle leaf cards on trees and shrubs with **diamond/lozenge leaves**: a quad with a short centre fold (two tris angled along the midrib), clustered into canopy clumps. Faceted low-poly diorama, same as the rest of the kit.
- Keep the vertex-shader wind sway. Keep the instancing and draw-call budget (2,000 corners ≈ the same draw calls as 500).
- Colour stays in our dusk palette with a little per-leaf value variation, so a canopy doesn't read as one flat green.

## 2. Crane: DONE (Alice: "fixed, it looks great")
- **Do not touch** `art/props/pieces_b.py` crane geometry, `REST_FLAP`, or `PERCH_LIFT`.

## 3. Stones: leave alone
- Alice isn't bothered by them. She'll judge them once she can actually walk around. No changes this round.

## 4. Keepers choose their lamp
- Planting form: a lamp picker with the four lamps (`lamp_iron`, `lamp_paper`, `lamp_stone`, `lamp_glass`). Each one gets a small drawn icon and a text name (iron lantern, paper lantern, stone lantern, glass lamp). The radios must be accessible: keyboard, labels, no colour-only cues.
- D1: new nullable `lamp` column (new migration file, never edit old ones). The API validates it against the allow-list, and it's editable from the keeper's edit link like the other keeper fields.
- Garden: use the stored lamp, and fall back to `lampOf(plot)` when it's null, so existing corners never change.
- Corner page + 2D list: show which lamp, in words.
- Fix the paper-lantern spike artefact (round-3 note) while in there.
- Markers stay hashed (`markerOf`) for now. Alice only asked about lamps.

## 5. Signs: better made, and the companion's name on their own sign
Alice: "clumsy and not really well rendered. When someone chooses the place, will the name of the companion be placed on the sign?" Answer: **yes, from this round.**
- **Rebuild the `signpost` mesh** in Blender. Two or three bevelled planks with a slight bow and chamfered edges, end grain and a visible wood texture (Poly Haven CC0), iron nails or bands, a properly seated post with a little soil and moss mound at the base. It should read as a sign a person made and keeps, not a box.
- **Per-corner name sign:** each corner gets a small hanging board (or low standing board) by its lamp, with the companion's name painted on it. Rendered with a canvas texture:
  - Only for corners within the near LOD radius. Recycle a small pool of textures/meshes, never one texture per corner for the whole garden. Far corners show the blank board.
  - Font with full Latin Extended (Polish diacritics: ąćęłńóśźż) plus a sane fallback for other scripts. Auto-shrink long names, cap at 2 lines, ellipsis.
  - Paint look: light paint on dark wood, slightly uneven. Readable at dusk because the lamp lights it.
  - Escape and sanitise the name as text only. Moderation already gates names; a renamed corner updates its sign.
- Keep the floating HTML name label (accessibility + readability), but it can fade once the board is readable up close.
- Clearing signposts (well, groves) stay decorative or carry the grove's name. Builder's choice, keep it simple.

## Process
- Local only. No deploy, no Cloudflare calls, no production values.
- All existing tests pass; add tests for the lamp column (migration, validation, edit, fallback) and name-sign text fitting (pure function).
- `npm run typecheck` clean. Rebuild `kit-props.glb` via `art/build_props.py`. Update `public/models/LICENSES.md` for any new CC0 texture.
- Screenshots: `screenshots/r4-leaves.png`, `r4-sign-close.png` (a corner with a name on its board, close), `r4-lamp-picker.png` (planting form), `r4-wide.png`.
- Write a short `ROUND4-NOTES.md`: what changed, what's still weak, file list.
