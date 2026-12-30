create or replace function public.identity_farmer_registration_config(p_country_code character)
returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog','public','auth'
as $function$
declare
  v_config public.identity_country_configurations;
  v_registry public.identity_jurisdiction_platform_registry;
  v_status jsonb;
begin
  if auth.uid() is null then
    raise exception 'IDENTITY_REGISTRATION_AUTH_REQUIRED' using errcode='42501';
  end if;
  if p_country_code is null or p_country_code !~ '^[A-Z]{2}$' then
    raise exception 'IDENTITY_REGISTRATION_COUNTRY_INVALID' using errcode='22023';
  end if;
  select * into v_registry from public.identity_jurisdiction_platform_registry where country_code=p_country_code;
  if not found then
    raise exception 'IDENTITY_REGISTRATION_JURISDICTION_UNAVAILABLE' using errcode='P0002';
  end if;
  v_status := public.identity_jurisdiction_service_status(p_country_code::text);
  select c.* into v_config
  from public.identity_country_config_activations a
  join public.identity_country_configurations c on c.id=a.configuration_id
  where a.country_code=p_country_code and c.status='approved'
  order by a.activated_at desc limit 1;

  if not found or coalesce((v_status->>'registration_enabled')::boolean,false) is not true then
    return v_status || jsonb_build_object(
      'registration_enabled',false,
      'reason','JURISDICTION_CONFIGURATION_OR_LEGAL_APPROVAL_NOT_ACTIVE'
    );
  end if;

  return v_status || jsonb_build_object(
    'configuration_id',v_config.id,
    'configuration_revision',v_config.revision,
    'configuration',v_config.configuration
  );
end;
$function$;
