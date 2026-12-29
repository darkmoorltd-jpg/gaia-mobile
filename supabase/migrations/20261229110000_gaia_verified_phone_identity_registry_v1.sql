-- Register phone numbers only after Supabase Auth confirms ownership.
begin;

create table if not exists public.user_phone_numbers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  phone_e164 text not null check (phone_e164 ~ '^[+][1-9][0-9]{6,14}
  country_code text references public.countries(code) on update cascade on delete set null,
  is_primary boolean not null default true,
  verified_at timestamptz not null,
  verification_provider text not null default 'supabase_auth',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (phone_e164)
);

create unique index if not exists user_phone_numbers_one_primary_per_user
  on public.user_phone_numbers(user_id) where is_primary;
create index if not exists user_phone_numbers_user_lookup
  on public.user_phone_numbers(user_id, verified_at desc);

alter table public.user_phone_numbers enable row level security;
drop policy if exists user_phone_numbers_select_own on public.user_phone_numbers;
create policy user_phone_numbers_select_own
  on public.user_phone_numbers for select to authenticated
  using (user_id = auth.uid());

revoke all on public.user_phone_numbers from anon, authenticated;
grant select on public.user_phone_numbers to authenticated;

create or replace function public.gaia_register_verified_my_phone()
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
  v_phone text;
  v_confirmed_at timestamptz;
  v_country text;
  v_existing_user uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  select u.phone, u.phone_confirmed_at,
         upper(nullif(u.raw_user_meta_data->>'phone_country_iso',''))
    into v_phone, v_confirmed_at, v_country
  from auth.users u where u.id = v_uid;

  if v_phone is null or v_confirmed_at is null then
    raise exception 'Phone number has not been confirmed by Auth' using errcode = '42501';
  end if;

  select p.user_id into v_existing_user
  from public.user_phone_numbers p where p.phone_e164 = v_phone;

  if v_existing_user is not null and v_existing_user <> v_uid then
    return jsonb_build_object('verified', false, 'reason', 'phone_unavailable');
  end if;

  insert into public.user_phone_numbers
    (user_id, phone_e164, country_code, is_primary, verified_at, verification_provider)
  values (v_uid, v_phone, v_country, true, v_confirmed_at, 'supabase_auth')
  on conflict (phone_e164) do update
    set is_primary = true,
        verified_at = excluded.verified_at,
        country_code = excluded.country_code,
        updated_at = now()
    where public.user_phone_numbers.user_id = excluded.user_id;

  return jsonb_build_object('verified', true);
end;
$$;

revoke all on function public.gaia_register_verified_my_phone() from public, anon;
grant execute on function public.gaia_register_verified_my_phone() to authenticated;
commit;
),
  country_code text references public.countries(code) on update cascade on delete set null,
  is_primary boolean not null default true,
  verified_at timestamptz not null,
  verification_provider text not null default 'supabase_auth',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (phone_e164)
);

create unique index if not exists user_phone_numbers_one_primary_per_user
  on public.user_phone_numbers(user_id) where is_primary;
create index if not exists user_phone_numbers_user_lookup
  on public.user_phone_numbers(user_id, verified_at desc);

alter table public.user_phone_numbers enable row level security;
drop policy if exists user_phone_numbers_select_own on public.user_phone_numbers;
create policy user_phone_numbers_select_own
  on public.user_phone_numbers for select to authenticated
  using (user_id = auth.uid());

revoke all on public.user_phone_numbers from anon, authenticated;
grant select on public.user_phone_numbers to authenticated;

create or replace function public.gaia_register_verified_my_phone()
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
  v_phone text;
  v_confirmed_at timestamptz;
  v_country text;
  v_existing_user uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  select u.phone, u.phone_confirmed_at,
         upper(nullif(u.raw_user_meta_data->>'phone_country_iso',''))
    into v_phone, v_confirmed_at, v_country
  from auth.users u where u.id = v_uid;

  if v_phone is null or v_confirmed_at is null then
    raise exception 'Phone number has not been confirmed by Auth' using errcode = '42501';
  end if;

  select p.user_id into v_existing_user
  from public.user_phone_numbers p where p.phone_e164 = v_phone;

  if v_existing_user is not null and v_existing_user <> v_uid then
    return jsonb_build_object('verified', false, 'reason', 'phone_unavailable');
  end if;

  insert into public.user_phone_numbers
    (user_id, phone_e164, country_code, is_primary, verified_at, verification_provider)
  values (v_uid, v_phone, v_country, true, v_confirmed_at, 'supabase_auth')
  on conflict (phone_e164) do update
    set is_primary = true,
        verified_at = excluded.verified_at,
        country_code = excluded.country_code,
        updated_at = now()
    where public.user_phone_numbers.user_id = excluded.user_id;

  return jsonb_build_object('verified', true);
end;
$$;

revoke all on function public.gaia_register_verified_my_phone() from public, anon;
grant execute on function public.gaia_register_verified_my_phone() to authenticated;
commit;
