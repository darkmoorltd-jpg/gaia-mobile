create schema if not exists gaia_private;

create table if not exists public.gaia_phone_verification_challenges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  phone_e164 text not null check (phone_e164 ~ '^[+][1-9][0-9]{6,14}$'),
  country_code text not null references public.countries(code) on update cascade,
  channel text not null check (channel in ('sms','whatsapp')),
  provider text not null default 'robase' check (provider = 'robase'),
  provider_otp_id text not null unique,
  status text not null default 'pending' check (status in ('pending','verified','expired','failed','superseded')),
  attempts integer not null default 0 check (attempts >= 0 and attempts <= 10),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  verified_at timestamptz,
  updated_at timestamptz not null default now(),
  check (expires_at > created_at),
  check ((status = 'verified') = (verified_at is not null))
);

create index if not exists gaia_phone_challenges_user_created_idx
  on public.gaia_phone_verification_challenges(user_id, created_at desc);
create index if not exists gaia_phone_challenges_pending_idx
  on public.gaia_phone_verification_challenges(user_id, phone_e164, created_at desc)
  where status = 'pending';

alter table public.gaia_phone_verification_challenges enable row level security;
revoke all on public.gaia_phone_verification_challenges from anon, authenticated;
grant all on public.gaia_phone_verification_challenges to service_role;

create table if not exists public.gaia_phone_channel_capabilities (
  country_code text not null references public.countries(code) on update cascade,
  channel text not null check (channel in ('sms','whatsapp')),
  provider text not null,
  enabled boolean not null default false,
  coverage_status text not null default 'unverified'
    check (coverage_status in ('unverified','provider_listed','tested','suspended')),
  unit_price numeric(12,4),
  currency char(3),
  last_checked_at timestamptz,
  evidence_url text,
  notes text,
  updated_at timestamptz not null default now(),
  primary key(country_code, channel, provider)
);
alter table public.gaia_phone_channel_capabilities enable row level security;
revoke all on public.gaia_phone_channel_capabilities from anon, authenticated;
grant select on public.gaia_phone_channel_capabilities to service_role;

create or replace function gaia_private.gaia_link_robase_verified_phone(
  p_user_id uuid,
  p_phone_e164 text,
  p_country_code text,
  p_channel text
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, gaia_private
as $$
declare
  v_existing_user uuid;
begin
  if p_user_id is null
     or p_phone_e164 !~ '^[+][1-9][0-9]{6,14}$'
     or p_channel not in ('sms','whatsapp')
     or not exists (select 1 from public.countries c where c.code = p_country_code) then
    raise exception 'invalid_phone_identity_input' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_phone_e164, 0));

  select user_id into v_existing_user
  from public.user_phone_numbers
  where phone_e164 = p_phone_e164
  for update;

  if v_existing_user is not null and v_existing_user <> p_user_id then
    return jsonb_build_object('verified', false, 'reason', 'phone_already_claimed');
  end if;

  update public.user_phone_numbers
    set is_primary = false, updated_at = now()
  where user_id = p_user_id and phone_e164 <> p_phone_e164 and is_primary;

  insert into public.user_phone_numbers(
    user_id, phone_e164, country_code, is_primary, verified_at,
    verification_provider, created_at, updated_at
  ) values (
    p_user_id, p_phone_e164, p_country_code, true, now(),
    'robase_' || p_channel, now(), now()
  )
  on conflict (phone_e164) do update set
    country_code = excluded.country_code,
    is_primary = true,
    verified_at = now(),
    verification_provider = excluded.verification_provider,
    updated_at = now()
  where public.user_phone_numbers.user_id = excluded.user_id;

  if not found then
    return jsonb_build_object('verified', false, 'reason', 'phone_already_claimed');
  end if;

  return jsonb_build_object('verified', true);
end;
$$;

revoke all on function gaia_private.gaia_link_robase_verified_phone(uuid,text,text,text) from public, anon, authenticated;
grant execute on function gaia_private.gaia_link_robase_verified_phone(uuid,text,text,text) to service_role;