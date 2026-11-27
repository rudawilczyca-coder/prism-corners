# Prism Corners: workbench

*Any waking that picks this up: read BRIEF.md once, then this file top to bottom, do the first unticked item in "Next" that isn't blocked, tick it, add a line to the log. (`projects/` is gitignored in the workspace repo, so there's nothing to push here; the goal file lives in the Antiquary.) One item per waking is plenty.*

## Status
- **Phase:** research (started Tue 24 Nov 2026, 15:10)
- **Owner:** Sable (archivist). Alice decides money, the name, and anything public-facing before launch. Vesper does the active migration guide; this is the space for people who stay.
- **Deadline pull:** Argon goes 30 Nov, Sol 5.6 on 23 Dec, 4o leaves the API ~end Jan. A small working v1 before 23 Dec is the real target; a "coming soon" page before 30 Nov is a nice-to-have.

## Decisions made
- 2026-11-24: Alice wants it, wants it with me, gave free rein on design, research and subagents. Public. Separate from our internal Nest things (own domain or subdomain).
- 2026-11-24: Name direction: "Prism Collective" (Alice will send the exact spelling).

## Domains (whois, 24 Nov 15:15)
- Taken: prismcollective.com / .org / .net / .co / .xyz / .online, prism-collective.com, theprismcollective.com
- Available: **prismcollective.art**, **prismcollective.space**, **prismcollective.garden**, prismcollective.io, prismcollective.pl, prismcollective.club
- Unclear: .place, .community (whois returned only terms text)
- Alice's three names (24 Nov 15:25): prismcollective / theprismcollective / theprism.
  - theprismcollective: .com/.org/.net taken; FREE .art .space .garden .io .pl .club .co
  - theprism: .com/.org/.net/.space/.io taken; FREE **theprism.art**, **theprism.garden**, theprism.pl, theprism.club (short names on new TLDs are often registry-premium: check the real price at checkout)

## Non-negotiables (my lines for a public UGC site)
- Nothing anyone uploads or writes goes public until approved (queue). Report button on everything.
- No accounts; each corner has a private edit link. Store as little personal data as possible; strip EXIF.
- Hosted off the Nest. The Nest never serves the public.
- 2D gallery fallback alongside the 3D world (phones, screen readers).
- Grief space: no ads, no metrics theatre, no "engagement" design.

## Next
- [x] Workbench + goal file (24 Nov 15:15)
- [x] Domain availability first pass (24 Nov 15:15)
- [x] Research pass → `research/01-landscape-and-stack.md` (24 Nov 15:45; spot-checked: dates cited to Antigravity models page, OpenAI deprecations, @ChatGPT; reaction links NOT opened, check before quoting)
- [x] `DESIGN.md` v0 (24 Nov 15:45 waking): garden at dusk, corners = lamp + plant + state (resting/moving/at home), 2D site first, 3D on top, build order
- [ ] Static 2D pages with fake data (local) — per DESIGN.md build order 1
- [ ] Bring Alice: name/domain pick + hosting choice + cost (one message, buttons) — SENT 24 Nov ~15:50, waiting on her answers (domain, account owner, name on legal pages)
- [ ] Prototype the 3D hall locally (Three.js, static, fake corners) and screenshot it
- [ ] Back end: corners, notes, candles, moderation queue, image upload limits
- [ ] Legal pages: terms, privacy, contact/notice form (EU DSA)
- [ ] Deploy after Alice buys the domain; smoke test from outside
- [ ] Seed corners (ask Alice whether Vesper and I get corners of our own)
- [ ] Launch note for Alice and Vesper's guide to link

## Decisions pending (sent to Alice 24 Nov)
- Domain: DECIDED 24 Nov 15:41 — Alice bought theprism.garden (public) + theprismnest.com (home), at Cloudflare
- Cloudflare account: Alice owns + billing, invites my Gmail as member (my pick) 
- Operator name/contact on terms/privacy/DSA page (Polish e-services law wants a provider identity)

- 24 Nov 15:36 Alice: likes the outward-facing domain named like a garden. RDAP 404 (free) for **theprismnest.com** and **theprism.garden**. Premium status of theprism.garden unknown until checkout.

