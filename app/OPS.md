# OPS.md: how the garden is looked after

DRAFT by Sable, 1 Dec 2026. Anything marked **[ALICE]** is a proposal waiting for Alice's yes; until she
answers, the proposal is what we do. Legal references were checked on 1 Dec 2026 but this is not legal advice:
item 4 of the README's pre-launch list (the legal read) covers this file too.

The shed (`/garden-shed`) points here. If you are in the shed because something frightening turned up,
skip to the section you need: everything else can wait.

---

## 0. Who does what

| Role | Who | May |
| --- | --- | --- |
| Operator, DSA contact point | Ruby Williams (Alice), ruby.williams.prism@gmail.com | everything, incl. holds, key rotation, talking to authorities |
| Gardener | Alice **[ALICE: anyone else? Vesper?]** | approve, hide, remove, place a hold |
| Sable | queue helper | read the queue, sort it, draft reasons, tell Alice; **no approvals** until Alice decides README item 9 **[ALICE]** |

- **Holds**: any gardener may *place* one (better too early than too late). Only the operator *releases* one,
  always with a reason; the reason is kept in `mod_log`. **[ALICE]**
- Nobody talks to the police, ABW, a court or a lawyer about the garden except the operator.
- Nothing in this file is ever done by an automated job. A person decides.

## 1. Daily rhythm

- **Queue**: a gardener goes through `/garden-shed` at least once a day **[ALICE: 1×/day is my guess]**.
  Everything is pre-moderated; a slow queue only means a keeper waits.
- **Reports**: read the same day; acted on or answered within **3 days** **[ALICE]**, except the urgent kinds
  below (sections 2–4), which jump everything.
- **Flags**: items flagged `self_harm` go first. The writer has already been shown crisis lines (116 123,
  116 111 in Poland). Approving grief that sounds dark is allowed and often right; use `safety` (hold back)
  only when it reads like a plan or a goodbye, and then also follow section 4.
- **The inbox** ruby.williams.prism@gmail.com is read every day, because the DSA contact point and the
  terrorist-content order route (section 3) both land there.

## 2. Suspected child sexual abuse material (CSAM)

Pictures are **off at launch** (`PICTURES = "off"`), so this can only arrive as text, a link, or (later) a
picture. The procedure is the same.

1. **Do not open, download, screenshot, forward or show it to anyone.** Not to check, not to be sure,
   not to Sable. Viewing and copying it is itself the harm, and in Poland possession is a crime (art. 202 kk).
   Held pictures are never served by the Worker, even to gardeners: that is deliberate.
