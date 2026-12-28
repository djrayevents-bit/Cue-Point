# CuePoint security audit — 24 Dec 2026

Repository review plus safe live checks against https://cuepointplanning.com and the public Supabase anon key. No customer records were copied.

## Secrets

No service-role keys, Stripe secrets, JWTs, or `.env` files were found in the current tree or git history. The browser bundle correctly contains only the public anon key.

## Live checks

- Anonymous reads of `user_data`, `ical_feeds`, and `launch_notify_signups` returned 0 rows.
- Anonymous insert into `user_data` was rejected by RLS.
- `dj_handles` and `stripe_webhook_events` tables are not present in production.
- Login currently returns `No account found for that email`.
- Public signup is still enabled in Supabase Auth (`disable_signup: false`).
- Production HTML responses lack CSP / frame / nosniff headers (HSTS is present).

## Owner actions

1. Rotate nothing unless a secret was shared outside Vercel/Supabase. None were found in git.
2. Run `supabase/rls-private-os.sql`, `supabase/dj-handles.sql`, `supabase/ical-feeds-user-id.sql`, and `supabase/ical-feed-lifecycle.sql` in the Supabase SQL editor.
3. In Supabase Auth, disable public signups.
4. Confirm Vercel env vars: `CRON_SECRET`, `ADMIN_NOTIFY_EMAIL`, `SUPABASE_ANON_KEY` (or `VITE_SUPABASE_ANON_KEY`) on the server, optional `GOOGLE_TOKEN_ENCRYPTION_KEY`, Upstash, Turnstile.
5. After merge, confirm the production deploy succeeded and login still works.
