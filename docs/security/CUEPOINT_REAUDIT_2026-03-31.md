# CuePoint Security Re-Audit (2026-03-31)

Follow-up to `CUEPOINT_SECURITY_AUDIT.md`. Several findings marked FIXED in the prior audit had **regressed or were never wired** into production code. This pass repaired those gaps in-repo.

## Verdict

**Code hardening landed.** Internal production readiness still depends on **manual** Supabase RLS apply (`supabase/rls-private-os.sql`) and env (`CRON_SECRET`, `ADMIN_NOTIFY_EMAIL`, Upstash, encryption keys).

## Fixed this pass

| ID | Issue | Fix |
|----|-------|-----|
| F-04 | Cron trusted `x-vercel-cron` / `?reminders=1` without secret | `meetings.js` uses `isCronAuthorized` only |
| F-05 | Meet link host allowlist unused | Owner PATCH validates `isAllowedMeetLink` |
| F-06 | `findDjByHandle` sole-user fallback | Exact handle resolve via `djHandles`; no fallback |
| F-07 | Stripe force `email_confirm` on billing email | Metadata-only billing email; no force-confirm |
| F-13 | Public signup still callable | Private OS blocks `create` in OTP API; UI invite-only |
| F-15 | `send-email` raw HTML | Uses `resolveEmailHtml` sanitizer |
| F-16 / F-23 | Hardcoded Gmail + unescaped launch email | `ADMIN_NOTIFY_EMAIL` + `escHtml` |
| F-20 | Meetings CORS `*` | Shared `applyCors` allowlist only |
| F-21 | No security headers | HSTS / XFO / nosniff / CSP in `vercel.json` |
| F-22 | localStorage chose `"app"` before session | Always `loading` until auth resolves |
| F-02 | Client-writable role/plan trusted | Prefer `app_metadata`; private OS ignores `user_metadata.role` |
| F-26 | Spotify portal token in query | POST body only; shared portal token resolver |

## Still MANUAL (owner)

1. Apply `supabase/rls-private-os.sql` (+ `dj-handles.sql`, `ical-feed-lifecycle.sql`) in Supabase.
2. Set `CRON_SECRET` (required for reminders), `ADMIN_NOTIFY_EMAIL`, optional Upstash / Turnstile / `GOOGLE_TOKEN_ENCRYPTION_KEY`.
3. Confirm Auth hooks block privileged `user_metadata` writes.
4. Enable owner MFA; review Auth user list.
5. `npm audit` / Dependabot review on a schedule.

## Follow-ups from branch security review

- Private OS client billing state now prefers `app_metadata` only (plan/status/role).
- OTP rate limits use shared Upstash-capable helper.
- Launch-notify subject strips CR/LF.

## Residual risk (accepted)

- XSS → localStorage CRM theft (CSP reduces blast radius).
- Stolen portal / join / iCal links until revoked.
- Owner OTP phishing (no MFA until enabled in dashboard).
- Staff auth not built (do not share owner login).
- Vite/esbuild advisory is build/dev-server scoped (major Vite upgrade deferred).
