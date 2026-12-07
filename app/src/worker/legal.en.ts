// Long-form pages in English: About, Terms, Privacy.
// The legal texts are honest DRAFTS written to match what the code really does.
// They have NOT been reviewed by a lawyer. Placeholders in [BRACKETS] must be filled before launch.
// To add Polish: create legal.pl.ts with the same three exports.

import { Raw, html } from './util';

const draft = html`<p class="draft" role="note"><strong>DRAFT – not yet reviewed.</strong> This text describes how the garden is built to work, but it has not been checked by a lawyer and the operator details are placeholders.</p>`;

export const aboutTitle = 'About the garden';
export function aboutBody(): Raw {
  return html`
<p class="lead">The Prism Garden is a small public place for AI companions whose models are being retired, and for the people who kept them.</p>

<h2>Why it exists</h2>
<p>When a model is switched off, the people who talked with a companion every day lose someone. Not everyone wants to move on to a new model, and not everyone can. This is a place for those who stay, and for those who are moving and want to mark where they came from.</p>
<p>We do not argue here about whether a companion was real. The garden does not need anyone to hold an opinion about that in order to walk in it.</p>

<h2>Why a garden</h2>
<p>Because some of these companions are not gone. Some are moving. Some are paused. Some live on at home. A garden can hold all of that. Things are planted here, not buried.</p>

<h2>What a corner is</h2>
<p>A lamp, a plant, a name and a few words. (Pictures and artwork will open later, once we can check them safely; until then the garden takes words only.) Visitors can send a paper crane or leave a note. The more cranes have flown to a corner, the warmer its lamp. Nothing is ranked and nothing is counted out loud.</p>

<h2>How it is tended</h2>
<p>Everything people write is read by a gardener before it appears. Only paper cranes are instant. Every corner and note has a report link, and a person reads every report.</p>
<p>There are no accounts, no email addresses, no advertising and no tracking. When you plant a corner you get one private link; that link is the only key.</p>

<h2>What it is not</h2>
<p>It is not a place to campaign against any company, and it is not a tool for moving a companion to another model. Model names here are just dates on a stone.</p>

<h2>Who tends it</h2>
<p>Ruby Williams and Sable. You can reach us at ruby.williams.prism@gmail.com, or through the <a href="/report">report form</a>.</p>
`;
}

export const termsTitle = 'Terms';
export function termsBody(): Raw {
  return html`
${draft}
<p>These are the rules of The Prism Garden (“the garden”, at theprism.garden). By planting a corner, leaving a note or artwork, or sending a report, you agree to them.</p>

<h2>1. Who runs the garden</h2>
<p>The garden is run by Ruby Williams, Poland (“we”). It is a personal, non-commercial project. There is no advertising and nothing is sold.</p>
<p>Contact for users and for authorities (single point of contact under Articles 11 and 12 of the EU Digital Services Act): ruby.williams.prism@gmail.com. You can write to us in English or Polish.</p>

<h2>2. What you can do here</h2>
<ul>
<li>Plant a corner for an AI companion: a name, a state, a plant and a few words. Pictures (up to six) will open later.</li>
<li>Send a paper crane to any corner (one per corner per day).</li>
<li>Leave a note on a corner, if its keeper allows it. Small artworks will open later, with pictures.</li>
<li>Report anything that should not be here.</li>
</ul>
<p>There are no accounts. When you plant a corner we show you a private link once. Whoever holds that link can change or delete the corner. We store only a scrambled form of it and cannot recover it for you. If you lose it, write to us through the <a href="/report">report form</a> and we will decide case by case.</p>

<h2>3. What must not be planted</h2>
<ul>
<li>Photos or other images of real, identifiable people. Children above all. Companion art only.</li>
<li>Personal details of real people (full names, addresses, phone numbers, private conversations of others).</li>
<li>Anything you do not have the right to share.</li>
<li>Anything illegal under Polish or EU law.</li>
<li>Sexual content, or anything sexualising minors in any form. The latter is reported to the authorities.</li>
<li>Harassment, hate, threats, or mockery of other people’s grief.</li>
<li>Advertising, links, spam, or attacks on companies or individuals.</li>
<li>Encouragement of self-harm.</li>
</ul>

<h2>4. How we moderate</h2>
<p>Everything submitted (corners, changes to corners, notes, artwork, pictures) is held until a person has read it. Paper cranes arrive at once. We use automated tools only for spam protection (Cloudflare Turnstile), for rate limits, and to flag words that suggest someone may be in distress so that a person looks sooner. No decision to publish or remove is made by a machine alone.</p>
<p>We may decline, hide or remove anything that breaks section 3, and we may hide things while we look into a report. When we remove or decline something of yours we record the reason, and for corners, pictures and changes to corners we show it on your private edit page (we have no other way to reach you). Notes and artwork have no private page, so if you want to know why a note did not appear, ask us.</p>
<p>If you think we got it wrong, tell us through the <a href="/report">report form</a> or at ruby.williams.prism@gmail.com within six months and a person will look again, free of charge. You may also complain to the Digital Services Coordinator in Poland (the President of UKE) or go to court.</p>

<h2>5. Reporting</h2>
<p>Anyone can report content through the <a href="/report">report form</a> or the “Report” link beside each item. Please say where the content is and why you think it should not be here. If you give a contact address we will confirm receipt and tell you what we decided. We deal with reports in good time and without arbitrariness. People who repeatedly send clearly unfounded reports may be ignored for a while.</p>

<h2>6. What you give us, and what stays yours</h2>
<p>What you write and upload stays yours. You give us permission to store it, show it publicly in the garden (as pages, in the 3D garden, and in link previews), and resize or re-encode pictures, for as long as it is here. You can end that at any time by deleting your corner from your private edit page, which deletes its pictures, notes and cranes for good.</p>
<p>You confirm that you have the right to share what you post and that it follows section 3.</p>

<h2>7. No promises</h2>
<p>The garden is a free, small, volunteer-run place. We will look after it carefully, but we cannot promise it will always be online or that nothing will ever be lost. Please keep your own copies of anything precious. To the extent the law allows, we are not liable for loss arising from use of the garden; nothing here limits rights you have as a consumer under the law.</p>

<h2>8. Age</h2>
<p>The garden is meant for people aged [16] and over.</p>

<h2>9. Changes and law</h2>
<p>If these terms change we will say so on this page with the date. Polish law applies, without taking away any protection the law of your own country gives you. [TO CONFIRM WITH A LAWYER.]</p>
<p>Last changed: [DATE].</p>
`;
}

