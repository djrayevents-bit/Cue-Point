-- CuePoint sequential invoice numbers per business.
-- MANUAL: run in the Supabase SQL editor after review.
-- Do NOT apply automatically. This file is the migration source of truth.
-- The app falls back to a local counter in the invoices JSON blob until this is applied.
--
-- Owner-only:
--   * table uses auth.uid() = user_id
--   * next_invoice_number() is SECURITY DEFINER and checks auth.uid()
-- Service role is not required for the owner app path.

create table if not exists public.invoice_counters (
  user_id uuid not null references auth.users (id) on delete cascade,
  business_id text not null,
  next_value integer not null default 1,
  updated_at timestamptz not null default now(),
  primary key (user_id, business_id),
  constraint invoice_counters_business_id_ok
    check (char_length(business_id) between 1 and 80),
  constraint invoice_counters_next_value_ok
    check (next_value >= 1)
);

alter table public.invoice_counters enable row level security;

drop policy if exists "invoice_counters_select_own" on public.invoice_counters;
drop policy if exists "invoice_counters_insert_own" on public.invoice_counters;
drop policy if exists "invoice_counters_update_own" on public.invoice_counters;

create policy "invoice_counters_select_own"
  on public.invoice_counters for select
  using (auth.uid() = user_id);

create policy "invoice_counters_insert_own"
  on public.invoice_counters for insert
  with check (auth.uid() = user_id);

create policy "invoice_counters_update_own"
  on public.invoice_counters for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create or replace function public.next_invoice_number(p_business_id text, p_prefix text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  prefix text := upper(regexp_replace(coalesce(p_prefix, 'INV'), '[^A-Z0-9]', '', 'g'));
  allocated integer;
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;
  if p_business_id is null or char_length(p_business_id) < 1 or char_length(p_business_id) > 80 then
    raise exception 'invalid business';
  end if;
  if prefix is null or prefix = '' then
    prefix := 'INV';
  end if;

  insert into public.invoice_counters (user_id, business_id, next_value)
  values (uid, p_business_id, 2)
  on conflict (user_id, business_id)
  do update set
    next_value = public.invoice_counters.next_value + 1,
    updated_at = now()
  returning next_value - 1 into allocated;

  return prefix || '-' || lpad(allocated::text, 4, '0');
end;
$$;

revoke all on function public.next_invoice_number(text, text) from public;
grant execute on function public.next_invoice_number(text, text) to authenticated;
