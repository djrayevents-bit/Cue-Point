-- CuePoint partner access (limited login + event approval)
-- MANUAL: run in the Supabase SQL editor after review. Not applied automatically.
-- Idempotent. No DROP TABLE / TRUNCATE / DELETE of business data.
--
-- Run order:
--   1) Existing private-OS files if not already applied:
--        supabase/rls-private-os.sql
--        supabase/owner-app-metadata.sql
--   2) THIS FILE: supabase/partner-access.sql
--   3) Add the partner email (replace the placeholder, do not invent an address):
--        insert into private.signup_allowlist (email, role, note)
--        values ('PARTNER_EMAIL_HERE', 'partner', 'Business partner')
--        on conflict (email) do update
--          set role = excluded.role,
--              note = excluded.note;
--      Or use Partner desk in the owner app after this SQL is applied.
--   4) Partner opens the app and signs in with that email. First successful
--      code creates the account. Public signup stays closed.
--
-- After step 3–4, confirm:
--   select email, raw_app_meta_data->>'role' as role from auth.users;
--   Owner should stay superadmin. Partner should be partner.

-- ========== helpers ==========
create schema if not exists private;

create or replace function private.jwt_role()
returns text
language sql
stable
set search_path = ''
as $$
  select coalesce((select auth.jwt()) -> 'app_metadata' ->> 'role', '');
$$;

create or replace function private.jwt_email()
returns text
language sql
stable
set search_path = ''
as $$
  select lower(coalesce((select auth.jwt()) ->> 'email', ''));
$$;

create or replace function private.is_partner()
returns boolean
language sql
stable
set search_path = ''
as $$
  select private.jwt_role() = 'partner';
$$;

create or replace function private.is_owner()
returns boolean
language sql
stable
set search_path = ''
as $$
  select private.jwt_role() = 'superadmin'
      or private.jwt_email() = 'djrayevents@gmail.com';
$$;

create or replace function private.owner_user_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select u.id
  from auth.users u
  where lower(coalesce(u.email, '')) = 'djrayevents@gmail.com'
  order by u.created_at
  limit 1;
$$;

revoke all on function private.jwt_role() from public, anon;
revoke all on function private.jwt_email() from public, anon;
revoke all on function private.is_partner() from public, anon;
revoke all on function private.is_owner() from public, anon;
revoke all on function private.owner_user_id() from public, anon;

grant usage on schema private to authenticated, service_role;
grant execute on function private.jwt_role() to authenticated, service_role;
grant execute on function private.jwt_email() to authenticated, service_role;
grant execute on function private.is_partner() to authenticated, service_role;
grant execute on function private.is_owner() to authenticated, service_role;
grant execute on function private.owner_user_id() to authenticated, service_role;

-- ========== signup allowlist (replaces the single hard-coded email) ==========
create table if not exists private.signup_allowlist (
  email text primary key,
  role text not null check (role in ('owner', 'partner')),
  note text,
  created_at timestamptz not null default now(),
  constraint signup_allowlist_email_lower check (email = lower(email)),
  constraint signup_allowlist_email_shape check (email like '%@%')
);

revoke all on table private.signup_allowlist from public, anon, authenticated;
grant select, insert, update, delete on table private.signup_allowlist to service_role;

insert into private.signup_allowlist (email, role, note)
values ('djrayevents@gmail.com', 'owner', 'Owner — always allowed')
on conflict (email) do update
  set role = 'owner',
      note = coalesce(private.signup_allowlist.note, excluded.note);

-- Placeholder only. Do not insert a made-up partner address here.
-- insert into private.signup_allowlist (email, role, note)
-- values ('PARTNER_EMAIL_HERE', 'partner', 'Business partner')
-- on conflict (email) do update set role = excluded.role, note = excluded.note;

create or replace function private.block_signups()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  allowed boolean;
begin
  if lower(coalesce(NEW.email, '')) = 'djrayevents@gmail.com' then
    return NEW;
  end if;

  select exists (
    select 1
    from private.signup_allowlist a
    where a.email = lower(coalesce(NEW.email, ''))
  ) into allowed;

  if not coalesce(allowed, false) then
    raise exception 'Sign-ups are closed';
  end if;

  return NEW;
end;
$$;

drop trigger if exists block_public_signups on auth.users;
create trigger block_public_signups
  before insert on auth.users
  for each row
  execute function private.block_signups();

create or replace function private.assign_signup_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  allow_role text;
  next_role text;
