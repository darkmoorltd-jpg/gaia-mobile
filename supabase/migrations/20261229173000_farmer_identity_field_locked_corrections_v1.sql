-- Admin-directed, field-scoped farmer identity corrections.
-- Only the selected fields/documents may be changed during correction_required.
-- All other payload keys remain server-side immutable for this correction cycle.

alter table public.identity_onboarding_cases
  drop constraint if exists identity_onboarding_cases_status_check;
alter table public.identity_onboarding_cases
  add constraint identity_onboarding_cases_status_check
  check (status = any (array[
    'draft','submitted','documents_pending','verification_pending','verified',
    'rejected','manual_review','ministry_review','approved','suspended','correction_required'
  ]));

alter table public.identity_onboarding_review_actions
  drop constraint if exists identity_onboarding_review_actions_action_type_check;
alter table public.identity_onboarding_review_actions
  add constraint identity_onboarding_review_actions_action_type_check
  check (action_type = any (array[
    'evidence_requested','evidence_response_submitted','escalated_to_admin',
    'admin_review_opened','admin_decision_recorded','correction_requested','correction_resubmitted'
  ]));

alter table public.identity_onboarding_review_actions
  add column if not exists requested_field_keys text[] not null default '{}',
  add column if not exists field_instructions jsonb not null default '{}'::jsonb,
  add column if not exists baseline_payload jsonb not null default '{}'::jsonb;

