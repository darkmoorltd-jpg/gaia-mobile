-- GAIA global identity foundation v1
-- Preserve legacy country_code while introducing explicit, self-declared country context.
-- Operational capability state is separate from country availability and defaults closed.

alter table public.user_profiles
  add column if not exists residence_country_code text,
  add column if not exists nationality_country_code text,
  add column if not exists operating_country_code text;

update public.user_profiles
set residence_country_code = upper(country_code)
where residence_country_code is null
  and country_code is not null
  and exists (
    select 1 from public.countries c
    where c.code = upper(user_profiles.country_code)
  );

alter table public.user_profiles
  add constraint user_profiles_residence_country_fk
    foreign key (residence_country_code) references public.countries(code) on update cascade,
  add constraint user_profiles_nationality_country_fk
    foreign key (nationality_country_code) references public.countries(code) on update cascade,
  add constraint user_profiles_operating_country_fk
    foreign key (operating_country_code) references public.countries(code) on update cascade;

alter table public.user_profiles
  add constraint user_profiles_residence_country_iso_check
    check (residence_country_code is null or residence_country_code ~ '^[A-Z]{2}$'),
  add constraint user_profiles_nationality_country_iso_check
    check (nationality_country_code is null or nationality_country_code ~ '^[A-Z]{2}$'),
  add constraint user_profiles_operating_country_iso_check
    check (operating_country_code is null or operating_country_code ~ '^[A-Z]{2}$');

create index if not exists idx_user_profiles_residence_country
  on public.user_profiles(residence_country_code);
create index if not exists idx_user_profiles_nationality_country
  on public.user_profiles(nationality_country_code);
create index if not exists idx_user_profiles_operating_country
  on public.user_profiles(operating_country_code);

comment on column public.user_profiles.country_code is
  'Legacy account/signup country field. Retained for backwards compatibility; new code should use explicit country-context columns.';
comment on column public.user_profiles.residence_country_code is
  'Self-declared country of residence (ISO 3166-1 alpha-2); not proof of identity or residency.';
comment on column public.user_profiles.nationality_country_code is
  'Self-declared nationality (ISO 3166-1 alpha-2); not proof of citizenship.';
comment on column public.user_profiles.operating_country_code is
  'Primary country where the user operates a farm or business (ISO 3166-1 alpha-2); not proof of operating rights.';

create table if not exists public.country_operational_capabilities (
  id uuid primary key default gen_random_uuid(),
  country_code text not null references public.countries(code) on update cascade on delete cascade,
  capability_key text not null,
  status text not null default 'not_configured',
  provider_key text,
  evidence_reference text,
  metadata jsonb not null default '{}'::jsonb,
  last_tested_at timestamptz,
  verified_at timestamptz,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint country_operational_capabilities_unique unique(country_code, capability_key),
  constraint country_operational_capabilities_status_check
    check (status in ('not_configured','configured','testing','verified','suspended')),
  constraint country_operational_capabilities_key_check
    check (capability_key in (
      'phone_sms',
      'phone_whatsapp',
      'personal_identity',
      'business_identity',
      'farmer_verification',
      'agent_onboarding',
      'payments',
      'marketplace',
      'warehouse',
      'logistics'
    )),
  constraint country_operational_capabilities_verified_check
    check (status <> 'verified' or verified_at is not null)
);

create index if not exists idx_country_operational_capabilities_lookup
  on public.country_operational_capabilities(country_code, capability_key, status);

insert into public.country_operational_capabilities(country_code, capability_key, status)
select c.code, capability.capability_key, 'not_configured'
from public.countries c
cross join (values
  ('phone_sms'),
  ('phone_whatsapp'),
  ('personal_identity'),
  ('business_identity'),
  ('farmer_verification'),
  ('agent_onboarding'),
  ('payments'),
  ('marketplace'),
  ('warehouse'),
  ('logistics')
) as capability(capability_key)
on conflict (country_code, capability_key) do nothing;

alter table public.country_operational_capabilities enable row level security;

drop policy if exists country_operational_capabilities_public_read
  on public.country_operational_capabilities;
create policy country_operational_capabilities_public_read
  on public.country_operational_capabilities
  for select to anon, authenticated
  using (true);

drop policy if exists country_operational_capabilities_admin_write
  on public.country_operational_capabilities;
create policy country_operational_capabilities_admin_write
  on public.country_operational_capabilities
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

revoke all on public.country_operational_capabilities from public;
revoke all on public.country_operational_capabilities from anon, authenticated;
grant select on public.country_operational_capabilities to anon, authenticated;
grant insert, update, delete on public.country_operational_capabilities to authenticated;
grant all on public.country_operational_capabilities to service_role;

revoke all on function public.is_admin() from public;
