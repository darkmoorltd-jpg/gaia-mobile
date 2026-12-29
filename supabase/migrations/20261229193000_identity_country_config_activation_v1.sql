-- Harden activation: do not unsuspend jurisdictions or capabilities; preserve verified state.
create or replace function public.identity_country_config_activate(p_configuration_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth
as $$
declare v_actor uuid:=auth.uid(); v_config public.identity_country_configurations; v_item jsonb;
v_subject text; v_identity text; v_requirement text; v_effective_from date; v_effective_to date;
v_class text; v_privacy text; v_manual boolean; v_residency boolean;
begin
if v_actor is null then raise exception 'IDENTITY_COUNTRY_CONFIG_AUTH_REQUIRED' using errcode='42501'; end if;
if not public.has_warehouse_role(array['super_admin']::text[]) then raise exception 'IDENTITY_COUNTRY_CONFIG_PLATFORM_ACTIVATOR_REQUIRED' using errcode='42501'; end if;
select * into v_config from public.identity_country_configurations where id=p_configuration_id for update;
if not found then raise exception 'IDENTITY_COUNTRY_CONFIG_NOT_FOUND' using errcode='P0002'; end if;
if v_config.status<>'approved' then raise exception 'IDENTITY_COUNTRY_CONFIG_MUST_BE_APPROVED' using errcode='23514'; end if;
if v_config.submitted_by=v_actor or v_config.reviewed_by=v_actor then raise exception 'IDENTITY_COUNTRY_CONFIG_ACTIVATION_REQUIRES_INDEPENDENT_ACTOR' using errcode='42501'; end if;
if exists(select 1 from public.identity_country_config_activations where configuration_id=p_configuration_id) then raise exception 'IDENTITY_COUNTRY_CONFIG_ALREADY_ACTIVATED' using errcode='23505'; end if;
if exists(select 1 from public.country_jurisdiction_profiles where country_code=v_config.country_code and (review_status='suspended' or identity_rules_status='suspended')) then raise exception 'IDENTITY_COUNTRY_JURISDICTION_SUSPENDED' using errcode='23514'; end if;
if not exists(select 1 from public.country_operational_capabilities where country_code=v_config.country_code and capability_key='personal_identity') then raise exception 'IDENTITY_COUNTRY_PERSONAL_IDENTITY_CAPABILITY_MISSING' using errcode='P0002'; end if;
if exists(select 1 from public.country_operational_capabilities where country_code=v_config.country_code and capability_key='personal_identity' and status='suspended') then raise exception 'IDENTITY_COUNTRY_PERSONAL_IDENTITY_CAPABILITY_SUSPENDED' using errcode='23514'; end if;
v_class:=v_config.configuration->>'jurisdiction_class'; v_privacy:=nullif(v_config.configuration->>'privacy_regime','');
v_manual:=(v_config.configuration->>'manual_review_allowed')::boolean; v_residency:=(v_config.configuration->>'data_residency_required')::boolean;
if v_class not in ('sovereign_state','dependent_territory','international_area','unclassified') or v_privacy is null
or jsonb_typeof(v_config.configuration->'policy_requirements')<>'array' or jsonb_array_length(v_config.configuration->'policy_requirements')=0 then
raise exception 'IDENTITY_COUNTRY_CONFIG_ACTIVATION_SCHEMA_INCOMPLETE' using errcode='22023'; end if;
for v_item in select value from jsonb_array_elements(v_config.configuration->'policy_requirements') loop
v_subject:=v_item->>'subject_type'; v_identity:=v_item->>'identity_type'; v_requirement:=v_item->>'requirement';
if v_subject not in ('person','business','farmer','agent','buyer','seller') or v_identity is null or length(v_identity)>80
or v_requirement not in ('required','optional','not_accepted','manual_review') or (v_requirement='manual_review' and not v_manual)
or coalesce(v_item->>'effective_from','') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'IDENTITY_COUNTRY_CONFIG_POLICY_ITEM_INVALID' using errcode='22023'; end if;
v_effective_from:=(v_item->>'effective_from')::date; v_effective_to:=null;
if nullif(v_item->>'effective_to','') is not null then
if (v_item->>'effective_to') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'IDENTITY_COUNTRY_CONFIG_POLICY_DATE_INVALID' using errcode='22023'; end if;
v_effective_to:=(v_item->>'effective_to')::date;
if v_effective_to<v_effective_from then raise exception 'IDENTITY_COUNTRY_CONFIG_POLICY_DATE_RANGE_INVALID' using errcode='22023'; end if; end if;
insert into public.country_identity_policies(country_code,subject_type,identity_type,requirement,legal_basis_reference,effective_from,effective_to,status,reviewed_by,reviewed_at)
values(v_config.country_code,v_subject,v_identity,v_requirement,v_config.legal_evidence_reference,v_effective_from,v_effective_to,'approved',v_actor,now())
on conflict(country_code,subject_type,identity_type,effective_from) do update set requirement=excluded.requirement,
legal_basis_reference=excluded.legal_basis_reference,effective_to=excluded.effective_to,status='approved',
reviewed_by=excluded.reviewed_by,reviewed_at=excluded.reviewed_at,updated_at=now();
end loop;
update public.country_jurisdiction_profiles set jurisdiction_class=v_class,review_status='approved',privacy_regime=v_privacy,
data_residency_required=v_residency,identity_rules_status='approved',legal_evidence_reference=v_config.legal_evidence_reference,
reviewed_at=now(),reviewed_by=v_actor,metadata=coalesce(metadata,'{}'::jsonb)||jsonb_build_object('active_identity_config_id',p_configuration_id,
'active_identity_config_revision',v_config.revision),updated_at=now() where country_code=v_config.country_code;
if not found then raise exception 'IDENTITY_COUNTRY_JURISDICTION_PROFILE_MISSING' using errcode='P0002'; end if;
update public.country_operational_capabilities set status=case when status='not_configured' then 'configured' else status end,
evidence_reference=v_config.legal_evidence_reference,updated_by=v_actor,updated_at=now()
where country_code=v_config.country_code and capability_key='personal_identity' and status<>'suspended';
insert into public.identity_country_config_activations(configuration_id,country_code,revision,activated_by)
values(p_configuration_id,v_config.country_code,v_config.revision,v_actor);
insert into public.identity_country_config_events(configuration_id,country_code,revision,action,actor_user_id,reason_code,notes)
values(p_configuration_id,v_config.country_code,v_config.revision,'activated',v_actor,'CONFIG_ACTIVATED','Approved configuration activated to jurisdiction policy tables.');
return jsonb_build_object('configuration_id',p_configuration_id,'country_code',v_config.country_code,'revision',v_config.revision,'activated_by',v_actor,'activated',true);
end;
$$;