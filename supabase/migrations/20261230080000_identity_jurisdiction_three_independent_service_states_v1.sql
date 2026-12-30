-- Three independent jurisdiction service states.
-- Platform readiness is not legal approval; registration activation is not provider verification.
create or replace function public.identity_jurisdiction_service_status(p_country_code text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $function$
declare
  v_registry public.identity_jurisdiction_platform_registry;
  v_profile public.country_jurisdiction_profiles;
  v_registration_enabled boolean := false;
  v_government_verification_enabled boolean := false;
begin
  if auth.uid() is null then
    raise exception 'IDENTITY_REGISTRATION_AUTH_REQUIRED' using errcode='42501';
  end if;
  if p_country_code is null or p_country_code !~ '^[A-Z]{2}$' then
    raise exception 'IDENTITY_REGISTRATION_COUNTRY_INVALID' using errcode='22023';
  end if;
  select * into v_registry from public.identity_jurisdiction_platform_registry where country_code = p_country_code;
  if not found then
    raise exception 'IDENTITY_REGISTRATION_JURISDICTION_UNAVAILABLE' using errcode='P0002';
  end if;
  select * into v_profile from public.country_jurisdiction_profiles where country_code = p_country_code;

  select exists (
    select 1 from public.identity_country_config_activations a
    join public.identity_country_configurations c on c.id = a.configuration_id
    where a.country_code = p_country_code and c.status = 'approved'
      and c.revision = (select max(c2.revision) from public.identity_country_configurations c2 where c2.country_code = p_country_code)
      and v_registry.platform_status = 'platform_ready'
      and v_registry.legal_requirements_status = 'approved'
      and v_profile.identity_rules_status = 'approved'
      and v_profile.review_status = 'approved'
  ) into v_registration_enabled;

  select exists (
    select 1 from public.identity_provider_capabilities pc
    where pc.country_code = p_country_code and pc.status = 'verified'
      and pc.verified_at is not null and pc.evidence_reference is not null
      and pc.last_tested_at is not null and pc.last_tested_at >= now() - interval '180 days'
      and v_registry.provider_integration_status = 'verified'
      and v_registry.platform_status = 'platform_ready'
  ) into v_government_verification_enabled;

  return jsonb_build_object(
    'country_code', p_country_code,
    'platform_ready', v_registry.platform_status = 'platform_ready',
    'platform_status', v_registry.platform_status,
    'registration_enabled', v_registration_enabled,
    'registration_status', case when v_registration_enabled then 'enabled' else 'not_enabled' end,
    'legal_requirements_status', v_registry.legal_requirements_status,
    'government_verification_enabled', v_government_verification_enabled,
    'government_verification_status', case when v_government_verification_enabled then 'verified' else 'not_verified' end,
    'provider_integration_status', v_registry.provider_integration_status
  );
end;
$function$;
revoke all on function public.identity_jurisdiction_service_status(text) from public, anon;
grant execute on function public.identity_jurisdiction_service_status(text) to authenticated;
