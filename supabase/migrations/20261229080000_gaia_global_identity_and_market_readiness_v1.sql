-- GAIA Global Foundation v1
-- Additive migration: preserves existing Nigeria-first farmer/agent workflows.
-- This migration establishes country capability tracking and extensible identity/location records.
-- It deliberately does not mark any country commercially operational.

begin;

create table if not exists public.country_market_capabilities (
  id uuid primary key default gen_random_uuid(),
  country_code text not null references public.countries(code) on update cascade on delete restrict,
  capability text not null check (capability in (
    'account_signup',
    'phone_otp',
    'farmer_registration',
    'agent_registration',
    'identity_verification',
    'business_verification',
    'agricultural_intelligence',
    'marketplace',
    'seller_payouts',
    'warehouse_network',
    'logistics',
    'cross_border_trade',
    'customer_support'
  )),
  status text not null default 'planned'
    check (status in ('planned','configured','testing','operational','paused','restricted','unavailable')),
  provider_code text,
  evidence_url text,
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (country_code, capability)
);

create index if not exists idx_country_market_capabilities_status
  on public.country_market_capabilities(country_code, status, capability);

comment on table public.country_market_capabilities is
  'Per-country operational readiness. A country registry entry does not imply a capability is operational.';

create table if not exists public.country_admin_divisions (
  id uuid primary key default gen_random_uuid(),
  country_code text not null references public.countries(code) on update cascade on delete restrict,
  parent_id uuid references public.country_admin_divisions(id) on delete restrict,
  level integer not null check (level between 1 and 6),
  division_type text not null,
  name text not null,
  local_name text,
  code text,
  is_active boolean not null default true,
  source_name text,
  source_version text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (country_code, parent_id, division_type, name)
);

create index if not exists idx_country_admin_divisions_lookup
  on public.country_admin_divisions(country_code, parent_id, level, is_active);

comment on table public.country_admin_divisions is
  'Country-neutral administrative geography: state, province, region, county, district, municipality, etc.';

create table if not exists public.user_phone_numbers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  phone_e164 text not null check (phone_e164 ~ '^[+][1-9][0-9]{1,14}$'),
  country_code text references public.countries(code) on update cascade on delete set null,
  label text not null default 'mobile',
  is_primary boolean not null default false,
  verified_at timestamptz,
  verification_provider text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, phone_e164)
);

create unique index if not exists idx_user_phone_one_primary
  on public.user_phone_numbers(user_id) where is_primary;

create index if not exists idx_user_phone_verified_e164
  on public.user_phone_numbers(phone_e164) where verified_at is not null;

comment on table public.user_phone_numbers is
  'International E.164 phone identities. Phone country is not assumed to be residence, nationality, or farm location.';

create table if not exists public.user_identity_verifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_type text not null check (subject_type in ('person','farmer','agent','business','warehouse','seller','logistics_provider')),
  country_code text not null references public.countries(code) on update cascade on delete restrict,
  provider_code text,
  verification_type text not null,
  status text not null default 'not_started'
    check (status in ('not_started','pending','in_review','verified','rejected','expired','unavailable')),
  provider_reference text,
  evidence_metadata jsonb not null default '{}'::jsonb,
  verified_at timestamptz,
  expires_at timestamptz,
  reviewer_id uuid references auth.users(id) on delete set null,
  rejection_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_user_identity_verifications_subject
  on public.user_identity_verifications(user_id, subject_type, country_code, status);

comment on table public.user_identity_verifications is
  'Country-specific verification outcomes and provider provenance. Do not store raw identity documents or secrets in evidence_metadata.';

-- These records are sensitive. Client writes must go through trusted server-side
-- endpoints that validate provider callbacks and enforce state transitions.
alter table public.country_market_capabilities enable row level security;
alter table public.country_admin_divisions enable row level security;
alter table public.user_phone_numbers enable row level security;
alter table public.user_identity_verifications enable row level security;

-- Public clients may read only country geography. No client write policy is granted.
drop policy if exists country_admin_divisions_public_read on public.country_admin_divisions;
create policy country_admin_divisions_public_read
  on public.country_admin_divisions for select
  to anon, authenticated
  using (is_active);

-- Users may read their own phone and verification records. Writes remain server-controlled.
drop policy if exists user_phone_numbers_select_own on public.user_phone_numbers;
create policy user_phone_numbers_select_own
  on public.user_phone_numbers for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists user_identity_verifications_select_own on public.user_identity_verifications;
create policy user_identity_verifications_select_own
  on public.user_identity_verifications for select
  to authenticated
  using (user_id = auth.uid());

-- Country capability status is admin/service-managed, not client-writable.
-- No anon/authenticated policies are created for country_market_capabilities.

commit;
