-- Shared, jurisdiction-neutral Phase 1 baseline for every registered GAIA jurisdiction.
-- This is a product template only. It does NOT approve local legal requirements,
-- enable identity registration, or claim government identity verification.
create table if not exists public.identity_global_phase1_baselines (
  country_code char(2) primary key references public.countries(code),
  template_version integer not null default 1 check (template_version > 0),
  template jsonb not null check (jsonb_typeof(template) = 'object'),
  baseline_status text not null default 'available' check (baseline_status in ('available','suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.identity_global_phase1_baselines enable row level security;
revoke all on public.identity_global_phase1_baselines from public, anon, authenticated, service_role;

insert into public.identity_global_phase1_baselines(country_code, template_version, template, baseline_status)
select c.code, 1,
jsonb_build_object(
  'version', 1,
  'purpose', 'common_phase1_identity_intake_baseline',
  'jurisdiction_specific_rules', 'not_configured',
  'fields', jsonb_build_array(
    jsonb_build_object('key','given_name','label','Given name','type','text','required',true),
    jsonb_build_object('key','family_name','label','Family name','type','text','required',true),
    jsonb_build_object('key','contact_email','label','Email address','type','email','required',false),
    jsonb_build_object('key','contact_phone','label','Phone number','type','phone','required',false),
    jsonb_build_object('key','preferred_language','label','Preferred language','type','text','required',false),
    jsonb_build_object('key','privacy_acknowledged','label','I acknowledge the privacy notice','type','boolean','required',true)
  ),
  'address_fields', jsonb_build_object('mode','jurisdiction_configurable','required',false,'fields',jsonb_build_array()),
  'documents', jsonb_build_array(),
  'optional_evidence', jsonb_build_array(
    jsonb_build_object('type','SELFIE_PHOTOGRAPH','required',false,'purpose','optional_manual_review_context','face_recognition',false,'biometric_template',false,'liveness_detection',false,'face_matching',false)
  ),
  'government_verification', jsonb_build_object('enabled',false,'status','deferred_until_provider_integration_and_testing'),
  'final_decision', jsonb_build_object('actor','authorised_admin','automated_approval',false),
  'legal_readiness', jsonb_build_object('status','not_assessed','must_not_be_inferred_from_template',true),
  'registration_activation', jsonb_build_object('enabled',false,'requires_existing_jurisdiction_governance_activation',true)
),
'available'
from public.countries c
on conflict(country_code) do update
set template_version=excluded.template_version, template=excluded.template,
    baseline_status='available', updated_at=now();

create or replace function public.identity_global_phase1_baseline(p_country_code text)
returns jsonb
language plpgsql
security definer
set search_path=pg_catalog,public,auth
as $$
declare v_template public.identity_global_phase1_baselines;
        v_platform_status text;
        v_legal_status text;
        v_provider_status text;
begin
  if auth.uid() is null then
    raise exception 'IDENTITY_REGISTRATION_AUTH_REQUIRED' using errcode='42501';
  end if;
  if p_country_code is null or p_country_code !~ '^[A-Z]{2}$' then
    raise exception 'IDENTITY_REGISTRATION_COUNTRY_INVALID' using errcode='22023';
  end if;
  select * into v_template from public.identity_global_phase1_baselines
    where country_code=p_country_code and baseline_status='available';
  if not found then
    raise exception 'IDENTITY_REGISTRATION_BASELINE_UNAVAILABLE' using errcode='P0002';
  end if;
  select platform_status, legal_requirements_status, provider_integration_status
    into v_platform_status, v_legal_status, v_provider_status
    from public.identity_jurisdiction_platform_registry where country_code=p_country_code;
  return jsonb_build_object(
    'country_code',p_country_code,
    'baseline_available',true,
    'template_version',v_template.template_version,
    'template',v_template.template,
    'platform_ready',v_platform_status='platform_ready',
    'platform_status',v_platform_status,
    'registration_enabled',false,
    'registration_status','not_enabled',
    'legal_requirements_status',coalesce(v_legal_status,'not_assessed'),
    'government_verification_enabled',false,
    'government_verification_status','not_verified',
    'provider_integration_status',coalesce(v_provider_status,'deferred'),
    'reason','JURISDICTION_LEGAL_AND_CONFIGURATION_APPROVAL_REMAINS_SEPARATE'
  );
end;
$$;
revoke all on function public.identity_global_phase1_baseline(text) from public,anon;
grant execute on function public.identity_global_phase1_baseline(text) to authenticated;

comment on table public.identity_global_phase1_baselines is
'Shared minimum Phase 1 product baseline, seeded for all registered jurisdictions. Not a legal assessment or registration activation.';
