-- GAIA identity document scanning and scoped reviewer access.
alter table public.identity_onboarding_documents
  add column if not exists scan_engine text,
  add column if not exists scan_signature text,
  add column if not exists scanned_at timestamptz,
  add column if not exists scan_error_code text;

create table if not exists public.identity_onboarding_reviewer_assignments (
  id uuid primary key default gen_random_uuid(),
  reviewer_user_id uuid not null references auth.users(id) on delete restrict,
  country_code char(2) not null references public.countries(code),
  reviewer_role text not null check (reviewer_role in ('reviewer','ministry')),
  active boolean not null default true,
  assigned_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique (reviewer_user_id, country_code, reviewer_role)
);
create index if not exists identity_reviewer_assignments_active_idx
  on public.identity_onboarding_reviewer_assignments(reviewer_user_id, country_code)
  where active = true;

alter table public.identity_onboarding_reviewer_assignments enable row level security;
revoke all on public.identity_onboarding_reviewer_assignments from anon, authenticated;
grant all on public.identity_onboarding_reviewer_assignments to service_role;

create or replace function public.identity_onboarding_audit_immutable()
returns trigger language plpgsql as $$
begin
  raise exception 'identity onboarding audit events are append-only';
end;
$$;
drop trigger if exists identity_onboarding_audit_immutable_trg on public.identity_onboarding_audit;
create trigger identity_onboarding_audit_immutable_trg
before update or delete on public.identity_onboarding_audit
for each row execute function public.identity_onboarding_audit_immutable();

comment on table public.identity_onboarding_reviewer_assignments is
  'Explicit country-scoped reviewer grants. No reviewer access exists without an active assignment.';
comment on column public.identity_onboarding_documents.scan_engine is
  'Antivirus engine/version that produced the scan result; null until scanned.';
