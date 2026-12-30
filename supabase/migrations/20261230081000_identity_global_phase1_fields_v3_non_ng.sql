-- Global Phase 1 field specification v3 for non-Nigeria jurisdictions only.
-- Nigeria's existing self-service and Agent-assisted workflows are untouched.
update public.identity_global_phase1_baselines
set template = jsonb_build_object(
  'version', 3,
  'purpose', 'global_phase1_common_farmer_registration_baseline',
  'jurisdiction_specific_rules', 'not_configured',
  'country_of_registration', jsonb_build_object('source','selected_jurisdiction','user_editable',false),
  'fields', jsonb_build_array(
    jsonb_build_object('key','applicant_type','label','Applicant type','type','select','required',true,'options',jsonb_build_array('Individual','Organisation')),
    jsonb_build_object('key','full_name','label','Full name','type','text','required',true,'placeholder','Enter your full name as used in your jurisdiction'),
    jsonb_build_object('key','date_of_birth','label','Date of birth','type','date','required',true),
    jsonb_build_object('key','signup_phone','label','Phone number','type','phone','required',true,'source','authenticated_signup_account','locked',true),
    jsonb_build_object('key','signup_email','label','Email address','type','email','required',false,'source','authenticated_signup_account','locked',true,'instruction','Displays the email address on your GAIA signup account. If you did not sign up with an email address, this remains blank.'),
    jsonb_build_object('key','preferred_language','label','Preferred language','type','text','required',true),
    jsonb_build_object('key','country_of_residence','label','Country of residence','type','text','required',true),
    jsonb_build_object('key','residential_address','label','Residential address','type','textarea','required',true),
    jsonb_build_object('key','privacy_acknowledged','label','I acknowledge that I have received and read the privacy notice','type','boolean','required',true)
  ),
  'address_fields', jsonb_build_object('mode','future_jurisdiction_configurable','required',false,'fields',jsonb_build_array()),
  'documents', jsonb_build_array(),
  'optional_evidence', jsonb_build_array(),
  'government_verification', jsonb_build_object('enabled',false,'status','deferred_until_provider_integration_and_testing'),
  'final_decision', jsonb_build_object('actor','authorised_admin','automated_approval',false),
  'legal_readiness', jsonb_build_object('status','not_assessed','must_not_be_inferred_from_template',true),
  'registration_activation', jsonb_build_object('enabled',false,'requires_existing_jurisdiction_governance_activation',true)
),
template_version=3, baseline_status='available', updated_at=now()
where country_code <> 'NG';