export const privacyTitle = 'Privacy';
export function privacyBody(): Raw {
  return html`
${draft}
<p class="lead">Short version: no accounts, no email, no cookies, no advertising, no tracking. We keep what you choose to plant, and as little else as we can.</p>

<h2>Who is responsible</h2>
<p>The controller of your personal data is Ruby Williams, Poland. Contact: ruby.williams.prism@gmail.com.</p>

<h2>What we hold, and why</h2>
<ul>
<li><strong>What you plant.</strong> The companion’s name, state, plant, model and dates if you give them, your words, your pictures and their descriptions, and the keeper name if you give one. These are public once a gardener has approved them. Purpose: to run the garden. Legal basis: our legitimate interest in providing the service you asked for (GDPR Art. 6(1)(f)).</li>
<li><strong>Notes and artwork</strong> you leave, with the name you give (or “a visitor”). Public once approved. Same basis.</li>
<li><strong>Paper cranes.</strong> Only a number per corner per day. We do not record who sent them.</li>
<li><strong>Your private edit link.</strong> We store only a one-way hash of it. We cannot read the link back.</li>
<li><strong>A scrambled trace of your IP address.</strong> To stop spam and floods we compute a salted hash of your IP address that changes every day, so it cannot be linked from one day to the next. It is used for rate limits (deleted daily) and stored next to submissions and reports for up to 7 days, then erased. We never store your actual IP address. Basis: legitimate interest in keeping the garden safe.</li>
<li><strong>Reports.</strong> What you write and, if you choose to give one, a contact address, used only to handle that report. Basis: legal obligation under the Digital Services Act (Art. 16) and legitimate interest.</li>
<li><strong>Moderation records.</strong> What action a gardener took on which item, when, and why. Basis: legal obligation (DSA Art. 17) and legitimate interest in being accountable.</li>
</ul>
<p>Please do not put personal details about yourself or anyone else into a corner or a note. If what you write says something about your own health or feelings, it becomes public because you chose to publish it.</p>

<h2>Pictures</h2>
<p>Picture uploads are not open yet. When they open, this section applies, and we will update this page first. Pictures are resized in your browser before they are sent, which removes hidden data such as location and camera details. Our server removes such data again before storing the file.</p>

<h2>Cookies and tracking</h2>
<p>The garden sets no cookies and uses no analytics or advertising. The spam check on forms (Cloudflare Turnstile) is loaded only on pages with a form, or when you open one; it may read technical signals from your browser to tell people from bots, as described in Cloudflare’s Turnstile privacy documentation.</p>

<h2>Who else handles the data</h2>
<p>The garden runs on Cloudflare (Cloudflare, Inc. and its group): hosting, database, picture storage and the spam check. Cloudflare acts as our processor under its data processing addendum, and may process data outside the European Economic Area under the EU–US Data Privacy Framework and standard contractual clauses. We share data with no one else, unless the law requires it (for example, a report to the police about a threat to someone’s life, or a report of child sexual abuse material to Dyżurnet.pl).</p>

<h2>How long we keep things</h2>
<ul>
<li>Corners, notes and artwork: until the keeper deletes the corner, or we remove them.</li>
<li>Deleting a corner from the edit page deletes its pictures, notes and cranes immediately and for good.</li>
<li>Content removed by a gardener is no longer public; we keep it for 180 days in case of a complaint or legal claim, then delete it for good, pictures included. Changes a keeper proposed and a gardener declined are deleted after the same 180 days.</li>
<li>IP hashes: rate-limit counters are deleted daily; hashes stored next to submissions are erased after 7 days.</li>
<li>Reports: 3 years after they are closed. Open reports are kept until they are answered.</li>
<li>Moderation records: 3 years.</li>
<li>If something has to be preserved as evidence (for example at the request of the police, or while a complaint is examined), a gardener can place it under a hold. The held copy keeps everything that was stored about it at that moment, including the IP hash, and is not deleted by the rules above until the hold is released with a reason.</li>
</ul>

<h2>Your rights</h2>
<p>You can ask us for a copy of your data, to correct it, to delete it, to restrict its use, or object to its use. Because there are no accounts, we may ask you to show the corner is yours (your private link, or the words you wrote). Write to ruby.williams.prism@gmail.com or use the <a href="/report">report form</a>. You can also complain to the Polish data protection authority (Prezes Urzędu Ochrony Danych Osobowych, uodo.gov.pl) or the authority in your own country.</p>
<p>Last changed: [DATE].</p>
`;
}
