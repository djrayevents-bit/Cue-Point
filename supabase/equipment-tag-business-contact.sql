-- CuePoint public equipment-tag contact page: brand by the gear's business.
-- MANUAL: apply this whole file in the Supabase SQL editor. Not applied automatically.
-- Idempotent. Nothing destructive.
--
-- Apply after supabase/equipment-tag-public-contact.sql.
-- Anonymous callers still receive only public contact fields.
-- If businesses or equipment JSON are missing, the existing single contact row is used.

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
  tag_equipment_id text;
  equipment_blob jsonb;
  businesses_blob jsonb;
  item jsonb;
  biz jsonb;
  tag_name text;
  mapped_id text;
begin
  if p_tag_id is null or p_tag_id !~ '^[a-z0-9]{10}$' then
    return;
  end if;

  select ud.user_id, coalesce(ud.value->>'equipmentId', '')
    into owner, tag_equipment_id
  from public.user_data ud
  where ud.key = 'equipmentTag:' || p_tag_id
  limit 1;

  if owner is null then
    return;
  end if;

  select ud.value into equipment_blob
  from public.user_data ud
  where ud.user_id = owner and ud.key = 'equipment'
  limit 1;

  select ud.value into businesses_blob
  from public.user_data ud
  where ud.user_id = owner and ud.key = 'businesses'
  limit 1;

  if tag_equipment_id <> '' and jsonb_typeof(equipment_blob) = 'array' then
    select value into item
    from jsonb_array_elements(equipment_blob) as value
    where value->>'id' = tag_equipment_id
    limit 1;
  end if;

  tag_name := coalesce(item->>'businessTag', '');
  mapped_id := coalesce(nullif(item->>'businessId', ''), '');

  if mapped_id = '' and tag_name <> '' and jsonb_typeof(businesses_blob) = 'array' then
    select value into biz
    from jsonb_array_elements(businesses_blob) as value
    where lower(value->>'name') = lower(tag_name)
       or (lower(tag_name) in ('rentals', 'rentals & productions') and value->>'id' = 'biz_rentals')
       or (lower(tag_name) in ('dj ray events', 'dj ray') and value->>'id' = 'biz_dj_ray')
    limit 1;
    mapped_id := coalesce(biz->>'id', '');
  elsif mapped_id <> '' and jsonb_typeof(businesses_blob) = 'array' then
    select value into biz
    from jsonb_array_elements(businesses_blob) as value
    where value->>'id' = mapped_id
    limit 1;
  end if;

  return query
  select
    coalesce(nullif(biz->>'documentBusinessName', ''), nullif(biz->>'name', ''), nullif(c.business_name, ''), 'DJ Ray Events'),
    coalesce(nullif(biz->>'phone', ''), c.phone, ''),
    coalesce(nullif(biz->>'email', ''), c.email, ''),
    coalesce(nullif(c.message, ''), 'If found, please contact us.'),
    coalesce(nullif(biz->>'logoPhoto', ''), c.logo_url, ''),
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
