-- Country-aware identity verification capability and attempt audit tables.
-- No raw identity values or provider payloads are stored here.
create table if not exists public.identity_provider_capabilities (
  id uuid primary key default gen_random_uuid(),
  country_code text not null references public.countries(code) on update cascade on delete restrict,
  identity_type text not null,
  provider_key text not null,
  status text not null default 'not_configured'
    check (status in ('not_configured','configured','testing','verified','suspended')),
  adapter_version text,
  evidence_reference text,
  last_tested_at timestamptz,
  verified_at timestamptz,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(country_code, identity_type, provider_key),
  check (country_code ~ '^[A-Z]{2}$'),
  check (identity_type ~ '^[a-z][a-z0-9_]{1,49}$'),
  check (provider_key ~ '^[a-z][a-z0-9_]{1,79}$'),
  check (status <> 'verified' or (verified_at is not null and evidence_reference is not null))
);
create table if not exists public.identity_verification_attempts (
  id uuid primary key default gen_random_uuid(),
  subject_user_id uuid not null references auth.users(id) on delete cascade,
  initiated_by uuid not null references auth.users(id) on delete restrict,
  subject_role text not null check (subject_role in ('farmer','agent','buyer','seller','staff','other')),
  country_code text not null references public.countries(code) on update cascade on delete restrict,
  identity_type text not null,
  provider_key text not null,
  status text not null default 'pending'
    check (status in ('pending','verified','rejected','manual_review','failed','expired','cancelled')),
  idempotency_key text not null,
  provider_reference text,
  evidence_digest text,
  result_code text,
  requested_at timestamptz not null default now(),
  completed_at timestamptz,
  expires_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(initiated_by, idempotency_key),
  check (country_code ~ '^[A-Z]{2}$'),
  check (identity_type ~ '^[a-z][a-z0-9_]{1,49}$'),
  check (provider_key ~ '^[a-z][a-z0-9_]{1,79}$'),
  check (idempotency_key ~ '^[A-Za-z0-9._:-]{16,128}$'),
  check (evidence_digest is null or evidence_digest ~ '^[a-f0-9]{64}$'),
  check (jsonb_typeof(metadata) = 'object'),
  check (status not in ('verified','rejected','manual_review','failed','expired','cancelled') or completed_at is not null)
);
create index if not exists identity_attempt_subject_recent_idx on public.identity_verification_attempts(subject_user_id, requested_at desc);
create index if not exists identity_attempt_country_status_idx on public.identity_verification_attempts(country_code, status, requested_at desc);
alter table public.identity_provider_capabilities enable row level security;
alter table public.identity_verification_attempts enable row level security;
revoke all on public.identity_provider_capabilities from anon, authenticated;
revoke all on public.identity_verification_attempts from anon, authenticated;
grant all on public.identity_provider_capabilities to service_role;
grant all on public.identity_verification_attempts to service_role;
comment on table public.identity_provider_capabilities is 'Server-managed country and identity-type provider readiness. Configured does not prove legal approval or operational readiness.';
comment on table public.identity_verification_attempts is 'Server-managed identity verification audit. Never store raw identity numbers, document images, biometrics, full provider payloads, or secrets.';
