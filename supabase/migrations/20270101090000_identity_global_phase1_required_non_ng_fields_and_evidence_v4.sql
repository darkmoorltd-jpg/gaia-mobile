-- Enforce the requested common non-Nigeria Phase 1 intake baseline.
-- Nigeria is intentionally excluded and continues to use its existing Nigeria-specific
-- self-registration and Agent-assisted registration configuration.
-- This product baseline does not assert local legal requirements or enable registration.
update public.identity_global_phase1_baselines
set template_version = greatest(template_version, 4),
    template = jsonb_build_object(
      'version', 4,
      'purpose', 'common_non_nigeria_phase1_identity_intake',
      'jurisdiction_specific_rules', 'must_be_reviewed_before_activation',
      'fields', jsonb_build_array(
        jsonb_build_object('key','full_name','label','Full legal name','type','text','required',true),
        jsonb_build_object('key','contact_email','label','Email address','type','email','required',true,'source','authenticated_signup_account'),
        jsonb_build_object('key','contact_phone','label','Phone number','type','phone','required',true,'source','authenticated_signup_account'),
        jsonb_build_object('key','country_of_residence','label','Country of residence','type','text','required',true,'source','selected_jurisdiction'),
        jsonb_build_object('key','residential_address','label','Residential address','type','textarea','required',true),
        jsonb_build_object('key','privacy_acknowledged','label','I acknowledge the privacy notice','type','boolean','required',true)
      ),
      'address_fields', jsonb_build_object('mode','common_residential_address','required',true,'fields',jsonb_build_array()),
      'documents', jsonb_build_array(
        jsonb_build_object('type','SELFIE_PHOTOGRAPH','label','Applicant selfie','required',true,'description','A current front-camera photograph of the applicant. No face template, face matching, or biometric identification is performed by this requirement.'),
        jsonb_build_object('type','GOVERNMENT_IDENTITY_DOCUMENT','label','Government-issued identity document','required',true,'description','Upload at least one valid government-issued identity document accepted by the jurisdiction-approved configuration.')
      ),
      'optional_evidence', jsonb_build_array(),
      'government_verification', jsonb_build_object('enabled',false,'status','deferred_until_provider_integration_and_testing'),
      'final_decision', jsonb_build_object('actor','authorised_admin','automated_approval',false),
      'legal_readiness', jsonb_build_object('status','not_assessed','must_not_be_inferred_from_template',true),
      'registration_activation', jsonb_build_object('enabled',false,'requires_existing_jurisdiction_governance_activation',true)
    ),
    baseline_status='available',
    updated_at=now()
where country_code <> 'NG';

comment on table public.identity_global_phase1_baselines is
'Versioned common non-Nigeria Phase 1 product baseline: required full name, signup email and phone, country of residence, residential address, selfie and government identity document. This does not establish local legal necessity, enable registration, or claim government verification. Nigeria is excluded.';
