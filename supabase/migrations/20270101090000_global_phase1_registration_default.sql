-- GAIA Global Phase 1: enable the shared non-Nigeria intake baseline without per-country activation.
-- Nigeria remains on its existing approved jurisdiction configuration and Agent-assisted workflow.
create or replace function public.identity_jurisdiction_service_status(p_country_code text)
returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog','public','auth'
as $function$
declare
  v_registry public.identity_jurisdiction_platform_registry;
  v_profile public.country_jurisdiction_profiles;
  v_registration_enabled boolean := false;
  v_government_verification_enabled boolean := false;
begin
  if auth.uid() is null then raise exception 'IDENTITY_REGISTRATION_AUTH_REQUIRED' using errcode='42501'; end if;
  if p_country_code is null or p_country_code !~ '^[A-Z]{2}$' then raise exception 'IDENTITY_REGISTRATION_COUNTRY_INVALID' using errcode='22023'; end if;
  select * into v_registry from public.identity_jurisdiction_platform_registry where country_code=p_country_code;
  if not found then raise exception 'IDENTITY_REGISTRATION_JURISDICTION_UNAVAILABLE' using errcode='P0002'; end if;
  select * into v_profile from public.country_jurisdiction_profiles where country_code=p_country_code;

  if p_country_code='NG' then
    select exists (
      select 1 from public.identity_country_config_activations a
      join public.identity_country_configurations c on c.id=a.configuration_id
      where a.country_code=p_country_code and c.status='approved'
        and c.revision=(select max(c2.revision) from public.identity_country_configurations c2 where c2.country_code=p_country_code)
        and v_registry.platform_status='platform_ready'
        and v_registry.legal_requirements_status='approved'
        and v_profile.identity_rules_status='approved'
        and v_profile.review_status='approved'
    ) into v_registration_enabled;
  else
    select exists (
      select 1 from public.identity_global_phase1_baselines b
      where b.country_code=p_country_code and b.baseline_status='available'
    ) into v_registration_enabled;
  end if;

  select exists (
    select 1 from public.identity_provider_capabilities pc
    where pc.country_code=p_country_code and pc.status='verified'
      and pc.verified_at is not null and pc.evidence_reference is not null
      and pc.last_tested_at is not null and pc.last_tested_at >= now()-interval '180 days'
      and v_registry.provider_integration_status='verified'
      and v_registry.platform_status='platform_ready'
  ) into v_government_verification_enabled;

  return jsonb_build_object(
    'country_code',p_country_code,
    'platform_ready',v_registry.platform_status='platform_ready',
    'platform_status',v_registry.platform_status,
    'registration_enabled',v_registration_enabled,
    'registration_status',case when v_registration_enabled then 'enabled' else 'not_enabled' end,
    'registration_mode',case when p_country_code='NG' then 'nigeria_configured_workflow' else 'global_phase1_baseline' end,
    'legal_requirements_status',v_registry.legal_requirements_status,
    'government_verification_enabled',v_government_verification_enabled,
    'government_verification_status',case when v_government_verification_enabled then 'verified' else 'not_verified' end,
    'provider_integration_status',v_registry.provider_integration_status
  );
end;
$function$;

create or replace function public.identity_global_phase1_baseline(p_country_code text)
returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog','public','auth'
as $function$
declare
  v_template public.identity_global_phase1_baselines;
  v_platform_status text;
  v_legal_status text;
  v_provider_status text;
