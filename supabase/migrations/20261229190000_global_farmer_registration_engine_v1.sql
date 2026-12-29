-- GAIA Global Farmer Identity: jurisdiction-bound Phase 1 registration engine.
-- Configurations are immutable snapshots per case; provider integrations remain independent.
alter table public.identity_onboarding_cases
  add column if not exists configuration_id uuid references public.identity_country_configurations(id) on delete restrict,
  add column if not exists configuration_revision integer,
  add column if not exists configuration_snapshot jsonb not null default '{}'::jsonb;

alter table public.identity_onboarding_cases
  add constraint identity_onboarding_case_config_revision_check
  check (configuration_revision is null or configuration_revision > 0);

create index if not exists identity_farmer_cases_country_status_created_idx
  on public.identity_onboarding_cases (nationality_country_code, status, created_at desc)
  where subject_role='farmer';

create or replace function public.identity_farmer_registration_config(p_country_code char(2))
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_config public.identity_country_configurations;
  v_registry public.identity_jurisdiction_platform_registry;
begin
  if auth.uid() is null then
    raise exception 'IDENTITY_REGISTRATION_AUTH_REQUIRED' using errcode='42501';
  end if;
  if p_country_code is null or p_country_code !~ '^[A-Z]{2}$' then
    raise exception 'IDENTITY_REGISTRATION_COUNTRY_INVALID' using errcode='22023';
  end if;

  select * into v_registry
  from public.identity_jurisdiction_platform_registry
  where country_code=p_country_code;

  if not found then
    raise exception 'IDENTITY_REGISTRATION_JURISDICTION_UNAVAILABLE' using errcode='P0002';
  end if;

  select c.* into v_config
  from public.identity_country_config_activations a
  join public.identity_country_configurations c on c.id=a.configuration_id
  where a.country_code=p_country_code
    and c.status='approved'
  order by a.activated_at desc
  limit 1;

  if not found then
    return jsonb_build_object(
      'country_code',p_country_code,
      'platform_status',v_registry.platform_status,
      'legal_requirements_status',v_registry.legal_requirements_status,
      'provider_integration_status',v_registry.provider_integration_status,
      'registration_enabled',false,
      'reason','JURISDICTION_CONFIGURATION_NOT_ACTIVATED'
    );
  end if;

  return jsonb_build_object(
    'country_code',p_country_code,
    'platform_status',v_registry.platform_status,
    'legal_requirements_status',v_registry.legal_requirements_status,
    'provider_integration_status',v_registry.provider_integration_status,
    'registration_enabled',true,
    'configuration_id',v_config.id,
    'configuration_revision',v_config.revision,
    'configuration',v_config.configuration
  );
end;
$$;

