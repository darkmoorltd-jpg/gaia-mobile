-- Keep Nigeria on its existing Nigeria-specific identity workflows.
-- Apply the shared, jurisdiction-neutral common form only to the other 248 jurisdictions.
-- This is a product baseline, not a legal assessment or registration activation.

update public.identity_global_phase1_baselines
set template = jsonb_build_object(
  'version', 2,
  'purpose', 'global_phase1_common_farmer_registration_baseline',
  'jurisdiction_specific_rules', 'not_configured',
  'fields', jsonb_build_array(
    jsonb_build_object('key','applicant_type','label','Applicant type','type','select','required',true,'options',jsonb_build_array('Individual','Organisation')),
    jsonb_build_object('key','legal_name','label','Legal name','type','text','required',true,'placeholder','Enter your legal name as used in your jurisdiction'),
    jsonb_build_object('key','preferred_name','label','Preferred/display name','type','text','required',false),
    jsonb_build_object('key','date_of_birth','label','Date of birth','type','date','required',false,'instruction','Optional in the global baseline; a jurisdiction may configure age-related requirements after review.'),
    jsonb_build_object('key','contact_phone','label','Phone number','type','phone','required',false),
    jsonb_build_object('key','contact_email','label','Email address','type','email','required',false),
    jsonb_build_object('key','preferred_language','label','Preferred language','type','text','required',true),
    jsonb_build_object('key','country_of_residence','label','Country of residence','type','text','required',false),
    jsonb_build_object('key','residential_address','label','Residential address','type','textarea','required',false),
    jsonb_build_object('key','privacy_acknowledged','label','I acknowledge that I have received and read the privacy notice','type','boolean','required',true)
  ),
  'country_of_registration', jsonb_build_object('source','selected_jurisdiction','user_editable',false),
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
template_version=2, baseline_status='available', updated_at=now()
where country_code <> 'NG';

delete from public.identity_global_phase1_baselines where country_code='NG';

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
  if p_country_code='NG' then
    raise exception 'IDENTITY_GLOBAL_BASELINE_NOT_USED_FOR_NIGERIA' using errcode='22023';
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
'Versioned global common Phase 1 product baseline for non-Nigeria jurisdictions only. Not a legal assessment, registration activation, or government verification.';
