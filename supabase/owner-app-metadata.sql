-- Optional. Not required before merging the security PR.
-- CuePoint private OS sends the owner to the regular app even if role is unset.
-- Run this only if you later re-enable the Super Admin screen and need
-- app_metadata.role = superadmin for djrayevents@gmail.com.
--
-- Safe to run any time. Does not change events, clients, or login.

update auth.users
set raw_app_meta_data =
  coalesce(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role', 'superadmin')
where lower(email) = 'djrayevents@gmail.com';

-- Verify (should show role superadmin in app metadata only):
-- select email, raw_app_meta_data, raw_user_meta_data
-- from auth.users
-- where lower(email) = 'djrayevents@gmail.com';
