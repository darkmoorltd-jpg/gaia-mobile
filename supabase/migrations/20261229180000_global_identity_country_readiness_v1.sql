-- Global identity coverage and readiness projection for every registered jurisdiction.
-- This view reports evidence-backed readiness; it never promotes configuration to verified.
create or replace view public.identity_country_readiness
with (security_invoker = true)
as
with policy_rollup as (
  select country_code,
    count(*) filter (where status = 'approved' and reviewed_at is not null
      and legal_basis_reference is not null
      and (effective_from is null or effective_from <= current_date)
      and (effective_to is null or effective_to >= current_date)) as approved_policy_count,
    count(*) filter (where status = 'approved' and reviewed_at is not null
      and legal_basis_reference is not null and requirement = 'manual_review'
      and (effective_from is null or effective_from <= current_date)
      and (effective_to is null or effective_to >= current_date)) as approved_manual_review_policy_count
  from public.country_identity_policies group by country_code
),
capability_rollup as (
  select country_code, count(*) as capability_count,
    count(*) filter (where capability_key = 'personal_identity' and status = 'verified') as verified_personal_identity_count
  from public.country_operational_capabilities group by country_code
),
provider_rollup as (
  select country_code, count(*) filter (where status = 'verified'
    and verified_at is not null and evidence_reference is not null) as verified_provider_count
  from public.identity_provider_capabilities group by country_code
)
select c.code as country_code, c.name as country_name, c.enabled as registration_enabled,
  coalesce(j.review_status, 'not_reviewed') as jurisdiction_review_status,
  coalesce(j.identity_rules_status, 'not_reviewed') as identity_rules_status,
  (j.review_status = 'approved' and j.identity_rules_status = 'approved'
    and j.legal_evidence_reference is not null and j.reviewed_at is not null) as jurisdiction_approved,
  coalesce(pr.approved_policy_count, 0) as approved_policy_count,
  coalesce(pr.approved_manual_review_policy_count, 0) as approved_manual_review_policy_count,
  coalesce(cr.capability_count, 0) as capability_count,
  coalesce(cr.verified_personal_identity_count, 0) as verified_personal_identity_count,
  coalesce(vr.verified_provider_count, 0) as verified_provider_count,
  case
    when j.review_status = 'suspended' or j.identity_rules_status = 'suspended' then 'suspended'
    when j.review_status = 'approved' and j.identity_rules_status = 'approved'
      and j.legal_evidence_reference is not null and j.reviewed_at is not null
      and coalesce(pr.approved_manual_review_policy_count, 0) > 0
      and coalesce(pr.approved_policy_count, 0) > 0
      and coalesce(cr.verified_personal_identity_count, 0) = 0
      and coalesce(vr.verified_provider_count, 0) = 0 then 'manual_review_only'
    when j.review_status = 'approved' and j.identity_rules_status = 'approved'
      and j.legal_evidence_reference is not null and j.reviewed_at is not null
      and coalesce(pr.approved_policy_count, 0) > 0
      and coalesce(cr.verified_personal_identity_count, 0) > 0
      and coalesce(vr.verified_provider_count, 0) > 0 then 'operational'
    when coalesce(pr.approved_policy_count, 0) > 0 or coalesce(cr.capability_count, 0) > 0
      then 'configuration_in_progress'
    else 'not_configured'
  end as identity_readiness_status,
  case
    when j.review_status = 'suspended' or j.identity_rules_status = 'suspended' then 'JURISDICTION_SUSPENDED'
    when j.review_status is distinct from 'approved' then 'JURISDICTION_NOT_APPROVED'
    when j.identity_rules_status is distinct from 'approved' then 'IDENTITY_RULES_NOT_APPROVED'
    when j.legal_evidence_reference is null or j.reviewed_at is null then 'LEGAL_EVIDENCE_OR_REVIEW_MISSING'
    when coalesce(pr.approved_policy_count, 0) = 0 then 'NO_EFFECTIVE_APPROVED_IDENTITY_POLICY'
    when coalesce(pr.approved_manual_review_policy_count, 0) > 0
      and coalesce(cr.verified_personal_identity_count, 0) = 0
      and coalesce(vr.verified_provider_count, 0) = 0 then 'MANUAL_REVIEW_ONLY_NO_PROVIDER'
    when coalesce(cr.verified_personal_identity_count, 0) = 0 then 'PERSONAL_IDENTITY_CAPABILITY_NOT_VERIFIED'
    when coalesce(vr.verified_provider_count, 0) = 0 then 'NO_VERIFIED_IDENTITY_PROVIDER'
    else null
  end as readiness_reason_code,
  now() as evaluated_at
from public.countries c
left join public.country_jurisdiction_profiles j on j.country_code = c.code
left join policy_rollup pr on pr.country_code = c.code
left join capability_rollup cr on cr.country_code = c.code
left join provider_rollup vr on vr.country_code = c.code;

revoke all on public.identity_country_readiness from public, anon, authenticated;
grant select on public.identity_country_readiness to service_role;
comment on view public.identity_country_readiness is
'Derived, evidence-backed identity readiness for every country registry row. A verified provider row alone does not prove a runtime adapter is deployed.';
