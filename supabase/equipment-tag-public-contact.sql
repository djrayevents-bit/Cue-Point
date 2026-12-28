-- CuePoint public equipment-tag contact page
-- MANUAL: apply this whole file in the Supabase SQL editor. Not applied automatically.
-- Idempotent. Nothing destructive.
--
-- What this exposes:
--   anonymous callers can read ONLY the public contact fields for a tag id
--   through get_equipment_tag_contact(). They cannot read user_data, notes,
--   status, reservations, or events.
-- Owner writes stay on the signed-in account. Partners are denied.

create table if not exists public.equipment_public_contact (
  user_id uuid primary key references auth.users (id) on delete cascade,
  business_name text not null default 'DJ Ray Events',
  phone text not null default '',
  email text not null default '',
  message text not null default 'If found, please contact us.',
  logo_url text not null default '',
  show_item_label boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.equipment_tag_public (
  tag_id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  public_label text not null default '',
  show_label boolean not null default false,
  updated_at timestamptz not null default now(),
  constraint equipment_tag_public_tag_id_format check (tag_id ~ '^[a-z0-9]{10}$')
);

create index if not exists equipment_tag_public_user_id_idx
  on public.equipment_tag_public (user_id);

alter table public.equipment_public_contact enable row level security;
alter table public.equipment_public_contact force row level security;
alter table public.equipment_tag_public enable row level security;
alter table public.equipment_tag_public force row level security;

drop policy if exists equipment_public_contact_select_own on public.equipment_public_contact;
drop policy if exists equipment_public_contact_insert_own on public.equipment_public_contact;
drop policy if exists equipment_public_contact_update_own on public.equipment_public_contact;
drop policy if exists equipment_public_contact_delete_own on public.equipment_public_contact;
drop policy if exists equipment_public_contact_deny_partner on public.equipment_public_contact;

create policy equipment_public_contact_select_own
  on public.equipment_public_contact for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy equipment_public_contact_insert_own
  on public.equipment_public_contact for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy equipment_public_contact_update_own
  on public.equipment_public_contact for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy equipment_public_contact_delete_own
  on public.equipment_public_contact for delete
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists equipment_tag_public_select_own on public.equipment_tag_public;
drop policy if exists equipment_tag_public_insert_own on public.equipment_tag_public;
drop policy if exists equipment_tag_public_update_own on public.equipment_tag_public;
drop policy if exists equipment_tag_public_delete_own on public.equipment_tag_public;
drop policy if exists equipment_tag_public_deny_partner on public.equipment_tag_public;

create policy equipment_tag_public_select_own
  on public.equipment_tag_public for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy equipment_tag_public_insert_own
  on public.equipment_tag_public for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy equipment_tag_public_update_own
  on public.equipment_tag_public for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy equipment_tag_public_delete_own
  on public.equipment_tag_public for delete
  to authenticated
  using ((select auth.uid()) = user_id);

do $$
begin
  if exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' and p.proname = 'is_partner'
  ) then
    execute $p$
      create policy equipment_public_contact_deny_partner
        on public.equipment_public_contact
        as restrictive
        for all
        to authenticated
        using (not (select private.is_partner()))
        with check (not (select private.is_partner()))
    $p$;
    execute $p$
      create policy equipment_tag_public_deny_partner
        on public.equipment_tag_public
        as restrictive
        for all
        to authenticated
        using (not (select private.is_partner()))
        with check (not (select private.is_partner()))
    $p$;
  end if;
end $$;

revoke all on table public.equipment_public_contact from anon, public;
revoke all on table public.equipment_tag_public from anon, public;
grant select, insert, update, delete on table public.equipment_public_contact to authenticated;
grant select, insert, update, delete on table public.equipment_tag_public to authenticated;
grant all on table public.equipment_public_contact to service_role;
grant all on table public.equipment_tag_public to service_role;

create or replace function public.get_equipment_tag_contact(p_tag_id text)
returns table (
  business_name text,
  phone text,
  email text,
  message text,
  logo_url text,
  item_label text
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  owner uuid;
begin
  if p_tag_id is null or p_tag_id !~ '^[a-z0-9]{10}$' then
    return;
  end if;

  select ud.user_id
    into owner
  from public.user_data ud
  where ud.key = 'equipmentTag:' || p_tag_id
  limit 1;

  if owner is null then
    return;
  end if;

  return query
  select
    coalesce(nullif(c.business_name, ''), 'DJ Ray Events'),
    coalesce(c.phone, ''),
    coalesce(c.email, ''),
    coalesce(nullif(c.message, ''), 'If found, please contact us.'),
    coalesce(c.logo_url, ''),
    case
      when coalesce(t.show_label, false) or coalesce(c.show_item_label, false)
        then nullif(btrim(coalesce(t.public_label, '')), '')
      else null
    end
  from (select owner as user_id) o
  left join public.equipment_public_contact c on c.user_id = o.user_id
  left join public.equipment_tag_public t on t.tag_id = p_tag_id and t.user_id = o.user_id;
end;
$$;

revoke all on function public.get_equipment_tag_contact(text) from public;
grant execute on function public.get_equipment_tag_contact(text) to anon, authenticated, service_role;
