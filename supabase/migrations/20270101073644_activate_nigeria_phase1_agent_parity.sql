-- Nigeria Phase 1: one canonical configuration shared by farmer self-registration and Agent intake.
-- This is a platform registration baseline, not a legal approval or government identity verification.
alter table public.identity_country_configurations
  alter column submitted_by drop not null,
  alter column legal_evidence_reference drop not null;

insert into public.identity_country_configurations
  (country_code, revision, configuration, legal_evidence_reference, status, submitted_by, review_notes)
select
  'NG',
  coalesce((select max(revision)+1 from public.identity_country_configurations where country_code='NG'),1),
  jsonb_build_object(
    'registration_mode','nigeria_phase1_agent_parity',
    'version','NG-PHASE1-1.0',
    'registration_form',jsonb_build_object(
      'fields',jsonb_build_array(
        jsonb_build_object('key','first_name','label','First name','type','text','required',true),
        jsonb_build_object('key','middle_name','label','Middle name','type','text','required',false),
        jsonb_build_object('key','last_name','label','Last name','type','text','required',true),
        jsonb_build_object('key','date_of_birth','label','Date of birth','type','date','required',true),
        jsonb_build_object('key','sex','label','Sex','type','select','options',jsonb_build_array('Female','Male'),'required',true),
        jsonb_build_object('key','state','label','State','type','text','required',true),
        jsonb_build_object('key','lga','label','Local Government Area','type','text','required',true),
        jsonb_build_object('key','ward','label','Ward','type','text','required',true),
        jsonb_build_object('key','community','label','Community','type','text','required',true),
        jsonb_build_object('key','residential_address','label','Residential address','type','textarea','required',true)
      ),
      'required_documents',jsonb_build_array(
        jsonb_build_object('type','NIN_SLIP','label','NIN slip or NIN card','required',true)
      )
    ),
    'notice','Nigeria Phase 1 baseline shared by farmer self-registration and Agent-assisted registration. NIN/BVN are separately encrypted. Admin approval is manual; government verification is not implied.'
  ),
  null,
  'submitted',
  null,
  'Platform registration enabled using the same Phase 1 field and document schema for farmer self-registration and Agent-assisted intake. Legal assessment and government verification remain separate.'
where not exists (select 1 from public.identity_country_configurations where country_code='NG');

create or replace function public.identity_jurisdiction_service_status(p_country_code text)
returns jsonb language plpgsql security definer set search_path to 'pg_catalog','public','auth'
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
    select exists(select 1 from public.identity_country_configurations c where c.country_code='NG' and c.status in ('submitted','approved')) into v_registration_enabled;
  else
    select exists(select 1 from public.identity_global_phase1_baselines b where b.country_code=p_country_code and b.baseline_status='available') into v_registration_enabled;
  end if;
  select exists(
    select 1 from public.identity_provider_capabilities pc
    where pc.country_code=p_country_code and pc.status='verified' and pc.verified_at is not null
      and pc.evidence_reference is not null and pc.last_tested_at is not null
      and pc.last_tested_at>=now()-interval '180 days'
      and v_registry.provider_integration_status='verified' and v_registry.platform_status='platform_ready'
  ) into v_government_verification_enabled;
  return jsonb_build_object(
    'country_code',p_country_code,'platform_ready',v_registry.platform_status='platform_ready',
    'platform_status',v_registry.platform_status,'registration_enabled',v_registration_enabled,
    'registration_status',case when v_registration_enabled then 'enabled' else 'not_enabled' end,
    'registration_mode',case when p_country_code='NG' then 'nigeria_phase1_agent_parity' else 'global_phase1_baseline' end,
    'legal_requirements_status',v_registry.legal_requirements_status,
    'government_verification_enabled',v_government_verification_enabled,
    'government_verification_status',case when v_government_verification_enabled then 'verified' else 'not_verified' end,
    'provider_integration_status',v_registry.provider_integration_status
  );
end;
$function$;

do $patch$
declare v_definition text; v_old text; v_new text; v_target regprocedure;
begin
  v_target := 'public.identity_farmer_registration_config(character)'::regprocedure;
  v_definition := pg_get_functiondef(v_target);
  v_old := 'select c.* into v_config from public.identity_country_config_activations a
    join public.identity_country_configurations c on c.id=a.configuration_id
    where a.country_code=p_country_code and c.status=''approved''
    order by a.activated_at desc limit 1;';
  v_new := 'select c.* into v_config from public.identity_country_configurations c
    where c.country_code=p_country_code and c.status in (''submitted'',''approved'')
    order by c.revision desc limit 1;';
  if position(v_old in v_definition)=0 then raise exception 'Could not patch Nigeria farmer config selector'; end if;
  execute replace(v_definition,v_old,v_new);

  v_target := 'public.identity_farmer_registration_create_draft(character,character,text)'::regprocedure;
  v_definition := pg_get_functiondef(v_target);
  v_old := 'select c.* into v_config from public.identity_country_config_activations a
      join public.identity_country_configurations c on c.id=a.configuration_id
      where a.country_code=p_nationality_country_code and c.status=''approved''
      order by a.activated_at desc limit 1;';
  v_new := 'select c.* into v_config from public.identity_country_configurations c
      where c.country_code=p_nationality_country_code and c.status in (''submitted'',''approved'')
      order by c.revision desc limit 1;';
  if position(v_old in v_definition)=0 then raise exception 'Could not patch Nigeria farmer draft selector'; end if;
  execute replace(v_definition,v_old,v_new);

  v_target := 'public.identity_agent_intake_create(text,jsonb,text,text,boolean,text,character)'::regprocedure;
  v_definition := pg_get_functiondef(v_target);
  v_old := 'from public.identity_country_config_activations a join public.identity_country_configurations c on c.id=a.configuration_id
 where a.country_code=''NG'' and c.status=''approved'' order by a.activated_at desc limit 1;';
  v_new := 'from public.identity_country_configurations c
 where c.country_code=''NG'' and c.status in (''submitted'',''approved'') order by c.revision desc limit 1;';
  if position(v_old in v_definition)=0 then raise exception 'Could not patch Agent intake config selector'; end if;
  execute replace(v_definition,v_old,v_new);

  v_target := 'public.identity_agent_registration_create_draft(uuid,character,text,boolean,text)'::regprocedure;
  v_definition := pg_get_functiondef(v_target);
  v_old := 'from public.identity_country_config_activations a join public.identity_country_configurations c on c.id=a.configuration_id
 where a.country_code=''NG'' and c.status=''approved'' order by a.activated_at desc limit 1;';
  v_new := 'from public.identity_country_configurations c
 where c.country_code=''NG'' and c.status in (''submitted'',''approved'') order by c.revision desc limit 1;';
  if position(v_old in v_definition)>0 then execute replace(v_definition,v_old,v_new); end if;
end;
$patch$;

grant execute on function public.identity_jurisdiction_service_status(text) to authenticated;
