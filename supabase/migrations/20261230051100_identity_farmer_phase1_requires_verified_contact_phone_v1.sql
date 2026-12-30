create or replace function public.identity_farmer_registration_submit(p_case_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_case public.identity_onboarding_cases; v_form jsonb; v_doc jsonb;
begin
 if auth.uid() is null then raise exception 'IDENTITY_REGISTRATION_AUTH_REQUIRED' using errcode='42501'; end if;
 select * into v_case from public.identity_onboarding_cases where id=p_case_id and user_id=auth.uid() and subject_role='farmer' for update;
 if not found then raise exception 'IDENTITY_REGISTRATION_CASE_NOT_FOUND' using errcode='P0002'; end if;
 if v_case.status not in ('draft','rejected') then raise exception 'IDENTITY_REGISTRATION_CASE_NOT_SUBMITTABLE' using errcode='23514'; end if;
 if v_case.configuration_id is null or v_case.configuration_revision is null then raise exception 'IDENTITY_REGISTRATION_CONFIG_SNAPSHOT_MISSING' using errcode='23514'; end if;
 v_form:=v_case.configuration_snapshot->'registration_form';
 if jsonb_typeof(v_form)<>'object' or jsonb_typeof(v_form->'fields')<>'array' then raise exception 'IDENTITY_REGISTRATION_FORM_NOT_CONFIGURED' using errcode='23514'; end if;
 perform public.identity_validate_registration_payload(v_form,v_case.payload);
 if v_case.nationality_country_code='NG' and not exists(select 1 from public.user_phone_numbers p where p.user_id=auth.uid() and p.country_code='NG' and p.verified_at is not null and p.phone_e164=v_case.payload->>'phone') then
  raise exception 'IDENTITY_NIGERIAN_PHONE_MUST_BE_VERIFIED_ON_ACCOUNT' using errcode='42501';
 end if;
 if v_case.nationality_country_code='NG' and not exists(select 1 from public.identity_farmer_private_identifiers i where i.case_id=p_case_id and i.user_id=auth.uid() and i.nin_ciphertext is not null) then raise exception 'IDENTITY_NIN_REQUIRED' using errcode='23514'; end if;
 if v_case.nationality_country_code='NG' and extract(year from age(current_date,(v_case.payload->>'date_of_birth')::date))>=18 and not exists(select 1 from public.identity_farmer_private_identifiers i where i.case_id=p_case_id and i.user_id=auth.uid() and i.bvn_ciphertext is not null) then raise exception 'IDENTITY_BVN_REQUIRED_FOR_ADULT' using errcode='23514'; end if;
 for v_doc in select value from jsonb_array_elements(coalesce(v_form->'required_documents','[]'::jsonb)) loop
  if coalesce((v_doc->>'required')::boolean,true) and not exists(select 1 from public.identity_onboarding_documents d where d.case_id=v_case.id and d.user_id=auth.uid() and d.document_type=v_doc->>'type' and d.deleted_at is null and d.status in ('scan_clean','accepted')) then
   raise exception 'IDENTITY_REGISTRATION_REQUIRED_DOCUMENT_MISSING:%',coalesce(v_doc->>'type','unknown') using errcode='23514';
  end if;
 end loop;
 update public.identity_onboarding_cases set status='manual_review',submitted_at=now(),updated_at=now() where id=p_case_id;
 return jsonb_build_object('case_id',p_case_id,'status','manual_review','country_code',v_case.nationality_country_code,'configuration_revision',v_case.configuration_revision,'identifiers_verified',false);
end $$;