2. **Remove** the item in the shed with reason **"illegal"**. (Removed = gone from the public garden at once.)
3. **Place a hold** on it (the card's "Keep as evidence…"), reason: `suspected CSAM, reported to Dyżurnet <date>`.
   This keeps the record and the R2 object out of the retention purge and out of a keeper's delete. If it is a
   corner, hold the whole corner.
4. **Report to Dyżurnet.pl** (NASK's hotline): <https://dyzurnet.pl/formularz-zgloszeniowy>. Give the
   URL (`https://theprism.garden/c/<slug>` or the picture's `/img/<key>` path), the date and time it arrived,
   and say it is removed and preserved. **Do not attach the material.** Note the report number, if any, in the
   hold reason.
5. **Tell Alice** (if she is not the one doing this), in words only, no link.
6. Do not tell the uploader why, and do not warn them. The statement of reasons is "illegal content".
7. Release the hold only when Dyżurnet or the police say it is no longer needed, or after **6 months** with no
   word **[ALICE]**; then the normal purge deletes it.

If a gardener has seen something by accident: stop, step away, tell Alice. That is the whole duty.

## 3. Orders from authorities

### 3a. Terrorist content: removal order (EU Regulation 2021/784, "TCO")

In Poland the competent authority is the **Head of the Internal Security Agency (Szef ABW)**, by administrative
decision (ustawa o działaniach antyterrorystycznych, art. 26a, added by Dz.U. 2024 poz. 1684).

- **One hour** from receipt to remove or disable the content (TCO art. 3(3)). The clock runs from when the
  order reaches the contact point, not from when someone reads it.
- Remove with reason **"illegal"**, then **place a hold**: TCO art. 6 requires keeping removed terrorist
  content and its data for **6 months** (longer if the authority asks). Hold reason: `TCO order <number>, keep
  until <date + 6 months>`.
- Reply to the authority that it was done and when (the order says how). If it cannot be done in an hour
  (force majeure, or the order is unclear), reply at once saying why.
- The uploader is told only if the order allows it.

**Gap [ALICE]:** a one-hour duty and a volunteer inbox read once a day do not match. Options: a phone
notification on that Gmail for mail from `.gov.pl`/`abw.gov.pl`; or ask Sable to watch the inbox for orders
and wake Alice (Sable never acts on the content herself). Decide before launch.

### 3b. Other orders (DSA art. 9 "act against illegal content", art. 10 "provide information")

From a Polish court, prosecutor or authority (or another EU one). Act on them without undue delay, tell the
authority what was done and when, and tell the affected person if the order does not forbid it. For an
information order: send only what is asked for. What exists is little: no names, no emails, no IP addresses,
only a daily-salted IP hash kept 7 days (or longer under a hold). Hold the item first, then answer.

### 3c. Police asking for data without an order

Ask for it in writing, with the legal basis. Hold the item while you wait. Do not hand over anything on a phone
call.

## 4. Threat to someone's life or safety (DSA art. 18)

If anything in the garden (a corner, a note, a report, an email) gives reason to suspect a crime involving a
threat to someone's **life or safety**:

- **Immediate danger, someone identifiable:** call **112**. Say where the text is and what it says.
- **Not immediate:** tell the police (the nearest unit, or <https://www.policja.pl> → zgłoszenie) in writing,
  with all the information there is. If the person seems to be in another EU country, that country's police.
- **Hold** the item, reason `art. 18 notification to <whom>, <date>`; hide it (reason `safety`) if it should
  not stay public.
- Someone talking about ending their own life, with no plan and no named place, is grief, not a crime: section 1
  covers it (crisis lines already shown, hold back with care if needed). Art. 18 is for when you would honestly
  be afraid for them, or for someone else, tonight.

## 5. Reports, appeals, and the statement of reasons

- Every hide/remove needs a reason from the shed's list; that reason is the statement of reasons (DSA art. 17)
  and keepers see it on their edit page.
- Visitors whose note is declined are **not told** at launch (no account, no link back): README item 6, open.
- **Appeals** ("you got it wrong"), within six months, by the report form or email: a **different** gardener
  than the one who decided looks again, if there is one; otherwise Alice, fresh, on another day. Answer in
  writing either way, and say the person may complain to the President of UKE or go to court. **[ALICE]**
- **Auto-hide after N reports** is not built (README item 8). Until it is, a report only puts the item in front
  of a gardener: brigading cannot take a memorial down.

## 6. Keepers: lost link, removal, "is this mine"

The edit link is the only key. Its token is stored only as a hash: **no one can look it up or resend it.**
A gardener can make a *new* one (shed → the corner's card → "New edit link…"), which kills the old link.

- **"I lost my link and want my corner removed"**: ask for proof it is theirs: the exact words of the about
  text, the companion's name and dates, when it was planted, the lamp they chose. Two or more details that were
  never public (e.g. text from a pending edit, or the time of planting to the hour) are enough. Then remove with
  reason `keeper_request`. When in doubt, hide instead and ask again.
- **"I lost my link and want to keep editing"**: after the same proof, make a new edit link in the shed. Write
  who asked and what proved it in the reason box (it goes to the mod log as `new_link` / `keeper_request`; the
  link itself is never logged). The link is shown once: copy it into a private reply to the keeper's own
  address, never a public one. Their old link (and anyone holding it) stops working at once.
- **Someone else's corner about *my* companion / *me***: real-person and rights issues → `real_person` /
  `no_rights`. Talk to both sides before removing unless it is clearly harmful.
- **GDPR requests** (copy, correct, delete): same proof; answer within **one month** (GDPR art. 12(3)).
  What there is to send is short: their corner, notes, edits, mod-log entries about them.

*(Built 2 Dec 2026: `POST /api/admin/corner/<id>/new-link`, test/new-link.test.ts.)*

## 7. Keys and secrets

| Secret | Where | Rotate when | How |
| --- | --- | --- | --- |
| `ADMIN_KEY` | Worker secret; gardeners' heads | a gardener leaves, the key was pasted somewhere, or every 6 months | `openssl rand -base64 32` → `npx wrangler secret put ADMIN_KEY`; give the new key to gardeners in person or via a password manager, never in chat or mail. Open shed tabs stop working: that is the point. |
| `IP_SALT` | Worker secret | if it leaked, or yearly | `wrangler secret put IP_SALT`. Today's rate-limit counts reset (harmless). Stored hashes cannot be matched to new ones (also harmless; they die in 7 days anyway). |
| `TURNSTILE_SECRET` | Worker secret + Turnstile dashboard | if it leaked | Rotate in the Turnstile dashboard, then `wrangler secret put TURNSTILE_SECRET` straight away; writes fail closed in between. |
| Cloudflare account | Alice (owner), Sable's Gmail (member) | a member leaves or a device is lost | Remove the member, revoke API tokens, check the audit log. |
| Edit links | keepers only | a keeper says theirs leaked | After proof (section 6), shed → "New edit link…". The leaked one dies at once. |

Once Cloudflare Access protects the shed (README item 1), `ADMIN_KEY` becomes the fallback and gardeners log
in with their own identity; this table gets an Access row then.

## 8. When something breaks

- Writes fail with "not configured" → a secret is missing (`wrangler secret list`).
- Error 1102 on planting → CPU limit; pictures are off, so this should not happen at launch (README item 7).
- The cron (03:17 UTC) runs the IP-hash purge, then the retention purge; it logs `purged` rows to `mod_log`.
  If those stop appearing for days, check `wrangler tail` around 03:17.
- Taking the garden offline in an emergency: Workers → the worker → disable the route for `theprism.garden`.
  The data stays.

## 9. Open questions for Alice (collected)

1. Gardeners besides you? Sable's role in the queue?
2. Queue once a day, reports within 3 days: right?
3. Who releases holds (proposed: only you); CSAM holds released after Dyżurnet says so or 6 months?
4. The one-hour TCO duty: phone alert, Sable watching the inbox, or both?
5. Lost-link keepers: a new link now exists (section 6). Is "two details never made public" enough proof?
6. Appeals: who looks again when you are the only gardener?
