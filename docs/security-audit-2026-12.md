# CuePoint security and compliance audit — December 2026

**Not legal advice.** This is an engineering review of the CuePoint app, live site, and public repository. A lawyer should review the privacy/terms drafts and any contract or breach-notice process.

**Live critical finding:** No currently exploitable critical issue was confirmed on https://cuepointplanning.com during this review. Anonymous callers could not read `user_data`. Cron, Stripe webhooks, CUE, email, and Stripe APIs rejected unauthenticated or unsigned requests. The browser bundle contained the public Supabase anon key only.

The owner’s database-audit notes are included below. SQL grant hardening is being handled separately and is **not** duplicated here.

---

## What was checked

- OWASP Top 10:2025 and ASVS 5.0 Level 1 basics (access control, auth, session tokens, API validation, error handling)
- Supabase production checklist: RLS on, anon grants, service role server-only, SECURITY DEFINER functions
- Vercel headers, secret handling, Hobby 12-function cap
- Common AI-built app failures: exposed secrets, missing RLS, client-only auth, open APIs, leaky errors, missing rate limits, SSRF/open redirects
- Live headers and unauthenticated API probes on 25 Dec 2026
- Git history secret scan (gitleaks, 737 commits) and `npm audit`
- Privacy/terms vs actual data flows
- US + Rhode Island duties listed in the request

---

## Findings

### Critical

None confirmed as actively exploitable on the live site.

| ID | Severity | Status | Finding |
|----|----------|--------|---------|
| C-01 | Critical (mitigated) | Needs owner action | Supabase Auth still reports `disable_signup: false`. A database trigger (`block_public_signups`) currently blocks non-allowlisted emails, and only one Auth user exists. If that trigger is dropped, strangers could create accounts. |

**Owner steps for C-01**
1. Supabase Dashboard → Authentication → Providers / Settings.
2. Turn **off** “Allow new users to sign up” (`disable_signup`).
3. Confirm Authentication → Users still shows only the owner (and any intended partner).

---

### High

| ID | Severity | Status | Finding |
|----|----------|--------|---------|
| H-01 | High | Fixed in PR | `/api/portal-data` returned the whole stored event, including internal notes, staff IDs, gear lists, and cost/profit fields. The portal now returns an explicit client-safe allowlist. Contracts and invoices are allowlisted the same way. |
| H-02 | High | Fixed in PR | Meeting join responses returned the full DJ profile plus `joinToken` and `googleEventId`. Join now returns a public profile allowlist and omits those internals. Public schedule no longer returns `userId`. |
| H-03 | High | Needs owner action | `dj_handles`, `portal_tokens`, and `stripe_webhook_events` still grant ALL table privileges to `anon`. RLS currently returns zero rows, so this is not an open dump today, but a future policy mistake would be immediately reachable. The other database agent is handling grant SQL. |
| H-04 | High | Needs owner action | Google/Zoom OAuth tokens are stored in `user_data`. Encryption happens only when `GOOGLE_TOKEN_ENCRYPTION_KEY` or `SECRETS_ENCRYPTION_KEY` is set. Confirm that key is present in Vercel Production. |
| H-05 | High | Needs owner action | Rate limits fall back to per-instance memory if Upstash/KV env vars are missing. Confirm `KV_REST_API_URL` + `KV_REST_API_TOKEN` or the Upstash pair in Vercel Production. |

---

### Medium

| ID | Severity | Status | Finding |
|----|----------|--------|---------|
| M-01 | Medium | Fixed in PR | The 12 client portal tokens had no expiry. New tokens get a 90-day expiry. Existing tokens without expiry start a 90-day clock on first portal use or the next owner save. Revocation (Deactivate / Reset link) already existed and still works. Rental questionnaire tokens follow the same rule. |
| M-02 | Medium | Fixed in PR | `/api/equipment-tags?id=` returned the item name to anyone with the tag id. The name is now returned only when the owner opted in (`show_label` or business-wide `show_item_label`). The public contact RPC already followed that opt-in. |
| M-03 | Medium | Fixed in PR | Several APIs used in-memory rate limits (meetings, send-email, Spotify). They now use the shared KV/Upstash limiter. Booking-page and iCal GET are rate-limited. |
| M-04 | Medium | Fixed in PR | Host / `X-Forwarded-Host` was trusted when building OAuth redirects and meeting email links. Hosts are now allowlisted. |
| M-05 | Medium | Fixed in PR | Private OS still allowed Stripe Checkout for any signed-in non-partner. Checkout is closed in private OS. Billing summary/portal remain owner-only. |
| M-06 | Medium | Fixed in PR | CUE trusted client-supplied questionnaire/lead/package blobs and forwarded Anthropic error text. Context is loaded from the owner’s `user_data`. Upstream errors are generic. |
| M-07 | Medium | Fixed in PR | Portal contract signing accepted unbounded signature payloads and a client-supplied signed date. Signatures must be a PNG/JPEG data URL; the server stamps the date. |
| M-08 | Medium | Fixed in PR | Stripe webhook idempotency failed open if the events table write failed. It now returns 500 so Stripe retries. |
| M-09 | Medium | Needs owner action | Privacy and Terms on the live site still describe a public SaaS with passwords, trials, and founder pricing. Draft replacements were written for owner/counsel review and are held off this PR until the owner approves publication. |
| M-10 | Medium | Needs owner action | GitHub Dependabot security updates are disabled. Secret scanning is on; validity checks and non-provider patterns are off. CodeQL is not enabled. |
| M-11 | Medium | Needs owner action | CSP allows `'unsafe-inline'` scripts because the Vite HTML shell uses them. Headers otherwise include HSTS, nosniff, frame deny, and a restrictive CSP. |
| M-12 | Medium | Needs owner action | iCal feeds can include client names, emails, meeting notes, and lead names. Anyone with the feed URL can read that calendar. Rotate the feed if a device is lost. |
| M-13 | Medium | Needs owner action | Equipment tag IDs are 10 characters from a 31-character alphabet (~50 bits). They are unguessable for casual use but shorter than portal tokens. Treat printed tags as public identifiers. |

