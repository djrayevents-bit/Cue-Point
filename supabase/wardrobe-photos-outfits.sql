-- CuePoint wardrobe photos, saved outfits, and private storage.
-- MANUAL: run in the Supabase SQL editor after review.
-- Do NOT apply automatically. This file is the migration source of truth.
--
-- Owner-only access:
--   * tables use auth.uid() = user_id
--   * storage objects live under {user_id}/...
-- Service role stays server-only.

-- ========== wardrobe_item_photos ==========
create table if not exists public.wardrobe_item_photos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  item_id text not null,
  storage_path text not null,
  mime_type text not null default 'image/png',
  byte_size integer not null default 0,
  colors jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, item_id),
  constraint wardrobe_item_photos_mime_ok
    check (mime_type in ('image/png', 'image/webp', 'image/jpeg')),
  constraint wardrobe_item_photos_size_ok
    check (byte_size >= 0 and byte_size <= 2097152)
);

create index if not exists wardrobe_item_photos_user_id_idx
  on public.wardrobe_item_photos (user_id);

alter table public.wardrobe_item_photos enable row level security;

drop policy if exists "wardrobe_item_photos_select_own" on public.wardrobe_item_photos;
drop policy if exists "wardrobe_item_photos_insert_own" on public.wardrobe_item_photos;
drop policy if exists "wardrobe_item_photos_update_own" on public.wardrobe_item_photos;
drop policy if exists "wardrobe_item_photos_delete_own" on public.wardrobe_item_photos;

create policy "wardrobe_item_photos_select_own"
  on public.wardrobe_item_photos for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "wardrobe_item_photos_insert_own"
  on public.wardrobe_item_photos for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "wardrobe_item_photos_update_own"
  on public.wardrobe_item_photos for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "wardrobe_item_photos_delete_own"
  on public.wardrobe_item_photos for delete
  to authenticated
  using ((select auth.uid()) = user_id);

revoke all on table public.wardrobe_item_photos from anon;
grant select, insert, update, delete on table public.wardrobe_item_photos to authenticated;

-- ========== wardrobe_outfits ==========
create table if not exists public.wardrobe_outfits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  slots jsonb not null default '{}'::jsonb,
  event_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists wardrobe_outfits_user_id_idx
  on public.wardrobe_outfits (user_id);

alter table public.wardrobe_outfits enable row level security;

drop policy if exists "wardrobe_outfits_select_own" on public.wardrobe_outfits;
drop policy if exists "wardrobe_outfits_insert_own" on public.wardrobe_outfits;
drop policy if exists "wardrobe_outfits_update_own" on public.wardrobe_outfits;
drop policy if exists "wardrobe_outfits_delete_own" on public.wardrobe_outfits;

create policy "wardrobe_outfits_select_own"
  on public.wardrobe_outfits for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "wardrobe_outfits_insert_own"
  on public.wardrobe_outfits for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "wardrobe_outfits_update_own"
  on public.wardrobe_outfits for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "wardrobe_outfits_delete_own"
  on public.wardrobe_outfits for delete
  to authenticated
  using ((select auth.uid()) = user_id);

revoke all on table public.wardrobe_outfits from anon;
grant select, insert, update, delete on table public.wardrobe_outfits to authenticated;

-- ========== private photo bucket ==========
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'wardrobe-photos',
  'wardrobe-photos',
  false,
  2097152,
  array['image/png', 'image/webp', 'image/jpeg']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = 2097152,
  allowed_mime_types = array['image/png', 'image/webp', 'image/jpeg'];

drop policy if exists "wardrobe_photos_select_own" on storage.objects;
drop policy if exists "wardrobe_photos_insert_own" on storage.objects;
drop policy if exists "wardrobe_photos_update_own" on storage.objects;
drop policy if exists "wardrobe_photos_delete_own" on storage.objects;

create policy "wardrobe_photos_select_own"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'wardrobe-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "wardrobe_photos_insert_own"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'wardrobe-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "wardrobe_photos_update_own"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'wardrobe-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'wardrobe-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "wardrobe_photos_delete_own"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'wardrobe-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
