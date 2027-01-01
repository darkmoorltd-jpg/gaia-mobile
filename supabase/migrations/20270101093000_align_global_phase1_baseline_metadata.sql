-- Keep the stored baseline metadata aligned with the global intake policy.
update public.identity_global_phase1_baselines
set template =
  jsonb_set(
    jsonb_set(
      jsonb_set(template,'{registration_activation,enabled}','true'::jsonb,true),
      '{registration_activation,requires_existing_jurisdiction_governance_activation}','false'::jsonb,true
    ),
    '{jurisdiction_specific_rules}',
    to_jsonb('The common intake baseline does not infer country-specific legal requirements; local legal readiness remains separately recorded.'::text),
    true
  ),
  updated_at=now()
where baseline_status='available' and country_code<>'NG';