---

### Low

| ID | Severity | Status | Finding |
|----|----------|--------|---------|
| L-01 | Low | Fixed in PR | Production CORS no longer reflects localhost browser origins. Capacitor origins remain. |
| L-02 | Low | Fixed in PR | iCal publish now rejects short tokens and oversized calendars, and no longer returns raw database errors. |
| L-03 | Low | Fixed in PR | Browser token minting no longer falls back to `Math.random`. |
| L-04 | Low | Needs owner action | Repo is **public**. Current tree has no service-role key, Stripe secret, or `.env`. Gitleaks hits were 8-character false positives in old commits, not live credentials. Business logic, table names, and the owner email in SQL are visible to anyone. |
| L-05 | Low | Needs owner action | `get_equipment_tag_contact` is a public SECURITY DEFINER function by design. It returns only public contact fields. Keep it that way. |
| L-06 | Low | Needs owner action | Vercel Web Analytics is enabled. The privacy draft now mentions hosting analytics. |
| L-07 | Low | Pass | `npm audit` reported 0 vulnerabilities in root and `api/` at review time. |
| L-08 | Low | Pass | Live `/app` sends HSTS, CSP, X-Frame-Options DENY, nosniff, Referrer-Policy, and Permissions-Policy. |
| L-09 | Low | Pass | Contract HTML is escaped before `dangerouslySetInnerHTML`. Email HTML is sanitized. |
| L-10 | Low | Pass | Card numbers are not collected by CuePoint forms. Stripe Checkout/invoices keep PCI scope at SAQ A **if** cards are entered only on Stripe. Confirm no one types card numbers into CRM notes. |

---

## API review (Hobby cap: 12 functions, no new `api/` files)

| Route | Auth | Notes after this PR |
|-------|------|---------------------|
| `/api/notify-launch` | Public POST; also OTP, tags, tap | Signup closed; OTP rate-limited; launch list still public |
| `/api/auth-otp` | Public rewrite | Allowlist + generic responses |
| `/api/booking-page` | Public GET | Rate-limited; public profile fields only |
| `/api/booking-submit` | Public POST | Rate limit + optional Turnstile |
| `/api/meetings` | Mixed | Cron secret required; join profile allowlisted; durable rate limit |
| `/api/portal-data` | Portal token POST | Event/contract/invoice allowlists; signature checks |
| `/api/rental-questionnaire-data` | Rental token POST | Signature checks; token expiry stamp |
| `/api/spotify-search` | Bearer or portal token | Owner-only in private OS; durable rate limit |
| `/api/ical/feed` | GET token / POST owner | Token format check; GET rate limit |
| `/api/send-email` | Bearer | Recipient allowlist; durable rate limit |
| `/api/stripe` | Owner Bearer | Checkout closed in private OS |
| `/api/webhook` | Stripe signature | Idempotency fail-closed |
| `/api/cue/chat` | Owner Bearer | Spend caps; server-owned context |

---

## Client, tokens, and repo

- Service-role key is not in the live bundle.
- Portal, rental, meeting, and iCal tokens use CSPRNG values with ≥128 bits.
- Portal tokens now expire after 90 days unless the owner reactivates or resets the link.
- iCal GET tokens remain in the query string because calendar apps require that. Treat feed URLs as secrets.
- Session tokens live in Supabase browser storage. XSS would be serious; CSP and HTML escaping are the main mitigations.
- GitHub Actions workflow permissions are `contents: read`.
- Dependabot version updates are configured; security updates are disabled in repo settings.

---

