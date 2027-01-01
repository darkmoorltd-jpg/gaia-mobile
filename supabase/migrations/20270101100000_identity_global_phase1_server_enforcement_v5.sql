-- Enforce the common non-Nigeria Phase 1 baseline in trusted database functions.
-- Nigeria is explicitly excluded; its existing Nigeria-specific requirements remain authoritative.
-- Account contact values are sourced from auth.users, not trusted from client payload.
create or replace function public.identity_farmer_registration_save_payload(p_case_id uuid,p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path=pg_catalog,public,auth
as $$
declare
  v_case public.identity_onboarding_cases;
  v_action public.identity_onboarding_review_actions;
  v_key text;
  v_requested text[];
  v_correction boolean;
  v_payload jsonb:=p_payload;
  v_email text;
  v_phone text;
  v_email_confirmed_at timestamptz;
  v_phone_confirmed_at timestamptz;
begin
  if auth.uid() is null then raise exception 'IDENTITY_REGISTRATION_AUTH_REQUIRED' using errcode='42501'; end if;
  if jsonb_typeof(p_payload)<>'object' or pg_column_size(p_payload)>65536 then
    raise exception 'IDENTITY_REGISTRATION_PAYLOAD_INVALID' using errcode='22023';
  end if;
  if p_payload ? 'nin' or p_payload ? 'bvn' then
    raise exception 'IDENTITY_RAW_IDENTIFIER_MUST_USE_PRIVATE_ENDPOINT' using errcode='42501';
  end if;
  select * into v_case from public.identity_onboarding_cases
    where id=p_case_id and user_id=auth.uid() and subject_role='farmer' for update;
  if not found then raise exception 'IDENTITY_REGISTRATION_CASE_NOT_FOUND' using errcode='P0002'; end if;
  v_correction:=v_case.status='correction_required';
  if v_correction then
    select * into v_action from public.identity_onboarding_review_actions
      where case_id=p_case_id and action_type='correction_requested' order by created_at desc limit 1;
    if not found then raise exception 'IDENTITY_CORRECTION_REQUEST_NOT_FOUND' using errcode='23514'; end if;
    v_requested:=coalesce(v_action.requested_field_keys,'{}');
  elsif v_case.status not in ('draft','rejected') then
    raise exception 'IDENTITY_REGISTRATION_CASE_NOT_EDITABLE' using errcode='23514';
  end if;

  if v_case.nationality_country_code<>'NG' then
    if not exists(select 1 from public.identity_global_phase1_baselines b
      where b.country_code=v_case.nationality_country_code and b.baseline_status='available') then
      raise exception 'IDENTITY_GLOBAL_PHASE1_BASELINE_UNAVAILABLE' using errcode='23514';
    end if;
    select u.email,u.phone,u.email_confirmed_at,u.phone_confirmed_at
      into v_email,v_phone,v_email_confirmed_at,v_phone_confirmed_at
      from auth.users u where u.id=auth.uid();
    if coalesce(v_email,'')='' or v_email_confirmed_at is null then
      raise exception 'IDENTITY_GLOBAL_VERIFIED_EMAIL_REQUIRED' using errcode='23514';
    end if;
    if coalesce(v_phone,'')='' or v_phone_confirmed_at is null then
      raise exception 'IDENTITY_GLOBAL_VERIFIED_PHONE_REQUIRED' using errcode='23514';
    end if;
    if length(btrim(coalesce(p_payload->>'full_name','')))<2 then
      raise exception 'IDENTITY_GLOBAL_FULL_NAME_REQUIRED' using errcode='23514';
    end if;
    if length(btrim(coalesce(p_payload->>'residential_address','')))<5 then
      raise exception 'IDENTITY_GLOBAL_RESIDENTIAL_ADDRESS_REQUIRED' using errcode='23514';
    end if;
    if coalesce((p_payload->>'privacy_acknowledged')::boolean,false) is not true then
      raise exception 'IDENTITY_GLOBAL_PRIVACY_ACKNOWLEDGEMENT_REQUIRED' using errcode='23514';
    end if;
    v_payload:=p_payload || jsonb_build_object(
      'contact_email',lower(v_email),
      'contact_phone',v_phone,
      'country_of_residence',v_case.residence_country_code
    );
  end if;

  if v_correction then
    for v_key in select key from (
      select jsonb_object_keys(coalesce(v_action.baseline_payload,'{}'::jsonb)) key
      union select jsonb_object_keys(v_payload) key
    ) keys loop
      if not (v_key=any(v_requested))
         and (v_payload->v_key) is distinct from (v_action.baseline_payload->v_key) then
        raise exception 'IDENTITY_FIELD_NOT_REQUESTED_FOR_CORRECTION:%',v_key using errcode='42501';
      end if;
    end loop;
  end if;

  update public.identity_onboarding_cases set payload=v_payload,
    status=case when v_correction then 'correction_required' else 'draft' end,
    decision_by=case when v_correction then decision_by else null end,
    decision_at=case when v_correction then decision_at else null end,
    decision_reason_code=case when v_correction then decision_reason_code else null end,
    decision_notes=case when v_correction then decision_notes else null end,
    updated_at=now()
  where id=p_case_id;
  return jsonb_build_object('case_id',p_case_id,'status',case when v_correction then 'correction_required' else 'draft' end);
end;
$$;

create or replace function public.identity_farmer_document_register(
  p_case_id uuid,p_document_type text,p_storage_path text,p_filename text,
  p_mime_type text,p_byte_size bigint,p_sha256_hex text
)
returns jsonb
language plpgsql
security definer
set search_path=pg_catalog,public,auth,storage
as $$
declare
  v_case public.identity_onboarding_cases;
  v_doc public.identity_onboarding_documents;
  v_allowed boolean:=false;
  v_requested boolean:=false;
begin
  if auth.uid() is null then raise exception 'IDENTITY_DOCUMENT_AUTH_REQUIRED' using errcode='42501'; end if;
  if p_document_type is null or length(p_document_type)<2 or length(p_document_type)>80 then
    raise exception 'IDENTITY_DOCUMENT_TYPE_INVALID' using errcode='22023';
  end if;
  if p_storage_path !~ ('^'||auth.uid()::text||'/'||p_case_id::text||'/[A-Za-z0-9._-]+$') then
    raise exception 'IDENTITY_DOCUMENT_PATH_INVALID' using errcode='22023';
  end if;
  if p_filename is null or length(p_filename)<1 or length(p_filename)>180
     or p_mime_type not in ('application/pdf','image/jpeg','image/png','image/webp')
     or p_byte_size not between 1 and 10485760 or p_sha256_hex !~ '^[a-f0-9]{64}$' then
    raise exception 'IDENTITY_DOCUMENT_METADATA_INVALID' using errcode='22023';
  end if;
  select * into v_case from public.identity_onboarding_cases
    where id=p_case_id and user_id=auth.uid() and subject_role='farmer' for update;
  if not found then raise exception 'IDENTITY_DOCUMENT_CASE_NOT_FOUND' using errcode='P0002'; end if;

  select exists(
    select 1 from jsonb_array_elements(coalesce(v_case.configuration_snapshot->'registration_form'->'required_documents','[]'::jsonb)) d
    where d->>'type'=p_document_type
  ) or exists(
    select 1 from public.identity_onboarding_documents d
    where d.case_id=p_case_id and d.document_type=p_document_type and d.deleted_at is null
  ) or (
    v_case.nationality_country_code<>'NG' and exists(
      select 1 from public.identity_global_phase1_baselines b,
        lateral jsonb_array_elements(coalesce(b.template->'documents','[]'::jsonb)) d
      where b.country_code=v_case.nationality_country_code and b.baseline_status='available'
        and d->>'type'=p_document_type
    )
  ) into v_allowed;
  if not v_allowed then raise exception 'IDENTITY_DOCUMENT_TYPE_NOT_CONFIGURED' using errcode='22023'; end if;

  if v_case.status='correction_required' then
    select coalesce((
      select p_document_type=any(a.requested_document_types)
      from public.identity_onboarding_review_actions a
      where a.case_id=p_case_id and a.action_type='correction_requested'
      order by a.created_at desc limit 1
    ),false) into v_requested;
    if not v_requested then raise exception 'IDENTITY_DOCUMENT_NOT_REQUESTED_FOR_CORRECTION' using errcode='42501'; end if;
  elsif v_case.status not in ('draft','rejected') then
    raise exception 'IDENTITY_DOCUMENT_CASE_NOT_EDITABLE' using errcode='23514';
  end if;

  if not exists(select 1 from storage.objects o
    where o.bucket_id='identity-onboarding-documents' and o.name=p_storage_path) then
    raise exception 'IDENTITY_DOCUMENT_OBJECT_NOT_FOUND' using errcode='P0002';
  end if;
  insert into public.identity_onboarding_documents(
    case_id,user_id,document_type,storage_bucket,storage_path,original_filename,mime_type,byte_size,sha256_hex,status
  ) values(
    p_case_id,auth.uid(),p_document_type,'identity-onboarding-documents',
    p_storage_path,p_filename,p_mime_type,p_byte_size,p_sha256_hex,'scan_pending'
  ) returning * into v_doc;
  return jsonb_build_object('document_id',v_doc.id,'status',v_doc.status,'document_type',v_doc.document_type);
end;
$$;

create or replace function public.identity_farmer_registration_submit(p_case_id uuid)
returns jsonb
language plpgsql
security definer
set search_path=pg_catalog,public,auth
as $$
declare
  v_case public.identity_onboarding_cases;
  v_form jsonb;
  v_field jsonb;
  v_doc jsonb;
  v_action public.identity_onboarding_review_actions;
  v_correction boolean;
  v_key text;
  v_email text;
  v_phone text;
  v_email_confirmed_at timestamptz;
  v_phone_confirmed_at timestamptz;
  v_baseline jsonb;
begin
  if auth.uid() is null then raise exception 'IDENTITY_REGISTRATION_AUTH_REQUIRED' using errcode='42501'; end if;
  select * into v_case from public.identity_onboarding_cases
    where id=p_case_id and user_id=auth.uid() and subject_role='farmer' for update;
  if not found then raise exception 'IDENTITY_REGISTRATION_CASE_NOT_FOUND' using errcode='P0002'; end if;
  v_correction:=v_case.status='correction_required';
  if v_case.status not in ('draft','rejected','correction_required') then
    raise exception 'IDENTITY_REGISTRATION_CASE_NOT_SUBMITTABLE' using errcode='23514';
  end if;
  if v_case.configuration_id is null or v_case.configuration_revision is null then
    raise exception 'IDENTITY_REGISTRATION_CONFIG_SNAPSHOT_MISSING' using errcode='23514';
  end if;
  v_form:=v_case.configuration_snapshot->'registration_form';
  if jsonb_typeof(v_form)<>'object' or jsonb_typeof(v_form->'fields')<>'array' then
    raise exception 'IDENTITY_REGISTRATION_FORM_NOT_CONFIGURED' using errcode='23514';
  end if;
  if v_correction then
    select * into v_action from public.identity_onboarding_review_actions
      where case_id=p_case_id and action_type='correction_requested' order by created_at desc limit 1;
    if not found then raise exception 'IDENTITY_CORRECTION_REQUEST_NOT_FOUND' using errcode='23514'; end if;
  end if;

  perform public.identity_validate_registration_payload(v_form,v_case.payload);

  if v_case.nationality_country_code='NG' then
    if not exists(select 1 from public.user_phone_numbers p
      where p.user_id=auth.uid() and p.country_code='NG' and p.verified_at is not null
        and p.phone_e164=v_case.payload->>'phone') then
      raise exception 'IDENTITY_NIGERIAN_PHONE_MUST_BE_VERIFIED_ON_ACCOUNT' using errcode='42501';
    end if;
    if not exists(select 1 from public.identity_farmer_private_identifiers i
      where i.case_id=p_case_id and i.user_id=auth.uid() and i.nin_ciphertext is not null) then
      raise exception 'IDENTITY_NIN_REQUIRED' using errcode='23514';
    end if;
    if extract(year from age(current_date,(v_case.payload->>'date_of_birth')::date))>=18
      and not exists(select 1 from public.identity_farmer_private_identifiers i
        where i.case_id=p_case_id and i.user_id=auth.uid() and i.bvn_ciphertext is not null) then
      raise exception 'IDENTITY_BVN_REQUIRED_FOR_ADULT' using errcode='23514';
    end if;
  else
    select b.template into v_baseline from public.identity_global_phase1_baselines b
      where b.country_code=v_case.nationality_country_code and b.baseline_status='available';
    if not found then raise exception 'IDENTITY_GLOBAL_PHASE1_BASELINE_UNAVAILABLE' using errcode='23514'; end if;

    select u.email,u.phone,u.email_confirmed_at,u.phone_confirmed_at
      into v_email,v_phone,v_email_confirmed_at,v_phone_confirmed_at
      from auth.users u where u.id=auth.uid();
    if coalesce(v_email,'')='' or v_email_confirmed_at is null
       or lower(v_case.payload->>'contact_email') is distinct from lower(v_email) then
      raise exception 'IDENTITY_GLOBAL_VERIFIED_EMAIL_REQUIRED' using errcode='23514';
    end if;
    if coalesce(v_phone,'')='' or v_phone_confirmed_at is null
       or v_case.payload->>'contact_phone' is distinct from v_phone then
      raise exception 'IDENTITY_GLOBAL_VERIFIED_PHONE_REQUIRED' using errcode='23514';
    end if;
    if length(btrim(coalesce(v_case.payload->>'full_name','')))<2 then
      raise exception 'IDENTITY_GLOBAL_FULL_NAME_REQUIRED' using errcode='23514';
    end if;
    if length(btrim(coalesce(v_case.payload->>'residential_address','')))<5 then
      raise exception 'IDENTITY_GLOBAL_RESIDENTIAL_ADDRESS_REQUIRED' using errcode='23514';
    end if;
    if v_case.payload->>'country_of_residence' is distinct from v_case.residence_country_code::text then
      raise exception 'IDENTITY_GLOBAL_RESIDENCE_COUNTRY_MISMATCH' using errcode='23514';
    end if;
    if coalesce((v_case.payload->>'privacy_acknowledged')::boolean,false) is not true then
      raise exception 'IDENTITY_GLOBAL_PRIVACY_ACKNOWLEDGEMENT_REQUIRED' using errcode='23514';
    end if;

    for v_doc in select value from jsonb_array_elements(coalesce(v_baseline->'documents','[]'::jsonb)) loop
      if coalesce((v_doc->>'required')::boolean,true) then
        if not exists(
          select 1 from (
            select d.status from public.identity_onboarding_documents d
            where d.case_id=v_case.id and d.user_id=auth.uid()
              and d.document_type=v_doc->>'type' and d.deleted_at is null
            order by d.created_at desc,d.id desc limit 1
          ) latest where latest.status in ('scan_clean','accepted')
        ) then
          raise exception 'IDENTITY_GLOBAL_REQUIRED_DOCUMENT_MISSING_OR_NOT_CLEARED:%',
            coalesce(v_doc->>'type','unknown') using errcode='23514';
        end if;
      end if;
    end loop;
  end if;

  for v_doc in select value from jsonb_array_elements(coalesce(v_form->'required_documents','[]'::jsonb)) loop
    if coalesce((v_doc->>'required')::boolean,true) and not exists(
      select 1 from (
        select d.status from public.identity_onboarding_documents d
        where d.case_id=v_case.id and d.user_id=auth.uid()
          and d.document_type=v_doc->>'type' and d.deleted_at is null
        order by d.created_at desc,d.id desc limit 1
      ) latest where latest.status in ('scan_clean','accepted')
    ) then
      raise exception 'IDENTITY_REGISTRATION_REQUIRED_DOCUMENT_MISSING_OR_NOT_CLEARED:%',
        coalesce(v_doc->>'type','unknown') using errcode='23514';
    end if;
  end loop;

  if v_correction then
    for v_doc in select unnest(coalesce(v_action.requested_document_types,'{}'::text[])) as type loop
      if not exists(select 1 from (
        select d.status from public.identity_onboarding_documents d
        where d.case_id=v_case.id and d.user_id=auth.uid()
          and d.document_type=v_doc.type and d.deleted_at is null
        order by d.created_at desc,d.id desc limit 1
      ) latest where latest.status in ('scan_clean','accepted')) then
        raise exception 'IDENTITY_CORRECTION_DOCUMENT_NOT_CLEARED:%',v_doc.type using errcode='23514';
      end if;
    end loop;
  end if;

  update public.identity_onboarding_cases set status='manual_review',submitted_at=now(),updated_at=now()
    where id=p_case_id;
  if v_correction then
    insert into public.identity_onboarding_audit(case_id,actor_user_id,actor_type,action,from_status,to_status,metadata)
    values(p_case_id,auth.uid(),'applicant','corrections_resubmitted','correction_required','manual_review',
      jsonb_build_object('review_action_id',v_action.id));
  end if;
  return jsonb_build_object('case_id',p_case_id,'status','manual_review',
    'country_code',v_case.nationality_country_code,
    'configuration_revision',v_case.configuration_revision,
    'identifiers_verified',false,'corrections_resubmitted',v_correction);
end;
$$;

revoke all on function public.identity_farmer_registration_save_payload(uuid,jsonb) from public,anon;
revoke all on function public.identity_farmer_document_register(uuid,text,text,text,text,bigint,text) from public,anon;
revoke all on function public.identity_farmer_registration_submit(uuid) from public,anon;
grant execute on function public.identity_farmer_registration_save_payload(uuid,jsonb) to authenticated;
grant execute on function public.identity_farmer_document_register(uuid,text,text,text,text,bigint,text) to authenticated;
grant execute on function public.identity_farmer_registration_submit(uuid) to authenticated;