begin
  if lower(coalesce(NEW.email, '')) = 'djrayevents@gmail.com' then
    next_role := 'superadmin';
  else
    select a.role into allow_role
    from private.signup_allowlist a
    where a.email = lower(coalesce(NEW.email, ''));

    if allow_role = 'partner' then
      next_role := 'partner';
    elsif allow_role = 'owner' then
      next_role := 'superadmin';
    else
      next_role := coalesce(NEW.raw_app_meta_data ->> 'role', 'dj');
    end if;
  end if;

  update auth.users
  set raw_app_meta_data =
    coalesce(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role', next_role)
  where id = NEW.id;

  return NEW;
end;
$$;

drop trigger if exists assign_signup_role on auth.users;
create trigger assign_signup_role
  after insert on auth.users
  for each row
  execute function private.assign_signup_role();

-- Keep the current owner role intact.
update auth.users
set raw_app_meta_data =
  coalesce(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role', 'superadmin')
where lower(email) = 'djrayevents@gmail.com';

-- If a partner account is created in the dashboard before this trigger existed,
-- stamp the partner role from the allowlist (safe no-op until an email is added).
update auth.users u
set raw_app_meta_data =
  coalesce(u.raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role', 'partner')
where exists (
  select 1
  from private.signup_allowlist a
  where a.email = lower(coalesce(u.email, ''))
    and a.role = 'partner'
)
and lower(coalesce(u.email, '')) <> 'djrayevents@gmail.com';

-- ========== partner event requests ==========
create table if not exists public.partner_event_requests (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null,
  partner_user_id uuid,
  partner_email text,
  submitted_by uuid,
  source text not null check (source in ('partner_submit', 'owner_request')),
  status text not null check (status in (
    'submitted',
    'pending_partner_approval',
    'approved',
    'changes_requested',
    'accepted'
  )),
  owner_event_id text,
  event_name text not null,
  client_name text,
  client_email text,
  client_phone text,
  event_date date,
  start_time text,
  end_time text,
  venue text,
  event_type text,
  guest_count integer,
  notes text,
  partner_comment text,
  owner_comment text,
  comments jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  decided_at timestamptz
);

create index if not exists partner_event_requests_owner_status_idx
  on public.partner_event_requests (owner_user_id, status);
create index if not exists partner_event_requests_partner_user_idx
  on public.partner_event_requests (partner_user_id, status);
create index if not exists partner_event_requests_partner_email_idx
  on public.partner_event_requests (partner_email);
create index if not exists partner_event_requests_owner_event_idx
  on public.partner_event_requests (owner_event_id);

alter table public.partner_event_requests enable row level security;
alter table public.partner_event_requests force row level security;

create or replace function private.stamp_partner_event_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid;
  partner_id uuid;
  partner_mail text;
begin
  owner_id := private.owner_user_id();
  if owner_id is null then
    raise exception 'Owner account is missing';
  end if;

  NEW.owner_user_id := owner_id;
  NEW.updated_at := now();
  NEW.event_name := left(trim(coalesce(NEW.event_name, '')), 200);
  if NEW.event_name = '' then
    raise exception 'Event name is required';
  end if;

  NEW.client_name := nullif(left(trim(coalesce(NEW.client_name, '')), 200), '');
  NEW.client_email := nullif(left(lower(trim(coalesce(NEW.client_email, ''))), 254), '');
  NEW.client_phone := nullif(left(trim(coalesce(NEW.client_phone, '')), 40), '');
  NEW.start_time := nullif(left(trim(coalesce(NEW.start_time, '')), 20), '');
  NEW.end_time := nullif(left(trim(coalesce(NEW.end_time, '')), 20), '');
  NEW.venue := nullif(left(trim(coalesce(NEW.venue, '')), 300), '');
  NEW.event_type := nullif(left(trim(coalesce(NEW.event_type, '')), 80), '');
  NEW.notes := nullif(left(trim(coalesce(NEW.notes, '')), 4000), '');
  NEW.partner_comment := nullif(left(trim(coalesce(NEW.partner_comment, '')), 2000), '');
  NEW.owner_comment := nullif(left(trim(coalesce(NEW.owner_comment, '')), 2000), '');
  NEW.owner_event_id := nullif(left(trim(coalesce(NEW.owner_event_id, '')), 80), '');

  if TG_OP = 'INSERT' then
    NEW.created_at := coalesce(NEW.created_at, now());
    NEW.comments := coalesce(NEW.comments, '[]'::jsonb);
    NEW.submitted_by := (select auth.uid());

    if private.is_partner() then
      NEW.source := 'partner_submit';
      NEW.status := 'submitted';
      NEW.partner_user_id := (select auth.uid());
      NEW.partner_email := private.jwt_email();
      NEW.owner_event_id := null;
      NEW.owner_comment := null;
      NEW.decided_at := null;
    elsif private.is_owner() then
      NEW.source := 'owner_request';
      NEW.status := 'pending_partner_approval';
      select a.email into partner_mail
      from private.signup_allowlist a
      where a.role = 'partner'
      order by a.created_at
      limit 1;
      if partner_mail is null then
        raise exception 'Add the partner email to the allowlist before sending an event for approval';
      end if;
      NEW.partner_email := partner_mail;
      select u.id into partner_id
      from auth.users u
      where lower(coalesce(u.email, '')) = partner_mail
      limit 1;
      NEW.partner_user_id := partner_id;
    else
      raise exception 'Not allowed';
    end if;
  end if;

  if TG_OP = 'UPDATE' then
    NEW.created_at := OLD.created_at;
    NEW.submitted_by := OLD.submitted_by;
    NEW.source := OLD.source;
    NEW.owner_user_id := OLD.owner_user_id;
    NEW.partner_user_id := coalesce(OLD.partner_user_id, NEW.partner_user_id);
    NEW.partner_email := coalesce(OLD.partner_email, NEW.partner_email);

    if private.is_partner() then
      if OLD.status <> 'pending_partner_approval' then
        raise exception 'This event is not waiting on partner approval';
      end if;
      if NEW.status not in ('approved', 'changes_requested') then
        raise exception 'Partners can approve or request changes only';
      end if;
      if NEW.status = 'changes_requested' and coalesce(NEW.partner_comment, '') = '' then
        raise exception 'Add a comment when requesting changes';
      end if;
      -- Partners cannot rewrite the event snapshot.
      NEW.event_name := OLD.event_name;
      NEW.client_name := OLD.client_name;
      NEW.client_email := OLD.client_email;
      NEW.client_phone := OLD.client_phone;
      NEW.event_date := OLD.event_date;
      NEW.start_time := OLD.start_time;
      NEW.end_time := OLD.end_time;
      NEW.venue := OLD.venue;
      NEW.event_type := OLD.event_type;
      NEW.guest_count := OLD.guest_count;
      NEW.notes := OLD.notes;
      NEW.owner_comment := OLD.owner_comment;
      NEW.owner_event_id := OLD.owner_event_id;
      NEW.decided_at := now();
      NEW.comments := coalesce(OLD.comments, '[]'::jsonb) || jsonb_build_array(
        jsonb_build_object(
          'by', 'partner',
          'status', NEW.status,
          'text', coalesce(NEW.partner_comment, ''),
          'at', now()
        )
      );
    elsif private.is_owner() then
      if NEW.status = 'pending_partner_approval' and OLD.status is distinct from 'pending_partner_approval' then
        NEW.decided_at := null;
      end if;
      if NEW.partner_comment is distinct from OLD.partner_comment then
        NEW.partner_comment := OLD.partner_comment;
      end if;
    else
      raise exception 'Not allowed';
    end if;
  end if;

  return NEW;
end;
$$;

drop trigger if exists stamp_partner_event_request on public.partner_event_requests;
create trigger stamp_partner_event_request
  before insert or update on public.partner_event_requests
  for each row
  execute function private.stamp_partner_event_request();

-- Backfill partner_user_id after the partner account exists.
create or replace function private.link_partner_requests()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.partner_event_requests
  set partner_user_id = NEW.id,
      updated_at = now()
  where partner_user_id is null
    and lower(coalesce(partner_email, '')) = lower(coalesce(NEW.email, ''));
  return NEW;
end;
$$;

drop trigger if exists link_partner_requests on auth.users;
create trigger link_partner_requests
  after insert on auth.users
  for each row
  execute function private.link_partner_requests();

drop policy if exists partner_event_requests_select on public.partner_event_requests;
drop policy if exists partner_event_requests_insert on public.partner_event_requests;
drop policy if exists partner_event_requests_update on public.partner_event_requests;
drop policy if exists partner_event_requests_delete on public.partner_event_requests;

create policy partner_event_requests_select
  on public.partner_event_requests
  for select
  to authenticated
  using (
    (
      (select private.is_owner())
      and owner_user_id = (select auth.uid())
    )
    or (
      (select private.is_partner())
      and (
        partner_user_id = (select auth.uid())
        or lower(coalesce(partner_email, '')) = (select private.jwt_email())
      )
      and (
        source = 'partner_submit'
        or status in ('pending_partner_approval', 'approved', 'changes_requested', 'accepted')
      )
    )
  );

create policy partner_event_requests_insert
  on public.partner_event_requests
  for insert
  to authenticated
  with check (
    (select private.is_partner())
    or (select private.is_owner())
  );

create policy partner_event_requests_update
  on public.partner_event_requests
  for update
  to authenticated
  using (
    (
      (select private.is_owner())
      and owner_user_id = (select auth.uid())
    )
    or (
      (select private.is_partner())
      and status = 'pending_partner_approval'
      and (
        partner_user_id = (select auth.uid())
        or lower(coalesce(partner_email, '')) = (select private.jwt_email())
      )
    )
  )
  with check (
    (
      (select private.is_owner())
      and owner_user_id = (select auth.uid())
    )
    or (
      (select private.is_partner())
      and status in ('approved', 'changes_requested')
      and (
        partner_user_id = (select auth.uid())
        or lower(coalesce(partner_email, '')) = (select private.jwt_email())
      )
    )
  );

create policy partner_event_requests_delete
  on public.partner_event_requests
  for delete
  to authenticated
  using (
    (select private.is_owner())
    and owner_user_id = (select auth.uid())
  );

revoke all on table public.partner_event_requests from anon, public;
grant select, insert, update, delete on table public.partner_event_requests to authenticated;
grant all on table public.partner_event_requests to service_role;

-- ========== partners cannot touch owner CRM tables ==========
do $$
declare
  t text;
  tables text[] := array[
    'user_data', 'ical_feeds', 'events', 'clients', 'contracts', 'invoices',
    'leads', 'expenses', 'mileage', 'staff', 'venues', 'equipment',
    'automations', 'blocked_dates', 'dj_profiles', 'dj_handles',
    'cue_actions_log', 'cue_conversations', 'portal_tokens',
    'pricing_addons', 'pricing_packages', 'questionnaire_answers',
    'timelines', 'notification_preferences', 'users', 'stripe_webhook_events'
  ];
begin
  foreach t in array tables loop
    if exists (
      select 1 from information_schema.tables
      where table_schema = 'public' and table_name = t
    ) then
      execute format('alter table public.%I enable row level security', t);
      execute format('drop policy if exists %I on public.%I', t || '_deny_partner', t);
      execute format(
        'create policy %I on public.%I as restrictive for all to authenticated using (not (select private.is_partner())) with check (not (select private.is_partner()))',
        t || '_deny_partner',
        t
      );
    end if;
  end loop;
end $$;

-- ========== service-role / owner RPCs (not callable by anon) ==========
create or replace function public.cuepoint_allowlist_role(p_email text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select a.role
  from private.signup_allowlist a
  where a.email = lower(trim(coalesce(p_email, '')))
  limit 1;
$$;

create or replace function public.cuepoint_partner_emails()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(a.email order by a.created_at), '{}'::text[])
  from private.signup_allowlist a
  where a.role = 'partner';
$$;

create or replace function public.cuepoint_owner_list_partners()
returns table (email text, role text, note text, created_at timestamptz, has_account boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_owner() then
    raise exception 'Not allowed';
  end if;
  return query
    select
      a.email,
      a.role,
      a.note,
      a.created_at,
      exists (
        select 1 from auth.users u
        where lower(coalesce(u.email, '')) = a.email
      ) as has_account
    from private.signup_allowlist a
    where a.role = 'partner'
    order by a.created_at;
end;
$$;

create or replace function public.cuepoint_owner_add_partner(p_email text, p_note text default 'Business partner')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  cleaned text;
begin
  if not private.is_owner() then
    raise exception 'Not allowed';
  end if;
  cleaned := lower(trim(coalesce(p_email, '')));
  if cleaned = '' or cleaned not like '%@%' or length(cleaned) > 254 then
    raise exception 'Enter a valid partner email';
  end if;
  if cleaned = 'djrayevents@gmail.com' then
    raise exception 'The owner email is already allowed';
  end if;

  insert into private.signup_allowlist (email, role, note)
  values (cleaned, 'partner', nullif(trim(coalesce(p_note, '')), ''))
  on conflict (email) do update
    set role = 'partner',
        note = coalesce(excluded.note, private.signup_allowlist.note);

  update auth.users
  set raw_app_meta_data =
    coalesce(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role', 'partner')
  where lower(email) = cleaned;
end;
$$;

revoke all on function public.cuepoint_allowlist_role(text) from public, anon, authenticated;
revoke all on function public.cuepoint_partner_emails() from public, anon, authenticated;
revoke all on function public.cuepoint_owner_list_partners() from public, anon;
revoke all on function public.cuepoint_owner_add_partner(text, text) from public, anon;

grant execute on function public.cuepoint_allowlist_role(text) to service_role;
grant execute on function public.cuepoint_partner_emails() to service_role;
grant execute on function public.cuepoint_owner_list_partners() to authenticated, service_role;
grant execute on function public.cuepoint_owner_add_partner(text, text) to authenticated, service_role;

-- Realtime so both sides see waiting items without a refresh.
do $$
begin
  begin
    alter publication supabase_realtime add table public.partner_event_requests;
  exception
    when duplicate_object then null;
    when undefined_object then null;
  end;
end $$;

-- Verify (SQL editor):
-- 1) select email, role from private.signup_allowlist;
-- 2) Partner JWT: select * from user_data; → 0 rows / denied
-- 3) Partner JWT: select * from partner_event_requests; → only their rows
-- 4) Owner JWT: partner_event_requests shows every request
-- 5) Unknown email signup still raises 'Sign-ups are closed'