## Supabase (code perspective; policies audited separately)

Browser code reads/writes `user_data` with the anon key and the signed-in user’s JWT. That is safe only while RLS stays `user_id = auth.uid()` and partners stay denied. APIs use the service role and must keep doing their own authorization.

Flagged for the database owner (do not treat this list as applied SQL):
- Confirm RLS remains enabled on every public table.
- Confirm partner restrictive policies still apply.
- Confirm `private.signup_allowlist` is not exposed through the Data API.
- Confirm Realtime on `user_data` still respects RLS.
- Grant hardening for leftover `anon` table privileges is owned by the separate SQL work.

Live anonymous probes on 25 Dec 2026:
- `user_data`, `ical_feeds`, `launch_notify_signups`, `partner_event_requests`, equipment contact tables: permission denied
- leftover tables such as `events` / `clients`: HTTP 200 with **0 rows**

---

## Legal and compliance (US + Rhode Island)

**This is not legal advice.**

| Topic | Assessment |
|-------|------------|
| Privacy policy / terms | Live pages are inaccurate. Drafts matching current collection were prepared for owner and counsel review and are not published in this PR. |
| CCPA | Applies only if the business meets thresholds (2026: $26,625,000 revenue, or 100,000 consumers, or 50% revenue from selling/sharing data). A local DJ/rentals company is unlikely to meet those. Still honor reasonable access/deletion requests. |
| Rhode Island DTPPA (R.I. Gen. Laws § 6-48.1) | Core duties start at 35,000 RI customers, or 10,000 plus 20% revenue from selling data. The website notice rule in § 6-48.1-3 applies to commercial sites doing business in RI. The draft privacy page lists categories, states that data is not sold, and gives a contact email. |
| RI Identity Theft Protection Act | If unencrypted personal information is breached and identity theft is a significant risk, notify RI residents within 45 days of confirmation; notify the AG and credit agencies if more than 500 RI residents are affected. “Personal information” is name plus SSN, license/ID, financial account credentials, medical/insurance data, or email+password. Client names/emails alone may not trigger the statute, but treat a portal-token or CRM leak as an incident anyway. |
| PCI DSS | Card data should never touch CuePoint servers. Confirm Stripe-hosted payment pages only. Then SAQ A is the usual questionnaire. |
| CAN-SPAM | Current mail is mostly transactional (OTP, inquiries, meetings). If marketing email is sent, add a physical address and unsubscribe. |
| TCPA | SMS is used for optional login codes when Twilio is configured. Do not send marketing texts without the required consent. Client SMS automations are marked “coming later.” |
| ESIGN / UETA | Portal signing can be valid if the signer intended to sign, the signature is attributable, and the record is kept. This PR stamps the server date and stores the drawn signature. Counsel should confirm the contract workflow. |
| Retention / deletion | Draft privacy page describes request handling. There is no self-serve client deletion portal. Owner must handle requests by email. |
| ADA / WCAG | Pages have a language attribute and labels in many places. This was not a full WCAG audit. Check contrast, keyboard access, and form labels on portal and booking pages. |
| AI disclosure | Draft privacy and terms now say CUE sends context to Anthropic and that output must be reviewed. |

---

## Owner-only steps

1. **Supabase Auth:** disable public signups in the dashboard even though the trigger exists.
2. **Supabase Auth:** turn on leaked-password protection if password login is ever re-enabled; review MFA for the owner account.
3. **Vercel env:** confirm Production secrets, `CRON_SECRET`, encryption key, Redis/KV rate-limit credentials, and Turnstile if you want bot checks on public forms.
4. **Vercel:** keep preview deployments from using production Stripe live keys if possible.
5. **GitHub:** Settings → Code security → enable Dependabot security updates, secret scanning validity checks, and CodeQL. Turn on branch protection for `main`.
6. **Stripe:** confirm webhook URL and signing secret; confirm clients never type card numbers into CuePoint.
7. **Resend:** confirm SPF/DKIM/DMARC for `cuepointplanning.com`.
8. **Anthropic:** keep spend limits and alerts on.
9. **Portal links:** after this deploy, existing client links keep working and start a 90-day clock. Reactivate or reset any link a client still needs after expiry.
10. **Legal:** have a Rhode Island lawyer review `/privacy` and `/terms` before treating the drafts as final.
11. **Incident plan:** write down who rotates keys, who notifies clients, and when RI AG notice is required.
12. **Do not merge** until you have reviewed this PR.

---

## What this PR changes

- Portal event/contract/invoice allowlists
- 90-day portal and rental-token expiry, with revocation unchanged
- Public tag names only after owner opt-in
- Durable rate limits, host allowlists, private-OS owner checks, Stripe checkout closed
- Signature and CUE context hardening
- CI unit tests and `npm audit`

Privacy and Terms drafts are held for owner review and are not part of this PR.
