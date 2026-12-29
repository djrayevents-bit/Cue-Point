-- CuePoint rental handoff photos, condition, signatures, and receipts.
-- MANUAL: run in the Supabase SQL editor after review.
-- Do NOT apply automatically. This file is the migration source of truth.
--
-- Owner-only access:
--   * tables use auth.uid() = user_id
--   * storage objects live under {user_id}/{rental_id}/...
--   * signatures cannot be updated or deleted after insert
-- Service role stays server-only (rental portal signed URLs + remote sign-off).
-- Portal visitors never get direct table or bucket access.

-- ========== rental_handoffs ==========
create table if not exists public.rental_handoffs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  rental_id text not null,
  kind text not null,
  items jsonb not null default '[]'::jsonb,
  notes text not null default '',
  receipt jsonb,
  signed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, rental_id, kind),
  constraint rental_handoffs_kind_ok
    check (kind in ('checkout', 'checkin')),
  constraint rental_handoffs_rental_id_ok
    check (char_length(rental_id) between 1 and 80),
  constraint rental_handoffs_notes_ok
    check (char_length(notes) <= 4000)
);

create index if not exists rental_handoffs_user_rental_idx
  on public.rental_handoffs (user_id, rental_id);

alter table public.rental_handoffs enable row level security;

drop policy if exists "rental_handoffs_select_own" on public.rental_handoffs;
drop policy if exists "rental_handoffs_insert_own" on public.rental_handoffs;
drop policy if exists "rental_handoffs_update_own" on public.rental_handoffs;
drop policy if exists "rental_handoffs_delete_own" on public.rental_handoffs;

create policy "rental_handoffs_select_own"
  on public.rental_handoffs for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "rental_handoffs_insert_own"
  on public.rental_handoffs for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "rental_handoffs_update_own"
  on public.rental_handoffs for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "rental_handoffs_delete_own"
  on public.rental_handoffs for delete
  to authenticated
  using ((select auth.uid()) = user_id);

revoke all on table public.rental_handoffs from anon;
grant select, insert, update, delete on table public.rental_handoffs to authenticated;

-- ========== rental_handoff_photos ==========
create table if not exists public.rental_handoff_photos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  rental_id text not null,
  handoff_kind text not null,
  item_id text,
  storage_path text not null,
  mime_type text not null default 'image/jpeg',
  byte_size integer not null default 0,
  taken_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (user_id, storage_path),
  constraint rental_handoff_photos_kind_ok
    check (handoff_kind in ('checkout', 'checkin')),
  constraint rental_handoff_photos_mime_ok
    check (mime_type in ('image/png', 'image/webp', 'image/jpeg')),
  constraint rental_handoff_photos_size_ok
    check (byte_size >= 0 and byte_size <= 2097152),
  constraint rental_handoff_photos_path_ok
    check (storage_path like (user_id::text || '/' || rental_id || '/' || handoff_kind || '/%'))
);

create index if not exists rental_handoff_photos_user_rental_idx
  on public.rental_handoff_photos (user_id, rental_id, handoff_kind);

alter table public.rental_handoff_photos enable row level security;

drop policy if exists "rental_handoff_photos_select_own" on public.rental_handoff_photos;
drop policy if exists "rental_handoff_photos_insert_own" on public.rental_handoff_photos;
drop policy if exists "rental_handoff_photos_update_own" on public.rental_handoff_photos;
drop policy if exists "rental_handoff_photos_delete_own" on public.rental_handoff_photos;

create policy "rental_handoff_photos_select_own"
  on public.rental_handoff_photos for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "rental_handoff_photos_insert_own"
  on public.rental_handoff_photos for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "rental_handoff_photos_update_own"
  on public.rental_handoff_photos for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "rental_handoff_photos_delete_own"
  on public.rental_handoff_photos for delete
  to authenticated
  using ((select auth.uid()) = user_id);

revoke all on table public.rental_handoff_photos from anon;
grant select, insert, update, delete on table public.rental_handoff_photos to authenticated;

-- ========== rental_handoff_signatures (insert-only) ==========
create table if not exists public.rental_handoff_signatures (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  rental_id text not null,
  handoff_kind text not null,
  signer_name text not null,
  acknowledgment text not null,
  signature_path text,
  signed_at timestamptz not null default now(),
  signed_via text not null default 'owner_phone',
  created_at timestamptz not null default now(),
  unique (user_id, rental_id, handoff_kind),
  constraint rental_handoff_signatures_kind_ok
    check (handoff_kind in ('checkout', 'checkin')),
  constraint rental_handoff_signatures_via_ok
    check (signed_via in ('owner_phone', 'portal')),
  constraint rental_handoff_signatures_name_ok
    check (char_length(signer_name) between 1 and 200),
  constraint rental_handoff_signatures_ack_ok
    check (char_length(acknowledgment) between 1 and 400)
);

create index if not exists rental_handoff_signatures_user_rental_idx
  on public.rental_handoff_signatures (user_id, rental_id);

alter table public.rental_handoff_signatures enable row level security;

drop policy if exists "rental_handoff_signatures_select_own" on public.rental_handoff_signatures;
drop policy if exists "rental_handoff_signatures_insert_own" on public.rental_handoff_signatures;
drop policy if exists "rental_handoff_signatures_update_own" on public.rental_handoff_signatures;
drop policy if exists "rental_handoff_signatures_delete_own" on public.rental_handoff_signatures;

create policy "rental_handoff_signatures_select_own"
  on public.rental_handoff_signatures for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "rental_handoff_signatures_insert_own"
  on public.rental_handoff_signatures for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

-- No UPDATE or DELETE policies: signatures cannot be altered after saving.

revoke all on table public.rental_handoff_signatures from anon;
grant select, insert on table public.rental_handoff_signatures to authenticated;

create or replace function public.rental_handoff_signatures_immutable()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Handoff signatures cannot be altered after saving';
end;
$$;

drop trigger if exists rental_handoff_signatures_no_update on public.rental_handoff_signatures;
create trigger rental_handoff_signatures_no_update
  before update or delete on public.rental_handoff_signatures
  for each row
  execute procedure public.rental_handoff_signatures_immutable();

revoke all on function public.rental_handoff_signatures_immutable() from public;
revoke all on function public.rental_handoff_signatures_immutable() from anon, authenticated;

-- ========== private photo / signature / receipt bucket ==========
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'rental-handoff-photos',
  'rental-handoff-photos',
  false,
  2097152,
  array['image/png', 'image/webp', 'image/jpeg', 'application/pdf']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = 2097152,
  allowed_mime_types = array['image/png', 'image/webp', 'image/jpeg', 'application/pdf'];

drop policy if exists "rental_handoff_photos_storage_select_own" on storage.objects;
drop policy if exists "rental_handoff_photos_storage_insert_own" on storage.objects;
drop policy if exists "rental_handoff_photos_storage_update_own" on storage.objects;
drop policy if exists "rental_handoff_photos_storage_delete_own" on storage.objects;

create policy "rental_handoff_photos_storage_select_own"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'rental-handoff-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "rental_handoff_photos_storage_insert_own"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'rental-handoff-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "rental_handoff_photos_storage_update_own"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'rental-handoff-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'rental-handoff-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "rental_handoff_photos_storage_delete_own"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'rental-handoff-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