create or replace function public.identity_admin_request_farmer_corrections(
  p_case_id uuid,
  p_field_keys text[],
  p_document_types text[],
  p_field_instructions jsonb default '{}'::jsonb,
  p_message text default null,
  p_reason_code text default 'CORRECTION_REQUIRED'
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_actor uuid := auth.uid();
  v_case public.identity_onboarding_cases;
  v_country char(2);
  v_fields jsonb;
  v_docs jsonb;
  v_key text;
  v_doc_type text;
  v_fields_clean text[] := coalesce(p_field_keys, '{}');
  v_docs_clean text[] := coalesce(p_document_types, '{}');
  v_action uuid;
begin
  if v_actor is null then raise exception 'IDENTITY_ADMIN_AUTH_REQUIRED' using errcode='42501'; end if;
  if p_reason_code is null or p_reason_code !~ '^[A-Z0-9_.-]{3,64}$' then raise exception 'IDENTITY_CORRECTION_REASON_INVALID' using errcode='22023'; end if;
  if p_message is not null and length(p_message)>2000 then raise exception 'IDENTITY_CORRECTION_MESSAGE_TOO_LONG' using errcode='22023'; end if;
  if jsonb_typeof(coalesce(p_field_instructions,'{}'::jsonb)) <> 'object' or pg_column_size(coalesce(p_field_instructions,'{}'::jsonb))>16384 then
    raise exception 'IDENTITY_CORRECTION_INSTRUCTIONS_INVALID' using errcode='22023';
  end if;
  if cardinality(v_fields_clean)>100 or cardinality(v_docs_clean)>20 then raise exception 'IDENTITY_CORRECTION_SCOPE_TOO_LARGE' using errcode='22023'; end if;
  if cardinality(v_fields_clean)=0 and cardinality(v_docs_clean)=0 then raise exception 'IDENTITY_CORRECTION_EMPTY_REQUEST' using errcode='22023'; end if;

  select * into v_case from public.identity_onboarding_cases where id=p_case_id and subject_role='farmer' for update;
  if not found then raise exception 'IDENTITY_CASE_NOT_FOUND' using errcode='P0002'; end if;
  v_country := coalesce(v_case.nationality_country_code,v_case.operating_country_code,v_case.residence_country_code);
  if not public.has_warehouse_role(array['super_admin']::text[])
     and not exists(select 1 from public.identity_onboarding_admin_assignments a where a.admin_user_id=v_actor and a.country_code=v_country and a.active and a.revoked_at is null)
  then raise exception 'IDENTITY_COUNTRY_ADMIN_REQUIRED' using errcode='42501'; end if;
  if v_case.user_id=v_actor then raise exception 'IDENTITY_ADMIN_SELF_REVIEW_FORBIDDEN' using errcode='42501'; end if;
  if v_case.status not in ('manual_review','ministry_review','verification_pending','submitted','documents_pending') then
    raise exception 'IDENTITY_CASE_NOT_ELIGIBLE_FOR_CORRECTION_REQUEST' using errcode='23514';
  end if;

  v_fields := coalesce(v_case.configuration_snapshot->'registration_form'->'fields','[]'::jsonb);
  v_docs := coalesce(v_case.configuration_snapshot->'registration_form'->'required_documents','[]'::jsonb);
  foreach v_key in array v_fields_clean loop
    if not exists(select 1 from jsonb_array_elements(v_fields) f where f->>'key'=v_key) then
      raise exception 'IDENTITY_CORRECTION_FIELD_NOT_CONFIGURED:%',v_key using errcode='22023';
    end if;
  end loop;
  foreach v_doc_type in array v_docs_clean loop
    if not exists(select 1 from jsonb_array_elements(v_docs) d where d->>'type'=v_doc_type)
       and not exists(select 1 from public.identity_onboarding_documents d where d.case_id=p_case_id and d.document_type=v_doc_type and d.deleted_at is null) then
      raise exception 'IDENTITY_CORRECTION_DOCUMENT_NOT_CONFIGURED:%',v_doc_type using errcode='22023';
    end if;
  end loop;
  if exists(
    select 1 from jsonb_object_keys(coalesce(p_field_instructions,'{}'::jsonb)) as requested_key(key)
    where not (requested_key.key = any(v_fields_clean))
  ) then raise exception 'IDENTITY_CORRECTION_INSTRUCTION_FIELD_NOT_REQUESTED' using errcode='22023'; end if;

  insert into public.identity_onboarding_review_actions(
    case_id,actor_user_id,actor_role,action_type,reason_code,message,
    requested_document_types,requested_field_keys,field_instructions,baseline_payload
  ) values (
    p_case_id,v_actor,'admin','correction_requested',p_reason_code,nullif(trim(p_message),''),
    v_docs_clean,v_fields_clean,coalesce(p_field_instructions,'{}'::jsonb),v_case.payload
  ) returning id into v_action;

  update public.identity_onboarding_cases
  set status='correction_required',decision_by=null,decision_at=null,
      decision_reason_code=null,decision_notes=null,updated_at=now()
  where id=p_case_id;

  insert into public.identity_onboarding_audit(case_id,actor_user_id,actor_type,action,from_status,to_status,metadata)
  values(p_case_id,v_actor,'admin','correction_requested',v_case.status,'correction_required',
    jsonb_build_object('review_action_id',v_action,'field_keys',to_jsonb(v_fields_clean),
      'document_types',to_jsonb(v_docs_clean),'reason_code',p_reason_code));

  return jsonb_build_object('review_action_id',v_action,'case_id',p_case_id,'status','correction_required');
end;
$$;

create or replace function public.identity_farmer_registration_resume(p_country_code character)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_case public.identity_onboarding_cases;
  v_docs jsonb;
  v_correction jsonb;
begin
  if auth.uid() is null then raise exception 'IDENTITY_REGISTRATION_AUTH_REQUIRED' using errcode='42501'; end if;
  select * into v_case from public.identity_onboarding_cases
  where user_id=auth.uid() and subject_role='farmer' and nationality_country_code=p_country_code
  order by created_at desc limit 1;
  if not found then return jsonb_build_object('found',false); end if;

  select coalesce(jsonb_object_agg(latest.document_type,latest.status),'{}'::jsonb) into v_docs
  from (
    select distinct on (d.document_type) d.document_type,d.status
    from public.identity_onboarding_documents d
    where d.case_id=v_case.id and d.deleted_at is null
    order by d.document_type,d.created_at desc
  ) latest;

  select jsonb_build_object(
    'id',a.id,'requested_field_keys',to_jsonb(a.requested_field_keys),
    'requested_document_types',to_jsonb(a.requested_document_types),
    'field_instructions',a.field_instructions,'message',a.message,'created_at',a.created_at
  ) into v_correction
  from public.identity_onboarding_review_actions a
  where a.case_id=v_case.id and a.action_type='correction_requested'
  order by a.created_at desc limit 1;

  return jsonb_build_object(
    'found',true,'case_id',v_case.id,'status',v_case.status,'payload',v_case.payload,
    'configuration_id',v_case.configuration_id,'configuration_revision',v_case.configuration_revision,
    'documents',v_docs,'correction_request',v_correction
  );
end;
$$;

create or replace function public.identity_farmer_registration_save_payload(p_case_id uuid,p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_case public.identity_onboarding_cases;
  v_action public.identity_onboarding_review_actions;
  v_updates jsonb := '{}'::jsonb;
  v_key text;
begin
  if auth.uid() is null then raise exception 'IDENTITY_REGISTRATION_AUTH_REQUIRED' using errcode='42501'; end if;
  if jsonb_typeof(p_payload)<>'object' or pg_column_size(p_payload)>65536 then raise exception 'IDENTITY_REGISTRATION_PAYLOAD_INVALID' using errcode='22023'; end if;
  select * into v_case from public.identity_onboarding_cases
  where id=p_case_id and user_id=auth.uid() and subject_role='farmer' for update;
  if not found then raise exception 'IDENTITY_REGISTRATION_CASE_NOT_FOUND' using errcode='P0002'; end if;

  if v_case.status='correction_required' then
    select * into v_action from public.identity_onboarding_review_actions
    where case_id=p_case_id and action_type='correction_requested'
    order by created_at desc limit 1;
    if not found then raise exception 'IDENTITY_CORRECTION_REQUEST_NOT_FOUND' using errcode='23514'; end if;
    foreach v_key in array v_action.requested_field_keys loop
      if p_payload ? v_key then v_updates := v_updates || jsonb_build_object(v_key,p_payload->v_key); end if;
    end loop;
    update public.identity_onboarding_cases set payload=payload || v_updates,updated_at=now() where id=p_case_id;
    return jsonb_build_object('case_id',p_case_id,'status','correction_required','updated_field_keys',to_jsonb(v_action.requested_field_keys));
  end if;

  if v_case.status not in ('draft','rejected') then raise exception 'IDENTITY_REGISTRATION_CASE_NOT_EDITABLE' using errcode='23514'; end if;
  update public.identity_onboarding_cases
  set payload=p_payload,status='draft',decision_by=null,decision_at=null,
      decision_reason_code=null,decision_notes=null,updated_at=now()
  where id=p_case_id;
  return jsonb_build_object('case_id',p_case_id,'status','draft');
end;
$$;

create or replace function public.identity_farmer_document_register(
  p_case_id uuid,p_document_type text,p_storage_path text,p_filename text,
  p_mime_type text,p_byte_size bigint,p_sha256_hex text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_case public.identity_onboarding_cases;
  v_doc public.identity_onboarding_documents;
  v_allowed boolean := false;
  v_requested boolean := false;
begin
  if auth.uid() is null then raise exception 'IDENTITY_DOCUMENT_AUTH_REQUIRED' using errcode='42501'; end if;
  if p_document_type is null or length(p_document_type)<2 or length(p_document_type)>80 then raise exception 'IDENTITY_DOCUMENT_TYPE_INVALID' using errcode='22023'; end if;
  if p_storage_path !~ ('^'||auth.uid()::text||'/'||p_case_id::text||'/[A-Za-z0-9._-]+$') then raise exception 'IDENTITY_DOCUMENT_PATH_INVALID' using errcode='22023'; end if;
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

  if not exists(select 1 from storage.objects o where o.bucket_id='identity-onboarding-documents' and o.name=p_storage_path) then raise exception 'IDENTITY_DOCUMENT_OBJECT_NOT_FOUND' using errcode='P0002'; end if;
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
set search_path = pg_catalog, public, auth
as $$
declare
  v_case public.identity_onboarding_cases;
  v_form jsonb;
  v_field jsonb;
  v_key text;
  v_required_docs jsonb;
  v_doc jsonb;
  v_action public.identity_onboarding_review_actions;
  v_from text;
begin
  if auth.uid() is null then raise exception 'IDENTITY_REGISTRATION_AUTH_REQUIRED' using errcode='42501'; end if;
  select * into v_case from public.identity_onboarding_cases
  where id=p_case_id and user_id=auth.uid() and subject_role='farmer' for update;
  if not found then raise exception 'IDENTITY_REGISTRATION_CASE_NOT_FOUND' using errcode='P0002'; end if;
  if v_case.status not in ('draft','rejected','correction_required') then raise exception 'IDENTITY_REGISTRATION_CASE_NOT_SUBMITTABLE' using errcode='23514'; end if;
  if v_case.configuration_id is null or v_case.configuration_revision is null then raise exception 'IDENTITY_REGISTRATION_CONFIG_SNAPSHOT_MISSING' using errcode='23514'; end if;
  v_form:=v_case.configuration_snapshot->'registration_form';
  if jsonb_typeof(v_form)<>'object' or jsonb_typeof(v_form->'fields')<>'array' then raise exception 'IDENTITY_REGISTRATION_FORM_NOT_CONFIGURED' using errcode='23514'; end if;
  perform public.identity_validate_registration_payload(v_form,v_case.payload);
  v_required_docs:=coalesce(v_form->'required_documents','[]'::jsonb);
  if jsonb_typeof(v_required_docs)<>'array' then raise exception 'IDENTITY_REGISTRATION_DOCUMENT_CONFIG_INVALID' using errcode='22023'; end if;

  if v_case.status='correction_required' then
    select * into v_action from public.identity_onboarding_review_actions
    where case_id=p_case_id and action_type='correction_requested'
    order by created_at desc limit 1;
    if not found then raise exception 'IDENTITY_CORRECTION_REQUEST_NOT_FOUND' using errcode='23514'; end if;
    foreach v_key in array v_action.requested_field_keys loop
      if (v_case.payload->v_key) is not distinct from (v_action.baseline_payload->v_key) then
        raise exception 'IDENTITY_CORRECTION_FIELD_NOT_CHANGED:%',v_key using errcode='23514';
      end if;
    end loop;
    foreach v_key in array v_action.requested_document_types loop
      if not exists(
        select 1 from public.identity_onboarding_documents d
        where d.case_id=p_case_id and d.document_type=v_key
          and d.created_at>v_action.created_at and d.deleted_at is null
          and d.status in ('scan_clean','accepted')
      ) then raise exception 'IDENTITY_CORRECTION_DOCUMENT_NOT_CLEARED:%',v_key using errcode='23514'; end if;
    end loop;
  end if;

  for v_field in select value from jsonb_array_elements(v_form->'fields') loop
    if coalesce((v_field->>'required')::boolean,false) then
      v_key:=v_field->>'key';
      if v_key is null or coalesce(v_case.payload->>v_key,'')='' then raise exception 'IDENTITY_REGISTRATION_REQUIRED_FIELD_MISSING:%',coalesce(v_key,'unknown') using errcode='23514'; end if;
    end if;
  end loop;
  for v_doc in select value from jsonb_array_elements(v_required_docs) loop
    if not exists(
      select 1 from public.identity_onboarding_documents d
      where d.case_id=v_case.id and d.user_id=auth.uid()
        and d.document_type=v_doc->>'type' and d.deleted_at is null
        and d.status in ('scan_clean','accepted')
    ) then raise exception 'IDENTITY_REGISTRATION_REQUIRED_DOCUMENT_MISSING:%',coalesce(v_doc->>'type','unknown') using errcode='23514'; end if;
  end loop;

  v_from:=v_case.status;
  update public.identity_onboarding_cases set status='manual_review',submitted_at=now(),updated_at=now() where id=p_case_id;
  if v_from='correction_required' then
    insert into public.identity_onboarding_review_actions(case_id,actor_user_id,actor_role,action_type,reason_code,message)
    values(p_case_id,auth.uid(),'applicant','correction_resubmitted','CORRECTION_RESUBMITTED','Applicant submitted requested corrections.');
    insert into public.identity_onboarding_audit(case_id,actor_user_id,actor_type,action,from_status,to_status,metadata)
    values(p_case_id,auth.uid(),'applicant','correction_resubmitted',v_from,'manual_review',jsonb_build_object('review_action_id',v_action.id));
  end if;
  return jsonb_build_object('case_id',p_case_id,'status','manual_review','country_code',v_case.nationality_country_code,'configuration_revision',v_case.configuration_revision);
end;
$$;

revoke all on function public.identity_admin_request_farmer_corrections(uuid,text[],text[],jsonb,text,text) from public,anon;
grant execute on function public.identity_admin_request_farmer_corrections(uuid,text[],text[],jsonb,text,text) to authenticated;
revoke all on function public.identity_farmer_document_register(uuid,text,text,text,text,bigint,text) from public,anon;
grant execute on function public.identity_farmer_document_register(uuid,text,text,text,text,bigint,text) to authenticated;
revoke all on function public.identity_farmer_registration_resume(character) from public,anon;
grant execute on function public.identity_farmer_registration_resume(character) to authenticated;
revoke all on function public.identity_farmer_registration_save_payload(uuid,jsonb) from public,anon;
grant execute on function public.identity_farmer_registration_save_payload(uuid,jsonb) to authenticated;
revoke all on function public.identity_farmer_registration_submit(uuid) from public,anon;
grant execute on function public.identity_farmer_registration_submit(uuid) to authenticated;
