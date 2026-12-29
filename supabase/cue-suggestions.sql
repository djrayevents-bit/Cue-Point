-- Cue assistant inbox (suggestions + daily brief storage)
-- MANUAL: run in the Supabase SQL editor after review. Not applied automatically.
-- Idempotent. No DROP TABLE / TRUNCATE / DELETE of business data.
--
-- Owner-only. Partners and anon have no access.
-- Browser clients may SELECT their own rows. Inserts/updates/deletes go through
-- the service role in /api/cue/chat and the daily cron.

create table if not exists public.cue_suggestions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  dedupe_key text not null,
  kind text not null,
  status text not null default 'pending',
  title text not null,
  prompt text not null,
  entity_type text,
  entity_id text,
  business_id text,
  recipient_email text,
  draft_subject text,
  draft_body text,
  sends_client_email boolean not null default false,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  decided_at timestamptz,
  sent_at timestamptz,
  constraint cue_suggestions_kind_check check (
    kind in (
      'lead_followup',
      'lead_nudge',
      'invoice_reminder',
      'gig_reminder',
      'meeting_reminder',
      'rental_reminder',
      'daily_brief'
    )
  ),
  constraint cue_suggestions_status_check check (
    status in ('pending', 'approved', 'dismissed', 'sent', 'expired')
  ),
  constraint cue_suggestions_dedupe_unique unique (user_id, dedupe_key)
);

create index if not exists cue_suggestions_user_id_idx
  on public.cue_suggestions (user_id);

create index if not exists cue_suggestions_user_status_created_idx
  on public.cue_suggestions (user_id, status, created_at desc);

create index if not exists cue_suggestions_user_kind_idx
  on public.cue_suggestions (user_id, kind);

alter table public.cue_suggestions enable row level security;

drop policy if exists "cue_suggestions_select_owner" on public.cue_suggestions;
drop policy if exists "cue_suggestions_deny_partner" on public.cue_suggestions;

-- Owner-only SELECT. No INSERT/UPDATE/DELETE policies: browser writes are denied.
create policy "cue_suggestions_select_owner"
  on public.cue_suggestions
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    and (select private.is_owner())
    and not (select private.is_partner())
  );

revoke all on table public.cue_suggestions from anon;
revoke all on table public.cue_suggestions from public;
grant select on table public.cue_suggestions to authenticated;
-- No insert/update/delete grants for authenticated: writes use the service role.
