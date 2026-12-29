-- Serialize revision allocation per country and reject NULL review decisions.
create or replace function public.identity_country_config_submit(
  p_country_code char(2),p_configuration jsonb,p_legal_evidence_reference text,p_reason_code text,p_notes text default null
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth
as $$
declare v_actor uuid:=auth.uid(); v_revision integer; v_id uuid;
begin
  if v_actor is null then raise exception 'IDENTITY_COUNTRY_CONFIG_AUTH_REQUIRED' using errcode='42501'; end if;
  if p_country_code is null or p_country_code !~ '^[A-Z]{2}$' or not exists(select 1 from public.countries c where c.code=p_country_code) then raise exception 'IDENTITY_COUNTRY_CONFIG_COUNTRY_INVALID' using errcode='22023'; end if;
  if not public.has_warehouse_role(array['super_admin']::text[]) and not exists(select 1 from public.identity_onboarding_admin_assignments a where a.admin_user_id=v_actor and a.country_code=p_country_code and a.active and a.revoked_at is null) then raise exception 'IDENTITY_COUNTRY_CONFIG_COUNTRY_ADMIN_REQUIRED' using errcode='42501'; end if;
  if p_configuration is null or jsonb_typeof(p_configuration)<>'object'
    or jsonb_typeof(p_configuration->'identity_types')<>'array' or jsonb_array_length(coalesce(p_configuration->'identity_types','[]'::jsonb))=0
    or jsonb_typeof(p_configuration->'document_types')<>'array' or jsonb_array_length(coalesce(p_configuration->'document_types','[]'::jsonb))=0
    or jsonb_typeof(p_configuration->'verification_methods')<>'array' or jsonb_array_length(coalesce(p_configuration->'verification_methods','[]'::jsonb))=0
    or jsonb_typeof(p_configuration->'manual_review_allowed')<>'boolean'
    or jsonb_typeof(p_configuration->'data_residency_required')<>'boolean' then raise exception 'IDENTITY_COUNTRY_CONFIG_SCHEMA_INVALID' using errcode='22023'; end if;
  if p_legal_evidence_reference is null or p_legal_evidence_reference !~ '^https://[^[:space:]]+$' then raise exception 'IDENTITY_COUNTRY_CONFIG_LEGAL_EVIDENCE_REQUIRED' using errcode='22023'; end if;
  if p_reason_code is null or p_reason_code !~ '^[A-Z0-9_.-]{3,64}$' or (p_notes is not null and length(p_notes)>2000) then raise exception 'IDENTITY_COUNTRY_CONFIG_REASON_INVALID' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_country_code::text,0));
  select coalesce(max(revision),0)+1 into v_revision from public.identity_country_configurations where country_code=p_country_code;
  insert into public.identity_country_configurations(country_code,revision,configuration,legal_evidence_reference,submitted_by) values(p_country_code,v_revision,p_configuration,p_legal_evidence_reference,v_actor) returning id into v_id;
  insert into public.identity_country_config_events(configuration_id,country_code,revision,action,actor_user_id,reason_code,notes) values(v_id,p_country_code,v_revision,'submitted',v_actor,p_reason_code,p_notes);
  return jsonb_build_object('id',v_id,'country_code',p_country_code,'revision',v_revision,'status','submitted','submitted_by',v_actor);
end;
$$;
create or replace function public.identity_country_config_review(
  p_configuration_id uuid,p_decision text,p_reason_code text,p_notes text default null
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth
as $$
declare v_actor uuid:=auth.uid(); v_config public.identity_country_configurations;
begin
  if v_actor is null then raise exception 'IDENTITY_COUNTRY_CONFIG_AUTH_REQUIRED' using errcode='42501'; end if;
  if not public.has_warehouse_role(array['super_admin']::text[]) then raise exception 'IDENTITY_COUNTRY_CONFIG_PLATFORM_REVIEWER_REQUIRED' using errcode='42501'; end if;
  if p_decision is null or p_decision not in ('approved','rejected') or p_reason_code is null or p_reason_code !~ '^[A-Z0-9_.-]{3,64}$' or (p_notes is not null and length(p_notes)>2000) then raise exception 'IDENTITY_COUNTRY_CONFIG_REVIEW_INPUT_INVALID' using errcode='22023'; end if;
  select * into v_config from public.identity_country_configurations where id=p_configuration_id for update;
  if not found then raise exception 'IDENTITY_COUNTRY_CONFIG_NOT_FOUND' using errcode='P0002'; end if;
  if v_config.status<>'submitted' then raise exception 'IDENTITY_COUNTRY_CONFIG_ALREADY_REVIEWED' using errcode='23514'; end if;
  if v_config.submitted_by=v_actor then raise exception 'IDENTITY_COUNTRY_CONFIG_SELF_APPROVAL_FORBIDDEN' using errcode='42501'; end if;
  update public.identity_country_configurations set status=p_decision,reviewed_by=v_actor,reviewed_at=now(),review_reason_code=p_reason_code,review_notes=p_notes where id=p_configuration_id;
  insert into public.identity_country_config_events(configuration_id,country_code,revision,action,actor_user_id,reason_code,notes) values(p_configuration_id,v_config.country_code,v_config.revision,p_decision,v_actor,p_reason_code,p_notes);
  return jsonb_build_object('id',p_configuration_id,'country_code',v_config.country_code,'revision',v_config.revision,'status',p_decision,'reviewed_by',v_actor);
end;
$$;