begin
  if auth.uid() is null then raise exception 'IDENTITY_REGISTRATION_AUTH_REQUIRED' using errcode='42501'; end if;
  if p_country_code is null or p_country_code !~ '^[A-Z]{2}$' then raise exception 'IDENTITY_REGISTRATION_COUNTRY_INVALID' using errcode='22023'; end if;
  if p_country_code='NG' then raise exception 'IDENTITY_GLOBAL_BASELINE_NOT_USED_FOR_NIGERIA' using errcode='22023'; end if;
  select * into v_template from public.identity_global_phase1_baselines
    where country_code=p_country_code and baseline_status='available';
  if not found then raise exception 'IDENTITY_REGISTRATION_BASELINE_UNAVAILABLE' using errcode='P0002'; end if;
  select platform_status,legal_requirements_status,provider_integration_status
    into v_platform_status,v_legal_status,v_provider_status
    from public.identity_jurisdiction_platform_registry where country_code=p_country_code;
  return jsonb_build_object(
    'country_code',p_country_code,'baseline_available',true,
    'template_version',v_template.template_version,'template',v_template.template,
    'platform_ready',v_platform_status='platform_ready','platform_status',v_platform_status,
    'registration_enabled',true,'registration_status','enabled',
    'registration_mode','global_phase1_baseline',
    'legal_requirements_status',coalesce(v_legal_status,'not_assessed'),
    'government_verification_enabled',false,'government_verification_status','not_verified',
    'provider_integration_status',coalesce(v_provider_status,'deferred'),
    'notice','GAIA accepts the application for internal manual review; this does not certify local legal compliance or government identity verification.'
  );
end;
$function$;

create or replace function public.identity_farmer_registration_config(p_country_code character)
returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog','public','auth'
as $function$
declare
  v_config public.identity_country_configurations;
  v_registry public.identity_jurisdiction_platform_registry;
  v_baseline public.identity_global_phase1_baselines;
  v_status jsonb;
  v_configuration jsonb;
begin
  if auth.uid() is null then raise exception 'IDENTITY_REGISTRATION_AUTH_REQUIRED' using errcode='42501'; end if;
  if p_country_code is null or p_country_code !~ '^[A-Z]{2}$' then raise exception 'IDENTITY_REGISTRATION_COUNTRY_INVALID' using errcode='22023'; end if;
  select * into v_registry from public.identity_jurisdiction_platform_registry where country_code=p_country_code;
  if not found then raise exception 'IDENTITY_REGISTRATION_JURISDICTION_UNAVAILABLE' using errcode='P0002'; end if;
  v_status:=public.identity_jurisdiction_service_status(p_country_code::text);

  if p_country_code<>'NG' then
    select * into v_baseline from public.identity_global_phase1_baselines
      where country_code=p_country_code and baseline_status='available';
    if not found then
      return v_status || jsonb_build_object('registration_enabled',false,'reason','GLOBAL_PHASE1_BASELINE_UNAVAILABLE');
    end if;
    v_configuration:=jsonb_build_object('registration_form',jsonb_build_object(
      'fields',coalesce(v_baseline.template->'fields','[]'::jsonb),
      'required_documents',coalesce(v_baseline.template->'documents','[]'::jsonb)
    ),'baseline_version',v_baseline.template_version,'registration_mode','global_phase1_baseline');
    return v_status || jsonb_build_object(
      'registration_enabled',true,'configuration_id',null,
      'configuration_revision',v_baseline.template_version,
      'configuration',v_configuration,'baseline_available',true
    );
  end if;

  select c.* into v_config from public.identity_country_config_activations a
    join public.identity_country_configurations c on c.id=a.configuration_id
    where a.country_code=p_country_code and c.status='approved'
    order by a.activated_at desc limit 1;
  if not found or coalesce((v_status->>'registration_enabled')::boolean,false) is not true then
    return v_status || jsonb_build_object('registration_enabled',false,'reason','NIGERIA_CONFIGURATION_OR_APPROVAL_NOT_ACTIVE');
  end if;
  return v_status || jsonb_build_object('configuration_id',v_config.id,
    'configuration_revision',v_config.revision,'configuration',v_config.configuration);
end;
$function$;

