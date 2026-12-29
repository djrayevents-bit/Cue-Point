-- Per-business availability for Cue-Point.
-- MANUAL: review, then run in the Supabase SQL editor. Do not apply automatically.
-- Live CRM data lives in public.user_data JSON blobs (blockedDates, meetingSettings, meetings).
-- public.blocked_dates is a legacy table (currently empty) kept for owner-only access.
--
-- Migration choice: existing blocks have no businessId. The previous business
-- migration already defaults untagged CRM records to DJ Ray Events, public booking
-- and scheduling links serve the DJ handle, and the current stored block is a
-- vacation day with no rentals-specific marker. Untagged rows therefore become
-- DJ Ray Events. Owners can retag a block as Rentals & Productions or Both.

-- ========== legacy blocked_dates table ==========
alter table if exists public.blocked_dates
  add column if not exists business_id text not null default 'biz_dj_ray';

alter table if exists public.blocked_dates
  drop constraint if exists blocked_dates_business_id_check;

alter table if exists public.blocked_dates
  add constraint blocked_dates_business_id_check
  check (business_id in ('biz_dj_ray', 'biz_rentals', 'both'));

comment on column public.blocked_dates.business_id is
  'Which business this block belongs to: biz_dj_ray, biz_rentals, or both.';

create index if not exists blocked_dates_user_business_date_idx
  on public.blocked_dates (user_id, business_id, date);

alter table if exists public.blocked_dates enable row level security;

drop policy if exists "blocked_dates_select_own" on public.blocked_dates;
drop policy if exists "blocked_dates_insert_own" on public.blocked_dates;
drop policy if exists "blocked_dates_update_own" on public.blocked_dates;
drop policy if exists "blocked_dates_delete_own" on public.blocked_dates;

create policy "blocked_dates_select_own"
  on public.blocked_dates for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "blocked_dates_insert_own"
  on public.blocked_dates for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy "blocked_dates_update_own"
  on public.blocked_dates for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "blocked_dates_delete_own"
  on public.blocked_dates for delete
  to authenticated
  using (user_id = (select auth.uid()));

revoke all on table public.blocked_dates from anon;
grant select, insert, update, delete on table public.blocked_dates to authenticated;

-- Stamp empty legacy rows if any exist. Owner RLS still applies after this file is run.
update public.blocked_dates
set business_id = 'biz_dj_ray'
where business_id is null or business_id = '';

-- ========== user_data JSON blobs (owner-only RLS already on user_data) ==========
-- Stamp blockedDates entries that have no businessId.
update public.user_data
set
  value = (
    select coalesce(jsonb_agg(
      case
        when jsonb_typeof(entry) = 'string' then
          jsonb_build_object('date', entry, 'businessId', 'biz_dj_ray')
        when jsonb_typeof(entry) = 'object' and coalesce(entry->>'businessId', '') = '' then
          entry || jsonb_build_object('businessId', 'biz_dj_ray')
        else entry
      end
    ), '[]'::jsonb)
    from jsonb_array_elements(public.user_data.value) as entry
  ),
  updated_at = now()
where key = 'blockedDates'
  and jsonb_typeof(value) = 'array';

-- Stamp meeting date overrides that have no businessId.
update public.user_data
set
  value = jsonb_set(
    value,
    '{dateOverrides}',
    (
      select coalesce(jsonb_agg(
        case
          when jsonb_typeof(entry) = 'object' and coalesce(entry->>'businessId', '') = '' then
            entry || jsonb_build_object('businessId', 'biz_dj_ray')
          else entry
        end
      ), '[]'::jsonb)
      from jsonb_array_elements(coalesce(public.user_data.value->'dateOverrides', '[]'::jsonb)) as entry
    )
  ),
  updated_at = now()
where key = 'meetingSettings'
  and jsonb_typeof(value) = 'object';

-- Stamp meetings that have no businessId. Scheduling links are the DJ business today.
update public.user_data
set
  value = (
    select coalesce(jsonb_agg(
      case
        when jsonb_typeof(entry) = 'object' and coalesce(entry->>'businessId', '') = '' then
          entry || jsonb_build_object('businessId', 'biz_dj_ray')
        else entry
      end
    ), '[]'::jsonb)
    from jsonb_array_elements(public.user_data.value) as entry
  ),
  updated_at = now()
where key = 'meetings'
  and jsonb_typeof(value) = 'array';
