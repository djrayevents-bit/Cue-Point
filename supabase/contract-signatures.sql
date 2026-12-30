-- CuePoint typed contract signatures (insert-only audit trail)
-- MANUAL: run in the Supabase SQL editor after review. NOT applied automatically.
-- The app keeps working before this is applied: signatures also live on the
-- contract JSON snapshot in user_data. After apply, portal/sign handlers insert
-- a matching immutable row when the table exists.

create table if not exists public.contract_signatures (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  contract_id text not null,
  signer_role text not null,
  typed_name text not null,
  title text,
  signed_at timestamptz not null default now(),
  ip text,
  user_agent text,
  consent_text_version text not null,
  snapshot_hash text not null,
  event_id text,
  rental_id text,
  created_at timestamptz not null default now(),
  constraint contract_signatures_role_ok
    check (signer_role in ('client', 'owner')),
  constraint contract_signatures_name_ok
    check (char_length(typed_name) between 1 and 200),
  constraint contract_signatures_hash_ok
    check (char_length(snapshot_hash) = 64)
);

create index if not exists contract_signatures_user_contract_idx
  on public.contract_signatures (user_id, contract_id, signed_at desc);

alter table public.contract_signatures enable row level security;

drop policy if exists "contract_signatures_select_own" on public.contract_signatures;
drop policy if exists "contract_signatures_insert_own" on public.contract_signatures;
drop policy if exists "contract_signatures_update_own" on public.contract_signatures;
drop policy if exists "contract_signatures_delete_own" on public.contract_signatures;

create policy "contract_signatures_select_own"
  on public.contract_signatures for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "contract_signatures_insert_own"
  on public.contract_signatures for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

-- No UPDATE or DELETE policies: signatures cannot be altered after saving.

revoke all on table public.contract_signatures from anon;
grant select, insert on table public.contract_signatures to authenticated;

create or replace function public.contract_signatures_immutable()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Contract signatures cannot be altered after saving';
end;
$$;

drop trigger if exists contract_signatures_no_update on public.contract_signatures;
create trigger contract_signatures_no_update
  before update or delete on public.contract_signatures
  for each row
  execute procedure public.contract_signatures_immutable();

revoke all on function public.contract_signatures_immutable() from public;
revoke all on function public.contract_signatures_immutable() from anon, authenticated;