create or replace function public.identity_farmer_registration_create_draft(
  p_nationality_country_code character,
  p_residence_country_code character,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog','public','auth'
as $function$
declare
  v_actor uuid:=auth.uid();
  v_config public.identity_country_configurations;
  v_baseline public.identity_global_phase1_baselines;
  v_case public.identity_onboarding_cases;
  v_snapshot jsonb;
  v_revision integer;
  v_config_id uuid;
begin
  if v_actor is null then raise exception 'IDENTITY_REGISTRATION_AUTH_REQUIRED' using errcode='42501'; end if;
  if p_idempotency_key is null or length(p_idempotency_key)<8 or length(p_idempotency_key)>128 then raise exception 'IDENTITY_REGISTRATION_IDEMPOTENCY_KEY_INVALID' using errcode='22023'; end if;
  if p_nationality_country_code is null or p_residence_country_code is null then raise exception 'IDENTITY_REGISTRATION_COUNTRY_REQUIRED' using errcode='22023'; end if;
  if not exists(select 1 from public.identity_jurisdiction_platform_registry r where r.country_code=p_nationality_country_code) then
    raise exception 'IDENTITY_REGISTRATION_JURISDICTION_UNAVAILABLE' using errcode='P0002';
  end if;

  if p_nationality_country_code='NG' then
    select c.* into v_config from public.identity_country_config_activations a
      join public.identity_country_configurations c on c.id=a.configuration_id
      where a.country_code=p_nationality_country_code and c.status='approved'
      order by a.activated_at desc limit 1;
    if not found then raise exception 'IDENTITY_REGISTRATION_CONFIGURATION_NOT_ACTIVE' using errcode='23514'; end if;
    v_config_id:=v_config.id; v_revision:=v_config.revision; v_snapshot:=v_config.configuration;
  else
    select * into v_baseline from public.identity_global_phase1_baselines
      where country_code=p_nationality_country_code and baseline_status='available';
    if not found then raise exception 'IDENTITY_GLOBAL_PHASE1_BASELINE_UNAVAILABLE' using errcode='23514'; end if;
    v_revision:=v_baseline.template_version;
    v_snapshot:=jsonb_build_object('registration_form',jsonb_build_object(
      'fields',coalesce(v_baseline.template->'fields','[]'::jsonb),
      'required_documents',coalesce(v_baseline.template->'documents','[]'::jsonb)
    ),'baseline_version',v_baseline.template_version,'registration_mode','global_phase1_baseline');
  end if;

  insert into public.identity_onboarding_cases(
    user_id,subject_role,residence_country_code,nationality_country_code,status,
    idempotency_key,payload,configuration_id,configuration_revision,configuration_snapshot
  ) values(
    v_actor,'farmer',p_residence_country_code,p_nationality_country_code,'draft',
    p_idempotency_key,'{}'::jsonb,v_config_id,v_revision,v_snapshot
  )
  on conflict(user_id,idempotency_key) do update set updated_at=now()
  returning * into v_case;

  if v_case.nationality_country_code is distinct from p_nationality_country_code
    or v_case.configuration_revision is distinct from v_revision
    or (p_nationality_country_code='NG' and v_case.configuration_id is distinct from v_config_id) then
    raise exception 'IDENTITY_REGISTRATION_IDEMPOTENCY_CONFLICT' using errcode='23505';
  end if;
  return jsonb_build_object('case_id',v_case.id,'status',v_case.status,
    'country_code',v_case.nationality_country_code,'configuration_id',v_case.configuration_id,
    'configuration_revision',v_case.configuration_revision);
end;
$function$;

-- Non-Nigeria cases use the versioned global baseline snapshot, not a fabricated country config ID.
do $patch$
declare v_definition text;
begin
  select pg_get_functiondef('public.identity_farmer_registration_submit(uuid)'::regprocedure) into v_definition;
  v_definition:=replace(v_definition,
    'if v_case.configuration_id is null or v_case.configuration_revision is null then',
    'if (v_case.nationality_country_code=''NG'' and v_case.configuration_id is null) or v_case.configuration_revision is null then');
  if position('if (v_case.nationality_country_code=' in v_definition)=0 then
    raise exception 'Could not safely patch submit configuration guard';
  end if;
  execute v_definition;
end;
$patch$;

grant execute on function public.identity_jurisdiction_service_status(text) to authenticated;
grant execute on function public.identity_global_phase1_baseline(text) to authenticated;
grant execute on function public.identity_farmer_registration_config(character) to authenticated;
grant execute on function public.identity_farmer_registration_create_draft(character,character,text) to authenticated;