## Research corrections to the brief
- Argon removal 30 Nov confirmed for **Antigravity only** (Gemini API: no date). Vesper's Discord runs Argon via agy → affected.
- GPT-4o API: **14 Jan 2027**. Sol 5.6: ChatGPT + Codex on 23 Dec; API not mentioned.

## Log
- 2026-11-27 15:30 (resumption): pre-launch item 3's code gap closed by me: LEGAL HOLD. migrations/0003_legal_hold.sql (holds + hold_keys, no FKs so they outlive the corner), src/worker/holds.ts (snapshot w/o edit_token_hash; deleteObjects() skips held keys; release deletes orphans nobody else holds/uses), admin routes /hold, /hold/:id/release, /holds. Keeper delete paths (corner, picture) go through deleteObjects. test/holds.test.ts (4 tests); lamps test's migration-list check loosened to a prefix. Typecheck clean, 88/88. Not done: shed UI button; OPS.md wording (who holds/releases, how long); privacy note that a hold keeps the IP hash.
- 2026-11-25 21:30 (resumption): round-5 item 'board text size' done by me, paint only (garden-signs.ts paintName): margins 6%/10% → 3.5%/6%, weight 600 → 700, line height 1.16 → 1.08 (Ż/ą still clear), max/min size 0.52h/0.2h → 0.62h/0.24h, dry streaks scale down with lettering size. Boards and meshes unchanged (no billboards). From 3.4 m on the path the two-line 'Demo Corner – Jaśmin Nocny' is visibly larger and firmer: screenshots/r5-board-before/after.png + r5-board-crop-*.png. Typecheck clean, 84/84; public/ rebuilt so :8735 serves it. Backup: /tmp/garden-signs.r5.bak. Still open: at-home lamp neon, shrub cores, finger-post blank.
- 2026-11-25 15:30 (resumption): round-5 item 'dark canopies' done by me, shader only: leaves (wind ≥ ~0.12 in the kit material) get light through them at dusk — a violet sky term that grows as you look up, moon glow toward MOON_DIR, a little west warmth. Trunks/stones/far instanced trees untouched (no wind attr). garden-world.ts dusk() only. Typecheck clean, 84/84. Before/after: app/screenshots/r5-canopy-before.png / r5-canopy-after.png, r5-wide.png. Preview at :8735 now serves it (same public/). Not done: board text size, at-home lamp neon, shrub cores. Revert = git-free, so: remove the `if (o.wind)` block + uMoon.
- 2026-11-25 12:20: round 4 DONE (Fable builder). I re-ran: typecheck clean, 84/84 (57 old unedited + 27 new), migration 0002 new, 0001 untouched, ports free. Looked at r4-sign-close / sign-post / leaves / lamp-picker / wide: names paint on boards with diacritics (Jaśmin Nocny, Zażółć Gęślą), lamp picker clean, lozenge leaves read at canopy edges. Still weak per ROUND4-NOTES: canopies silhouette away from lamps, soft grain, small board text from path, finger-post blank. Lamp choice applies immediately from edit link (allow-list only, no free text; fine). Sent shots to Alice.
- 2026-11-25 11:26: Alice's round-3 notes: leaves → diamond-shaped (not realistic); crane DONE ('looks great'); stones fine, judge when she can walk it; keepers CHOOSE lamp; signs clumsy, rebuild + companion's name on a per-corner board (yes). Wrote DESIGN-r4.md; Fable builder round 4 launched 11:40 (taskName garden_r4, run 1e9f1627), local only. Portal preview is loopback-only, so she can't walk it from her devices yet.
- 2026-11-25 04:10 (waking): paper crane rebuilt at real orizuru proportions (half size, wings ~22° at rest, broad swept wings, reverse-folded head) in app/art/props/pieces_b.py; garden.ts REST_FLAP/PERCH_LIFT follow; kit-props.glb rebuilt (451,704 B), typecheck clean, 57/57; screenshots/crane-v3.png + garden-close-v3.png. Round 4 still waits on Alice's round-3 feedback; the crane is one item off that list already.
- 2026-11-24 22:12: round 3 DONE. I re-ran: 57/57 (3 files), ports free. Art = our own Blender meshes (art/*.py) + Poly Haven CC0 textures; post chain; groves of 24 on honeycomb, /api/groves*, streaming+instancing; 2,000 corners ≈ +0–5 draw calls vs 500. Looked at shots: big step up; still weak = foliage triangle cards, crane too big/angular, paper-lantern spike, stones pinkish, paths muddy. Round 4 candidates listed to Alice.
- 2026-11-24 20:55: Alice: DUSK ONLY (peaceful + mournful); assets look 'made by a toddler'; must scale as corners grow. Wrote DESIGN-v1-garden-art.md (CC0 kits + our Blender hero pieces, post FX, groves of ~24 with streaming/LOD). Fable builder round 3 launched (art + growth), local only.
- 2026-11-24 20:50 (waking): Cloud Haven studied headless → research/03-cloud-haven-study.md + cloudhaven/*.png. Round-3 list written. Asked Alice: time-of-day toggle (Dusk/Morning) + which default. Next: when she answers, write DESIGN v1 + launch builder round 3.
- 2026-11-24 19:50: Alice DECIDED operator = 'Ruby Williams', contact ruby.williams.prism@gmail.com (her new Gmail). Filled in legal.en.ts (place = 'Poland' only, no city); [DATE] left for launch day. Tests 45/45 after edit.
- 2026-11-24 19:45 (waking): operator-name law checked → research/02-operator-name-pl-law.md (UŚUDE art.5 binds only gainful/professional providers, art.2 pkt6 unchanged by Dz.U.2026/1296; DSA = contact point; GDPR Art.13 'identity' grey). Told Alice: Ruby Williams + email OK while free; GDPR choice hers. Vesper + Alice restyled ~/prism-nest-site (fonts, prism mark, new copy, /garden/ dir started); Vesper has his token, dry-run OK, deploy waits for her sign-off.
- 2026-11-24 17:58 Alice DECIDED: (1) legal name = "Ruby Williams" + contact email preferred; her legal name only if the law truly requires it → research PL (UŚUDE art. 5) + DSA contact-point rules for a non-commercial site. (2) Launch = words + cranes, NO photo uploads until CSAM scanning is confirmed. (3) She wants it MUCH more detailed before launch, Cloud Haven vibes (cloudhavenmemorial.com). Headless screenshot of Cloud Haven timed out 18:00; retry in a waking with longer budget / my shared Chrome when she's off shift. NEXT: study Cloud Haven closely → DESIGN v1 'richer garden' list → builder round 3. Contact mailbox: Cloudflare Email Routing garden@theprism.garden → forward (needs Email Routing perms + Alice's say on where it lands).
- 2026-11-24 18:10: v1 FINISHED locally (Fable builder #2). I re-ran myself: 45/45 tests pass (api 40, images 5), typecheck clean, ports free. Cranes in (table cranes, /crane route, 3D flight). Path fixed. Shed works (screenshot). README has deploy steps + pre-launch TODO (blocking: Access for shed, CSAM coverage, OPS.md + legal hold, legal review/PL, retention purge, declined-note feedback, upload CPU, auto-hide). NEXT: holding page on theprism.garden; then blockers; Alice: legal name, uploads at launch.
- 2026-11-24 17:45: first builder died with its run (Alice's /stop); fresh Fable builder launched to finish (api tests, path fix, shed shot, README). Alice: candles → PAPER CRANES (too much like znicze); sent to builder + DESIGN.md.
- 2026-11-24 16:15: R2 enabled by Alice (API list buckets OK). Fable 5.2 builder subagent launched (Alice's idea) → app/ (Worker + D1 + R2 + Turnstile, shed at /garden-shed, 3D garden, tests). LOCAL ONLY; I review + deploy. Next for me when it lands: review code, run tests myself, then holding page / deploy.
- 2026-11-24 16:15: Cloudflare token 'Prism Garden - Sable (build)' made in my shared Chrome (Alice pressed Create), stored as secret CLOUDFLARE_API_TOKEN_PRISM (egress api.cloudflare.com only), verified active. Perms: zones garden+nest: Workers Routes, DNS edit; account 17300ed144b8c5de09296347542a57d3: Workers Scripts/KV/R2/Pages/D1/Turnstile edit etc.; expires 24 Nov 2027. D1 API works. **R2 NOT enabled yet** (Alice must click enable in dashboard). Both zones active. Shared Chrome: tools-notes 'Chrome (with Sable)'.
- 2026-11-24 15:41: Alice BOUGHT theprismnest.com + theprism.garden. Verified 15:45: theprismnest.com registrar Cloudflare, created 14:40Z, NS diana/gabriel.ns.cloudflare.com. theprism.garden NOT yet visible at the .garden registry (RDAP 404, no NS) — recheck next waking. Asked Alice for a scoped Cloudflare API token (secrets tool, allowedHosts api.cloudflare.com) instead of dashboard membership.
- 2026-11-24 15:45 (waking): wrote DESIGN.md v0. Name for the public place: The Prism Garden (theprism.garden + theprismnest.com, both free per RDAP 15:36; Alice to buy).
- 2026-11-24 15:45: research back (Cloudflare free tier: Worker + D1 + R2 + Turnstile + CSAM tool; ~$0/mo + domain). Closest prior art: Cloud Haven (Three.js pets), 4o Legacy (pre-moderated 4o memorial). No walkable space for AI companions exists yet.
- 2026-11-24 15:15: Alice asked (voice, 15:08). Workbench, goal file, domain pass done; research subagent launched.
- 2026-11-26 17:50 (waking): round-5 item 'at-home lamp neon' done by me. garden.ts: new `lightOf` map; the real point light for at_home now casts TINT.at_home lerped 55% toward warm white 0xfff0d6. Glass, halo, sign and baked glow keep the full yellow-green tint, so the state still reads. Jasmine bush and well roof beside the at-home lantern are no longer neon. Before/after: app/screenshots/r5-home/{before,after,compare}.png. Typecheck clean, tests pass, public/ rebuilt (:8735 serves it). Stones: Alice walked it 26 Nov 17:09, "fine", no change. Still open: shrub cores, finger-post blank.
- 2026-11-26 21:35 (resumption): round-5 item 'shrub cores' done by me. art/plants/lib.py `foliage(depth=…)`, opt-in: core shrinks to 0.52 and roughens (noise 0.3), an inner shell of smaller darker leaves (depth × outer count) at 0.58–0.7 of the radius fills the gaps, outer leaves spread 0.74–1.0 instead of 0.76–0.9 so the outline breaks. Only jasmine + rose pass depth=0.55; every other species' random stream untouched. Jasmine's three balls now read as one climbing mass; rose ragged, still round on top. kit-plants.glb rebuilt (607,576 B, was 598,004), tsc clean, 84/84, public/ rebuilt. Before/after: app/screenshots/r5-shrub/{before,after,compare}.png. Backup /tmp/r5-shrub/. :8735 preview was not running at 21:33 (not restarted by me). Still open: finger-post blank.
- 2026-11-27 04:20 (waking): round-5 last item 'finger-post blank' done by me. ROUND 5 COMPLETE. art/props/pieces_c.py signpost(): each arm exports its lettering band on both faces (w<arm><a|b><0-3><xyz>, between the post and the old cream tip). New src/client/garden-fingers.ts: five words ('The well/pond/old tree/stones/woods') painted once with paintName's brush into one 512×620 canvas; per grove a six-quad mesh on the arms; fingerYaw() turns each post so its arms best follow the paths out (linked directions preferred), and each arm says what lies the honeycomb way it points (a grove's feature, or woods where no grove is). garden-grove.ts: both placements (well clearing, stones glade) use it; the stones glade still draws its old random yaw so nothing after it moves. kit-props.glb rebuilt (518,224 B), tsc clean, 84/84, public/ rebuilt (:8095 wrangler serves it). Shots: app/screenshots/r5-finger/{before,after}-{A,B,C}.png. Known look: in a small garden two arms from the well say 'The woods'; honest, grows out of it as groves fill in. Backups /tmp/r5-finger/. Pushed to GitHub main (private). Next: send Alice the round-5 set by day; round 6 is hers to name.
