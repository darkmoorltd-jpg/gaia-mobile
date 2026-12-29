-- Only copy phone data into the legacy profile after Supabase Auth proves ownership.
create or replace function public.gaia_register_verified_my_phone()
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
  v_phone text;
  v_digits text;
  v_confirmed_at timestamptz;
  v_country text;
  v_registered_user uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  select u.phone, u.phone_confirmed_at
    into v_phone, v_confirmed_at
  from auth.users u
  where u.id = v_uid;

  if v_phone is null or v_confirmed_at is null then
    raise exception 'Phone number has not been confirmed by Auth' using errcode = '42501';
  end if;
  v_digits := regexp_replace(v_phone, '[^0-9]', '', 'g');

  select c.code into v_country
  from public.countries c
  where c.code = upper((
    select u.raw_user_meta_data->>'phone_country_iso'
    from auth.users u where u.id = v_uid
  ));

  insert into public.user_phone_numbers
    (user_id, phone_e164, country_code, is_primary, verified_at, verification_provider)
  values
    (v_uid, v_phone, v_country, false, v_confirmed_at, 'supabase_auth')
  on conflict (phone_e164) do update
    set verified_at = excluded.verified_at,
        country_code = excluded.country_code,
        updated_at = now()
    where public.user_phone_numbers.user_id = excluded.user_id
  returning user_id into v_registered_user;

  if v_registered_user is null or v_registered_user <> v_uid then
    return jsonb_build_object('verified', false, 'reason', 'phone_unavailable');
  end if;

  update public.user_phone_numbers
  set is_primary = false, updated_at = now()
  where user_id = v_uid and phone_e164 <> v_phone and is_primary = true;

  update public.user_phone_numbers
  set is_primary = true, updated_at = now()
  where user_id = v_uid and phone_e164 = v_phone;

  -- Preserve legacy profile compatibility only after Auth has confirmed ownership.
  -- Do not overwrite another profile's number if a legacy duplicate exists.
  update public.user_profiles up
  set phone = v_digits
  where up.user_id = v_uid
    and not exists (
      select 1
      from public.user_profiles other_profile
      where other_profile.user_id <> v_uid
        and (
          case
            when regexp_replace(coalesce(other_profile.phone, ''), '[^0-9]', '', 'g') like '0%'
              then '234' || substr(regexp_replace(other_profile.phone, '[^0-9]', '', 'g'), 2)
            else regexp_replace(coalesce(other_profile.phone, ''), '[^0-9]', '', 'g')
          end
        ) = v_digits
    );

  return jsonb_build_object('verified', true);
end;
$$;

revoke all on function public.gaia_register_verified_my_phone() from public, anon;
grant execute on function public.gaia_register_verified_my_phone() to authenticated;