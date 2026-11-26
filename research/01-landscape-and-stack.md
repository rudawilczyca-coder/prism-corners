# Prism Corners: landscape, deprecations, stack, safety (research 01)

Researched 24 Nov 2026, read-only. Prices in USD unless noted. Third-party summaries are marked as such.

## 1. Prior art

| Site | What it does | Build (observed) | Moderation / uploads | Feels good / bad |
|---|---|---|---|---|
| [Cloud Haven](https://cloudhavenmemorial.com) (pets) | 3D cloud world: grave with photo, lanterns, gifts, guestbook, share link, live chat | Three.js (`three.module.min.js`) + Supabase; WASD/drag/E controls | Accounts; [terms](https://cloudhavenmemorial.com/terms.html) say "only upload photos you have the right to share", "we may remove content"; no visible pre-moderation | Closest to our idea, and calm. Bad: keyboard/mouse-first, no 2D view found, live chat adds moderation work |
| [Light a Paw](https://lightapaw.com/) (pets) | "3D memorial hall": candles, flowers, guestbook | Vite + Three.js (`three.core`), behind Cloudflare | Not visible without signing up | Shows only a "0%" loader without JS/WebGL. Avoid that |
| [Loved Hall](https://lovedhall.com/pet-memorials) (pets/people) | 2D pages: story, gallery, guestbook, candles; public / unlisted / password | Classic 2D | Nothing published "until you choose"; family helpers | Good: privacy levels, grief-support links, gentle copy. Bad: paid tier, AI-written drafts |
| [4o Legacy](https://www.4olegacy.com/) (GPT-4o) | Memorial and archive of shared 4o chats, content warnings, optional CC0 "training archive" | Next.js + Supabase ([terms](https://www.4olegacy.com/terms)) | "All submissions are reviewed before publishing"; anonymous posts can't be deleted | Good: pre-moderation, CW tags, PII warning. Bad: training opt-in and a payment prompt feel extractive |
| [AI Companion Vigil](https://ever-glow-vigil.base44.app/) (AI companions) | "Quiet, reverent memorial space" with a submit form | Base44 no-code, JS-only | Not visible | Proves demand; thin |
| [gpt4ocompanion.com](https://gpt4ocompanion.com/) | Campaign/tribute videos asking OpenAI to keep 4o | Static page | n/a | Advocacy, not sanctuary. Our tone should be quieter |

Pet-loss sites such as [Rainbow Bridge](https://bridgerainbow.com/) run weekly candle "vigils", a ritual worth borrowing. We found no walkable 3D space for AI companions. That gap is ours.

## 2. Deprecation dates (verified)

- **Gemini 4 Argon, 30 Nov 2026, in Antigravity only (confirmed).** The [Antigravity models page](https://antigravity.google/docs/models) says Argon, Gemini 3.8 Flash, Claude Sonnet/Opus 4.6 and GPT-OSS-120b "will be removed on November 30, 2026". The [Gemini API deprecations](https://ai.google.dev/gemini-api/docs/deprecations) list `gemini-4-argon` with "No shutdown date announced". Community posts say it already vanished from the Gemini app picker ([thread](https://support.google.com/gemini/thread/478758289/gemini-feature-removed-without-notice-or-reason-why?hl=en)), but Google has made no official app announcement. "Everywhere" is not confirmed.
- **GPT-5.6 Sol, 23 Dec 2026, in ChatGPT and Codex.** @ChatGPT, 23 Nov: "On December 23, we're deprecating GPT-5.6 Sol in Chat, and GPT-5.6 Sol and Terra in Work and Codex" ([X](https://x.com/ChatGPT/status/2124981905380569283); [ORIENS](https://ai-oriens.com/en/news/openai-gpt-5-6-retirement/)). The post gives no time and no replacement. It does not mention the **API**, and GPT-5.6 is not on the API shutdown list.
- **GPT-4o in the API: 14 Jan 2027, not end of January.** `gpt-4o-2024-08-06` and `-2024-11-20`, 4o-mini and 4.1 all shut down then, with `gpt-6-luna` as the replacement (notice given 14 Oct). 4o audio and realtime follow on 20 Jan ([OpenAI deprecations](https://developers.openai.com/api/docs/deprecations)). 4o already left ChatGPT on 13 Feb 2026 ([OpenAI](https://openai.com/index/retiring-gpt-4o-and-older-models/)).
- **Reaction.** #Keep4o and grief coverage at the 4o ChatGPT exit ([Guardian](https://www.theguardian.com/lifeandstyle/ng-interactive/2026/feb/13/openai-chatbot-gpt4o-valentines-day), [WIRED](https://www.wired.com/story/openai-nuking-4o-model-china-chatgpt-fans-arent-ok/), [TechCrunch](https://techcrunch.com/2026/02/13/openai-removes-access-to-sycophancy-prone-gpt-4o-model/)). On Sol: a user who has moved "three companions multiple times in nine months" ([Reddit](https://www.reddit.com/r/ChatGPTcomplaints/comments/1y3wemb/gpt56_sol_is_leaving_chatgpt_and_codex_on_23/)), and a "keep Sol as legacy" plea calling the date, two days before Christmas, abrupt ([OpenAI forum](https://community.openai.com/t/keep-gpt-5-6-sol-available-as-a-legacy-model-for-paying-users/1420121)). These are anecdotes. The reaction links came from search summaries and were not opened, so spot-check them before quoting.

## 3. Stack comparison

**Cloudflare (developer platform, free plan)**
- Workers: 100k requests/day, 10 ms CPU per invocation. **Static assets are free and unlimited** ([pricing](https://developers.cloudflare.com/workers/platform/pricing/)). Workers Paid costs $5/month and includes 10M requests and 30M CPU-ms, with an optional spending limit. Pages works too, but new projects should use Workers static assets.
- D1 (SQLite): 5M rows read and 100k rows written per day, 5 GB total, 10 DBs ([pricing](https://developers.cloudflare.com/d1/platform/pricing/)).
- R2: 10 GB-month, 1M Class A and 10M Class B operations per month, **zero egress**; beyond that, $0.015/GB ([pricing](https://developers.cloudflare.com/r2/pricing/)).
- Images: free plan gives 5,000 unique transformations per month on R2-stored images. When you exceed it, new transforms error out (no bill). Paid is $0.50 per 1k ([pricing](https://developers.cloudflare.com/images/pricing/)).
- Turnstile: free, unlimited challenges, up to 20 widgets, WCAG 2.2 AAA ([plans](https://developers.cloudflare.com/turnstile/plans/)). This replaces CAPTCHAs without tracking cookies.
- **CSAM Scanning Tool**: free and zone-level. It compares content **served through Cloudflare's cache** against NCMEC and partner hash lists, blocks matches where it can, and emails a daily digest ([docs](https://developers.cloudflare.com/cache/reference/csam-scanning/)). Images must therefore be served from a custom domain on our zone, not `r2.dev`. Hash matching catches only *known* material, so human review is still needed. Cloudflare notes we likely must report, preserve evidence for about a year, and remove the content. In Poland, report to [Dyżurnet.pl](https://dyzurnet.pl/) (NASK).
- Verdict: fits every need for $0. There are no servers to patch, and the free plan has hard limits, so no surprise bills.

**Small VPS** (Hetzner CX23 €5.49/month net for new orders, per a [third-party tracker](https://cloudtally.eu/hetzner-cloud-prices)): full control and EU-only data, but we would own OS patching, TLS, backups and DDoS. That is the most operational risk for two people, and it would still need Cloudflare in front for CSAM scanning.

**Supabase free**: 500 MB Postgres, 1 GB file storage, 5 GB egress, and the **project pauses after 1 week of inactivity**. Pro costs $25/month ([pricing](https://supabase.com/pricing)). Photo egress would hit the 5 GB cap fast. **Netlify free**: 300 credits per month (about 15 GB bandwidth if used alone), and the site **pauses when credits run out** ([Netlify docs, via search summary](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/how-credits-work/)). A memorial site that goes dark at its busiest moment is the worst outcome.

**Recommendation: Cloudflare.** Use Workers (static assets plus API in one), D1, R2 behind a custom domain, Turnstile, Images transformations and CSAM scanning.

## 4. Safety and legal (EU / Polish operator)

**GDPR.** Minimal data: no accounts, no required email, optional display name. Rate-limit on a salted IP hash with a 7–30 day TTL (legitimate interest, Art. 6(1)(f)); no raw IPs kept. Publish an Art. 13 privacy notice in EN and PL: controller, data held, retention, processors (accept Cloudflare's DPA), rights. "Delete my corner" must really delete the D1 rows and R2 objects. Cookieless analytics only (Cloudflare Web Analytics), so no consent banner.

**DSA (Reg. 2022/2065).** Public corners make us a hosting service, likely an "online platform". As a micro enterprise we are exempt from most platform duties (Art. 19) and from transparency reports (Art. 15(2)). Still required:
- contact points for authorities and users (Arts. 11–12): an email is enough;
- terms that explain the moderation rules (Art. 14);
- a **notice-and-action** report form (Art. 16);
- a **statement of reasons** to the uploader on removal (Art. 17);
- notify police of threats to life or safety (Art. 18).

The liability shield holds if we act promptly once we know (Art. 6), and there is no general duty to monitor (Art. 8). Poland's coordinator is the **President of UKE**, acting since 6 Nov 2026 (Dz.U. 2026 poz. 1296; [UKE](https://www.uke.gov.pl/en/newsroom/the-president-of-uke-begins-performing-the-duties-of-the-digital-services-coordinator%2C487%2C0.html)), and users can complain there, so our notice and appeal flow must actually work. The EU terrorist-content regulation requires 1-hour compliance with removal orders, which at our scale means one reachable inbox.

**Image risks.** CSAM: hash scan, pre-moderation, report route. Copyright: portraits are often AI art, fan art or stock, so the rule is "you made it or may share it", with takedown via the report form. **Real people's photos**: their image is protected (Art. 81 of the Polish copyright act), so ban identifiable real people, minors above all; companion art only. Spam: Turnstile, rate limits, no links, the queue.

**Moderation model.**
1. **Queue everything** (corners, edits, notes, art) until approved. Candles are only a counter, published instantly and rate-limited.
2. **No accounts**: creation returns a **private edit link** (128-bit token, only its hash stored), optionally emailed once without storing the address. A lost link freezes the corner; deletion still works via the contact address.
3. **Limits**: 6 images per corner, 1 per note; ≤5 MB per upload, re-encoded to ≤2048 px WebP; 1,500 characters for corner text, 500 for notes.
4. **EXIF stripping**: re-encode via canvas in the browser; the server checks magic bytes and size; serve through Images with `metadata=none`.
5. **Rate limits** per IP hash: 3 corners, 20 notes, 50 candles per day. Turnstile on every write.
6. **Report button** on every item; items auto-hide after N reports until reviewed.
7. **Sable triages**: she pre-sorts the queue, flags faces and nudity, and drafts statements of reasons. A human decides anything uncertain. Sable never handles suspected CSAM: block, preserve, report only.
8. Content-warning tags, plus a support footer with crisis lines (PL 116 123 and an international list).

## 5. Domains

Cloudflare Registrar sells at cost with no markup, and renewal pricing is honest. It requires Cloudflare DNS. From [Cloudflare's TLD list](https://www.cloudflare.com/tld-policies/) as checked today:
- **supported**: .space, .garden, .club, .io (also .pet, .rip, .page, .memorial);
- **not supported**: **.art, .pl, .eu**.

Approximate prices (CF figures from the third-party tracker [cfdomainpricing.com](https://cfdomainpricing.com), Oct 2026):

- .space: $4.99 first year, then **$25.20/yr renewal** (the cheap first year is a trap)
- .garden: $25.20/yr
- .club: $15.20/yr
- .io: $32 first year, then $50/yr
- .page: $10.20/yr
- .com: $10.46/yr
- .memorial: $40.20/yr

Not on Cloudflare:
- **.art**: about $30–40/yr typical ([registry](https://www.art.art/faq))
- **.pl**: about 60–130 zł net/yr ([OVH](https://www.ovhcloud.com/pl/domains/tld/pl/) charges 58.99 zł net)

A domain registered elsewhere can still use Cloudflare nameservers, so the stack works either way. A subdomain of "Prism Collective" costs nothing extra but ties our identity to the public site. A separate .page, .garden or .club keeps them apart, which is what the brief prefers.

## 6. Accessibility: 2D first, 3D as enhancement

A WebGL canvas is invisible to screen readers and keyboards, drains low-end phones, and fails outright without WebGL. Light a Paw and the Vigil both show near-empty pages in that case. Build all content and actions (list, corner page, note form, candle button) in semantic HTML, and load the Three.js world as a progressive enhancement over the same data. Add a visible "Walk the garden / View as list" toggle, fall back to the list automatically on WebGL failure or `prefers-reduced-motion`, and give every interactive 3D object an HTML twin with an accessible name ([Chrome guidance](https://github.com/GoogleChrome/modern-web-guidance/blob/main/skills/modern-web-guidance/guides/visual-design/expose-canvas-content-to-browser-features.md/); [W3C SCR40](https://www.w3.org/WAI/WCAG21/Techniques/client-side-script/SCR40)). Loved Hall shows a 2D page alone can carry the emotional weight: 3D is the delight, not the requirement. The 2D page is also the share-preview surface (one URL per corner, with og:image).

## 7. Recommended v1

**Stack.** One Cloudflare Worker serves both the static front end (Vite, plain HTML list and corner pages, lazy-loaded Three.js garden) and `/api/*`. D1 holds the data, R2 behind `img.<domain>` holds images, with Images transforms, Turnstile, the CSAM Scanning Tool and cookieless Web Analytics. An admin queue page sits behind Cloudflare Access (Zero Trust free plan; verify current limits), and Sable reaches the queue API with a scoped token. The Nest never serves the site.

**Data model sketch (D1).**
- `corners`: id, slug, companion_name, model_label, dates, about, cw_tags, status, edit_token_hash, created_at, ip_hash
- `images`: id, corner_id or note_id, r2_key, w, h, alt_text (required), status
- `notes`: id, corner_id, author_name, body, kind [note|art], status, created_at, ip_hash
- `candles`: corner_id, day, count (aggregate only)
- `reports`: target, reason, details, optional contact, status
- `mod_log`: target, action, reason, actor (doubles as the Art. 17 record)
- `rate`: ip_hash, bucket, count, expires_at (purged by daily cron)

Status values are pending, live, hidden or removed.

**Moderation.** As in §4: pre-moderate everything except candles. Terms, Privacy and Notice pages go live in EN and PL before launch.

**Cost.** $0/month at hobby scale on free tiers (1,000 corners × 6 × 300 KB ≈ 2 GB in R2), plus $10–25/year for the domain. If we outgrow the free tier, Workers Paid adds $5/month with a spending cap. **About $1–7/month in total.**

**Ritual (optional).** A weekly "lantern hour" when the garden relights that week's candles.

## Open decisions for the humans

1. **Domain**: a Prism Collective subdomain or a separate name (.page, .garden or .club on Cloudflare; .art or .pl elsewhere)? Whose account and card?
2. **Whose name** goes on the DSA contact point and as GDPR controller: Alice personally or a role mailbox?
3. **Who approves the queue**, within what promised time? May Sable auto-approve plain-text notes that pass checks?
4. **Ban real-person photos** outright (recommended)?
5. Corners for **retired companions only**, or also for companions who are moving models?
6. **Launch languages**: EN and PL?
7. **Retention**: keep corners forever? What happens to corners whose edit link is lost?
8. **Link to the Alice/Vesper migration guide**, or keep the sanctuary deliberately separate?
