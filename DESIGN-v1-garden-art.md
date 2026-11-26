# Garden art + growth — design v1 (24 Nov 2026, 20:55)

Alice, 20:46: keep **dusk** (peaceful and mournful, the end of the day). No morning mode. The assets look "made by a toddler" and need serious work. And the garden must be able to **grow** as people plant more corners.

## 1. Art direction: keep the palette, raise the craft
- Same dusk sky, same lamp colours. What changes is form, material and light.
- **Lighting & post:** proper three.js post chain: bloom on lamp glass and cranes only (selective), soft fog with height falloff, filmic tone mapping + gentle colour grade, SSAO or baked AO on props, soft shadows from a low moon/sky light, lamp point-lights with distance falloff limited to the nearest N lamps (performance).
- **Real models, not primitives:**
  - Base kit from **CC0** sources only (licence recorded per file in `public/models/LICENSES.md`): Quaternius (nature/ stylized), Kenney (nature kit), Poly Haven (textures, HDRI if used). No CC-BY without an attribution plan, no "free for personal use" packs.
  - **Hero pieces made for us** in Blender 4.5 (headless on the Nest, `~/.local/bin/blender`, scripted `.py` → `.glb`): the Well, 3–4 lamp styles (iron lantern, paper lantern, stone lantern, glass), the paper crane (folded faceted mesh, white paper material with subtle translucency), corner markers (stone, wooden post, small bench, little shelf of books).
  - Plants: 12 species as proper low-poly models with wind sway in the vertex shader (fern, foxglove, rowan, moss, lavender, birch sapling, night jasmine, heather, ivy, poppy, thistle, white rose).
  - Ground: gravel path with a real texture and edging stones; grass with instanced blades or a textured terrain + scattered tufts/pebbles/fallen leaves; a pond with gentle reflections where cranes rest.
- **Style target:** "lovingly made low-poly diorama", soft bevels, hand-painted-ish textures, not plastic. Cloud Haven's lesson is detail at close range: every corner reads as a small kept place.
- All glTF compressed (Draco/meshopt), textures KTX2/WebP, total first-load budget ≤ 6 MB, the rest streamed.

## 2. Growth: a garden that can hold thousands
- **Groves**: the garden is divided into groves of ~24 corners. Grove 0 surrounds the Well; new groves are added outward along branching paths (deterministic layout from grove index, so a corner's place never moves).
- **Streaming**: the API returns corners by grove (`/api/groves?near=x,z&radius=r` or `/api/groves/<n>`); the client loads only nearby groves, unloads far ones. LOD: far lamps become sprites, far plants become impostors/instanced billboards.
- **Instancing everywhere** (plants, lamps, markers, cranes); draw calls bounded per grove.
- **Finding someone**: the 2D list + search by name is the way to find a specific corner; "Walk there" from a corner page glides the visitor through the garden to that grove.
- Performance budget: 60 fps desktop, 30 fps on a mid phone with 500 corners; tested with seeded 500 and 2,000 demo corners (local only).

## 3. Keep
Dusk only. Cranes. 2D site first, 3D on top, reduced-motion and no-WebGL fallbacks. Moderation, no accounts, no money. All 45 tests keep passing.
