create or replace function public.identity_farmer_registration_save_payload(p_case_id uuid,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_case public.identity_onboarding_cases; v_action public.identity_onboarding_review_actions; v_key text; v_requested text[]; v_correction boolean;
begin
 if auth.uid() is null then raise exception 'IDENTITY_REGISTRATION_AUTH_REQUIRED' using errcode='42501'; end if;
 if jsonb_typeof(p_payload)<>'object' or pg_column_size(p_payload)>65536 then raise exception 'IDENTITY_REGISTRATION_PAYLOAD_INVALID' using errcode='22023'; end if;
 if p_payload ? 'nin' or p_payload ? 'bvn' then raise exception 'IDENTITY_RAW_IDENTIFIER_MUST_USE_PRIVATE_ENDPOINT' using errcode='42501'; end if;
 select * into v_case from public.identity_onboarding_cases where id=p_case_id and user_id=auth.uid() and subject_role='farmer' for update;
 if not found then raise exception 'IDENTITY_REGISTRATION_CASE_NOT_FOUND' using errcode='P0002'; end if;
 v_correction:=v_case.status='correction_required';
 if v_correction then
  select * into v_action from public.identity_onboarding_review_actions where case_id=p_case_id and action_type='correction_requested' order by created_at desc limit 1;
  if not found then raise exception 'IDENTITY_CORRECTION_REQUEST_NOT_FOUND' using errcode='23514'; end if;
  v_requested:=coalesce(v_action.requested_field_keys,'{}');
  for v_key in select key from (
   select jsonb_object_keys(coalesce(v_action.baseline_payload,'{}'::jsonb)) key
   union select jsonb_object_keys(p_payload) key
  ) keys loop
   if not (v_key=any(v_requested)) and (p_payload->v_key) is distinct from (v_action.baseline_payload->v_key) then
    raise exception 'IDENTITY_FIELD_NOT_REQUESTED_FOR_CORRECTION:%',v_key using errcode='42501';
   end if;
  end loop;
 elsif v_case.status not in ('draft','rejected') then
  raise exception 'IDENTITY_REGISTRATION_CASE_NOT_EDITABLE' using errcode='23514';
 end if;
 update public.identity_onboarding_cases set payload=p_payload,status=case when v_correction then 'correction_required' else 'draft' end,
  decision_by=case when v_correction then decision_by else null end,decision_at=case when v_correction then decision_at else null end,
  decision_reason_code=case when v_correction then decision_reason_code else null end,
  decision_notes=case when v_correction then decision_notes else null end,updated_at=now() where id=p_case_id;
 return jsonb_build_object('case_id',p_case_id,'status',case when v_correction then 'correction_required' else 'draft' end);
end; $$;

create or replace function public.identity_farmer_registration_submit(p_case_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_case public.identity_onboarding_cases; v_form jsonb; v_doc jsonb; v_action public.identity_onboarding_review_actions; v_correction boolean;
begin
 if auth.uid() is null then raise exception 'IDENTITY_REGISTRATION_AUTH_REQUIRED' using errcode='42501'; end if;
 select * into v_case from public.identity_onboarding_cases where id=p_case_id and user_id=auth.uid() and subject_role='farmer' for update;
 if not found then raise exception 'IDENTITY_REGISTRATION_CASE_NOT_FOUND' using errcode='P0002'; end if;
 v_correction:=v_case.status='correction_required';
 if v_case.status not in ('draft','rejected','correction_required') then raise exception 'IDENTITY_REGISTRATION_CASE_NOT_SUBMITTABLE' using errcode='23514'; end if;
 if v_case.configuration_id is null or v_case.configuration_revision is null then raise exception 'IDENTITY_REGISTRATION_CONFIG_SNAPSHOT_MISSING' using errcode='23514'; end if;
 v_form:=v_case.configuration_snapshot->'registration_form';
 if jsonb_typeof(v_form)<>'object' or jsonb_typeof(v_form->'fields')<>'array' then raise exception 'IDENTITY_REGISTRATION_FORM_NOT_CONFIGURED' using errcode='23514'; end if;
 if v_correction then
  select * into v_action from public.identity_onboarding_review_actions where case_id=p_case_id and action_type='correction_requested' order by created_at desc limit 1;
  if not found then raise exception 'IDENTITY_CORRECTION_REQUEST_NOT_FOUND' using errcode='23514'; end if;
 end if;
 perform public.identity_validate_registration_payload(v_form,v_case.payload);
 if v_case.nationality_country_code='NG' and not exists(select 1 from public.user_phone_numbers p where p.user_id=auth.uid() and p.country_code='NG' and p.verified_at is not null and p.phone_e164=v_case.payload->>'phone') then
  raise exception 'IDENTITY_NIGERIAN_PHONE_MUST_BE_VERIFIED_ON_ACCOUNT' using errcode='42501'; end if;
 if v_case.nationality_country_code='NG' and not exists(select 1 from public.identity_farmer_private_identifiers i where i.case_id=p_case_id and i.user_id=auth.uid() and i.nin_ciphertext is not null) then raise exception 'IDENTITY_NIN_REQUIRED' using errcode='23514'; end if;
 if v_case.nationality_country_code='NG' and extract(year from age(current_date,(v_case.payload->>'date_of_birth')::date))>=18
  and not exists(select 1 from public.identity_farmer_private_identifiers i where i.case_id=p_case_id and i.user_id=auth.uid() and i.bvn_ciphertext is not null) then raise exception 'IDENTITY_BVN_REQUIRED_FOR_ADULT' using errcode='23514'; end if;
 for v_doc in select value from jsonb_array_elements(coalesce(v_form->'required_documents','[]'::jsonb)) loop
  if coalesce((v_doc->>'required')::boolean,true) and not exists(
   select 1 from (select d.status from public.identity_onboarding_documents d where d.case_id=v_case.id and d.user_id=auth.uid()
    and d.document_type=v_doc->>'type' and d.deleted_at is null order by d.created_at desc,d.id desc limit 1) latest
   where latest.status in ('scan_clean','accepted')
  ) then raise exception 'IDENTITY_REGISTRATION_REQUIRED_DOCUMENT_MISSING_OR_NOT_CLEARED:%',coalesce(v_doc->>'type','unknown') using errcode='23514'; end if;
 end loop;
 if v_correction then
  for v_doc in select unnest(coalesce(v_action.requested_document_types,'{}'::text[])) as type loop
   if not exists(select 1 from (select d.status from public.identity_onboarding_documents d where d.case_id=v_case.id and d.user_id=auth.uid()
    and d.document_type=v_doc.type and d.deleted_at is null order by d.created_at desc,d.id desc limit 1) latest where latest.status in ('scan_clean','accepted')) then
    raise exception 'IDENTITY_CORRECTION_DOCUMENT_NOT_CLEARED:%',v_doc.type using errcode='23514'; end if;
  end loop;
 end if;
 update public.identity_onboarding_cases set status='manual_review',submitted_at=now(),updated_at=now() where id=p_case_id;
 if v_correction then
  insert into public.identity_onboarding_audit(case_id,actor_user_id,actor_type,action,from_status,to_status,metadata)
  values(p_case_id,auth.uid(),'applicant','corrections_resubmitted','correction_required','manual_review',jsonb_build_object('review_action_id',v_action.id));
 end if;
 return jsonb_build_object('case_id',p_case_id,'status','manual_review','country_code',v_case.nationality_country_code,
  'configuration_revision',v_case.configuration_revision,'identifiers_verified',false,'corrections_resubmitted',v_correction);
end; $$;