create or replace function public.identity_farmer_registration_create_draft(
  p_nationality_country_code char(2),
  p_residence_country_code char(2),
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_actor uuid:=auth.uid();
  v_config public.identity_country_configurations;
  v_case public.identity_onboarding_cases;
begin
  if v_actor is null then
    raise exception 'IDENTITY_REGISTRATION_AUTH_REQUIRED' using errcode='42501';
  end if;
  if p_idempotency_key is null or length(p_idempotency_key)<8 or length(p_idempotency_key)>128 then
    raise exception 'IDENTITY_REGISTRATION_IDEMPOTENCY_KEY_INVALID' using errcode='22023';
  end if;
  if p_nationality_country_code is null or p_residence_country_code is null then
    raise exception 'IDENTITY_REGISTRATION_COUNTRY_REQUIRED' using errcode='22023';
  end if;

  select c.* into v_config
  from public.identity_country_config_activations a
  join public.identity_country_configurations c on c.id=a.configuration_id
  where a.country_code=p_nationality_country_code and c.status='approved'
  order by a.activated_at desc limit 1;

  if not found then
    raise exception 'IDENTITY_REGISTRATION_CONFIGURATION_NOT_ACTIVE' using errcode='23514';
  end if;

  insert into public.identity_onboarding_cases(
    user_id,subject_role,residence_country_code,nationality_country_code,
    status,idempotency_key,payload,configuration_id,configuration_revision,configuration_snapshot
  ) values (
    v_actor,'farmer',p_residence_country_code,p_nationality_country_code,
    'draft',p_idempotency_key,'{}'::jsonb,v_config.id,v_config.revision,v_config.configuration
  )
  on conflict(user_id,idempotency_key) do update set updated_at=now()
  returning * into v_case;

  if v_case.nationality_country_code is distinct from p_nationality_country_code
     or v_case.configuration_id is distinct from v_config.id then
    raise exception 'IDENTITY_REGISTRATION_IDEMPOTENCY_CONFLICT' using errcode='23505';
  end if;

  return jsonb_build_object(
    'case_id',v_case.id,'status',v_case.status,
    'country_code',v_case.nationality_country_code,
    'configuration_id',v_case.configuration_id,
    'configuration_revision',v_case.configuration_revision
  );
end;
$$;

create or replace function public.identity_farmer_registration_save_payload(
  p_case_id uuid,
  p_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_case public.identity_onboarding_cases;
begin
  if auth.uid() is null then
    raise exception 'IDENTITY_REGISTRATION_AUTH_REQUIRED' using errcode='42501';
  end if;
  if jsonb_typeof(p_payload)<>'object' or pg_column_size(p_payload)>65536 then
    raise exception 'IDENTITY_REGISTRATION_PAYLOAD_INVALID' using errcode='22023';
  end if;

  select * into v_case from public.identity_onboarding_cases
  where id=p_case_id and user_id=auth.uid() and subject_role='farmer'
  for update;
  if not found then raise exception 'IDENTITY_REGISTRATION_CASE_NOT_FOUND' using errcode='P0002'; end if;
  if v_case.status not in ('draft','rejected') then
    raise exception 'IDENTITY_REGISTRATION_CASE_NOT_EDITABLE' using errcode='23514';
  end if;

  update public.identity_onboarding_cases
  set payload=p_payload,status='draft',decision_by=null,decision_at=null,
      decision_reason_code=null,decision_notes=null,updated_at=now()
  where id=p_case_id;
  return jsonb_build_object('case_id',p_case_id,'status','draft');
end;
$$;

create or replace function public.identity_farmer_registration_submit(p_case_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_case public.identity_onboarding_cases;
  v_form jsonb;
  v_field jsonb;
  v_key text;
  v_required_docs jsonb;
  v_doc jsonb;
begin
  if auth.uid() is null then
    raise exception 'IDENTITY_REGISTRATION_AUTH_REQUIRED' using errcode='42501';
  end if;
  select * into v_case from public.identity_onboarding_cases
  where id=p_case_id and user_id=auth.uid() and subject_role='farmer'
  for update;
  if not found then raise exception 'IDENTITY_REGISTRATION_CASE_NOT_FOUND' using errcode='P0002'; end if;
  if v_case.status not in ('draft','rejected') then
    raise exception 'IDENTITY_REGISTRATION_CASE_NOT_SUBMITTABLE' using errcode='23514';
  end if;
  if v_case.configuration_id is null or v_case.configuration_revision is null then
    raise exception 'IDENTITY_REGISTRATION_CONFIG_SNAPSHOT_MISSING' using errcode='23514';
  end if;

  v_form:=v_case.configuration_snapshot->'registration_form';
  if jsonb_typeof(v_form)<>'object' or jsonb_typeof(v_form->'fields')<>'array' then
    raise exception 'IDENTITY_REGISTRATION_FORM_NOT_CONFIGURED' using errcode='23514';
  end if;

  for v_field in select value from jsonb_array_elements(v_form->'fields') loop
    if coalesce((v_field->>'required')::boolean,false) then
      v_key:=v_field->>'key';
      if v_key is null or coalesce(v_case.payload->>v_key,'')='' then
        raise exception 'IDENTITY_REGISTRATION_REQUIRED_FIELD_MISSING:%',coalesce(v_key,'unknown') using errcode='23514';
      end if;
    end if;
  end loop;

  v_required_docs:=coalesce(v_form->'required_documents','[]'::jsonb);
  if jsonb_typeof(v_required_docs)<>'array' then
    raise exception 'IDENTITY_REGISTRATION_DOCUMENT_CONFIG_INVALID' using errcode='22023';
  end if;
  for v_doc in select value from jsonb_array_elements(v_required_docs) loop
    if not exists(
      select 1 from public.identity_onboarding_documents d
      where d.case_id=v_case.id and d.user_id=auth.uid()
        and d.document_type=v_doc->>'type'
        and d.deleted_at is null
        and d.status in ('scan_clean','accepted')
    ) then
      raise exception 'IDENTITY_REGISTRATION_REQUIRED_DOCUMENT_MISSING:%',coalesce(v_doc->>'type','unknown') using errcode='23514';
    end if;
  end loop;

  update public.identity_onboarding_cases
  set status='manual_review',submitted_at=now(),updated_at=now()
  where id=p_case_id;
  return jsonb_build_object(
    'case_id',p_case_id,'status','manual_review',
    'country_code',v_case.nationality_country_code,
    'configuration_revision',v_case.configuration_revision
  );
end;
$$;

revoke all on function public.identity_farmer_registration_config(char) from public;
revoke all on function public.identity_farmer_registration_create_draft(char,char,text) from public;
revoke all on function public.identity_farmer_registration_save_payload(uuid,jsonb) from public;
revoke all on function public.identity_farmer_registration_submit(uuid) from public;
grant execute on function public.identity_farmer_registration_config(char) to authenticated;
grant execute on function public.identity_farmer_registration_create_draft(char,char,text) to authenticated;
grant execute on function public.identity_farmer_registration_save_payload(uuid,jsonb) to authenticated;
grant execute on function public.identity_farmer_registration_submit(uuid) to authenticated;
