-- Requested replacement evidence must be the latest active revision and scan-clean.
CREATE OR REPLACE FUNCTION public.admin_decide_identity_case(p_case_id uuid, p_decision text, p_reason_code text, p_notes text DEFAULT NULL::text)
 RETURNS identity_onboarding_cases
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'auth'
AS $function$
declare
  v_actor uuid:=auth.uid(); v_case public.identity_onboarding_cases;
  v_country char(2); v_from text; v_full_name text;
begin
  if v_actor is null then raise exception 'IDENTITY_ADMIN_AUTH_REQUIRED' using errcode='42501'; end if;
  if p_decision not in ('approved','rejected') then raise exception 'IDENTITY_ADMIN_DECISION_INVALID' using errcode='22023'; end if;
  if p_reason_code is null or p_reason_code !~ '^[A-Z0-9_.-]{3,64}$' then raise exception 'IDENTITY_ADMIN_REASON_CODE_REQUIRED' using errcode='22023'; end if;
  if p_notes is not null and length(p_notes)>2000 then raise exception 'IDENTITY_ADMIN_NOTES_TOO_LONG' using errcode='22023'; end if;
  select * into v_case from public.identity_onboarding_cases where id=p_case_id for update;
  if not found then raise exception 'IDENTITY_CASE_NOT_FOUND' using errcode='P0002'; end if;
  v_from:=v_case.status; v_country:=coalesce(v_case.nationality_country_code,v_case.operating_country_code,v_case.residence_country_code);
  if not public.has_warehouse_role(array['super_admin']::text[]) and not exists(
    select 1 from public.identity_onboarding_admin_assignments a where a.admin_user_id=v_actor
      and a.country_code=v_country and a.active and a.revoked_at is null
  ) then raise exception 'IDENTITY_COUNTRY_ADMIN_REQUIRED' using errcode='42501'; end if;
  if v_case.user_id=v_actor then raise exception 'IDENTITY_ADMIN_SELF_APPROVAL_FORBIDDEN' using errcode='42501'; end if;
  if v_case.status not in ('manual_review','ministry_review','verification_pending') then raise exception 'IDENTITY_CASE_NOT_READY_FOR_ADMIN_DECISION' using errcode='23514'; end if;
  if not exists(select 1 from public.identity_onboarding_recommendations r where r.case_id=p_case_id)
    and not exists(select 1 from public.identity_onboarding_review_actions a where a.case_id=p_case_id and a.action_type='escalated_to_admin')
    then raise exception 'IDENTITY_REVIEW_RECOMMENDATION_OR_ESCALATION_REQUIRED' using errcode='23514'; end if;
  if exists(select 1 from public.identity_onboarding_review_actions requested
    cross join lateral unnest(requested.requested_document_types) requested_type
    where requested.case_id=p_case_id and requested.action_type='evidence_requested'
      and not exists(select 1 from (select d.status from public.identity_onboarding_documents d where d.case_id=p_case_id
        and d.document_type=requested_type and d.deleted_at is null order by d.created_at desc,d.id desc limit 1) latest_requested
        where latest_requested.status in ('scan_clean','accepted')))
    then raise exception 'IDENTITY_REQUESTED_EVIDENCE_NOT_CLEARED' using errcode='23514'; end if;
  if p_decision='approved' and exists(
    select 1 from (
      select distinct on (d.document_type) d.status
      from public.identity_onboarding_documents d
      where d.case_id=p_case_id and d.deleted_at is null
      order by d.document_type,d.created_at desc,d.id desc
    ) latest_document where latest_document.status not in ('scan_clean','accepted')
  ) then raise exception 'IDENTITY_CASE_HAS_UNCLEARED_DOCUMENTS' using errcode='23514'; end if;

  -- Enforce Nigeria's approved NIN/BVN policy at the final decision boundary too.
  -- This prevents legacy or bypassed submissions from being approved without the private credential record.
  if p_decision='approved' and v_case.subject_role='farmer' and v_country='NG' then
    if coalesce(v_case.payload->>'date_of_birth','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      raise exception 'IDENTITY_DATE_OF_BIRTH_REQUIRED_FOR_NG_APPROVAL' using errcode='23514';
    end if;
    if not exists(select 1 from public.identity_farmer_private_identifiers i
      where i.case_id=p_case_id and i.country_code='NG' and i.nin_ciphertext is not null) then
      raise exception 'IDENTITY_NIN_REQUIRED_FOR_ADMIN_APPROVAL' using errcode='23514';
    end if;
    if extract(year from age(current_date,(v_case.payload->>'date_of_birth')::date))>=18
      and not exists(select 1 from public.identity_farmer_private_identifiers i
        where i.case_id=p_case_id and i.country_code='NG' and i.bvn_ciphertext is not null) then
      raise exception 'IDENTITY_BVN_REQUIRED_FOR_ADULT_ADMIN_APPROVAL' using errcode='23514';
    end if;
  end if;

  if p_decision='approved' and v_case.subject_role<>'farmer' and not exists(
    select 1 from public.identity_verification_attempts a where a.case_id=p_case_id
      and a.subject_user_id=v_case.user_id and a.country_code=v_country and a.status='verified' and a.completed_at is not null
  ) then raise exception 'IDENTITY_VERIFICATION_NOT_PASSED' using errcode='23514'; end if;

  update public.identity_onboarding_cases set status=p_decision,decision_by=v_actor,decision_at=now(),
    decision_reason_code=p_reason_code,decision_notes=p_notes,updated_at=now()
    where id=p_case_id returning * into v_case;

  if p_decision='approved' and v_case.subject_role='farmer' then
    v_full_name:=coalesce(nullif(trim(concat_ws(' ',nullif(v_case.payload->>'first_name',''),
      nullif(v_case.payload->>'middle_name',''),nullif(v_case.payload->>'last_name',''))),''),
      nullif(v_case.payload->>'full_name',''),nullif(v_case.payload->>'legal_name',''));
    insert into public.farmer_registry(user_id,full_name,phone,state,lga,date_of_birth,gender)
    values(v_case.user_id,v_full_name,nullif(v_case.payload->>'phone',''),
      coalesce(nullif(v_case.payload->>'residence_state',''),nullif(v_case.payload->>'state','')),
      coalesce(nullif(v_case.payload->>'residence_lga',''),nullif(v_case.payload->>'lga','')),
      case when coalesce(v_case.payload->>'date_of_birth','') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        then (v_case.payload->>'date_of_birth')::date else null end,
      coalesce(nullif(v_case.payload->>'gender',''),nullif(v_case.payload->>'sex','')))
    on conflict(user_id) do update set full_name=coalesce(excluded.full_name,farmer_registry.full_name),
      phone=coalesce(excluded.phone,farmer_registry.phone),state=coalesce(excluded.state,farmer_registry.state),
      lga=coalesce(excluded.lga,farmer_registry.lga),date_of_birth=coalesce(excluded.date_of_birth,farmer_registry.date_of_birth),
      gender=coalesce(excluded.gender,farmer_registry.gender),updated_at=now();
  end if;
  insert into public.identity_onboarding_audit(case_id,actor_user_id,actor_type,action,from_status,to_status,metadata)
    values(p_case_id,v_actor,'admin','admin_final_decision',v_from,p_decision,
      jsonb_build_object('reason_code',p_reason_code,'manual_evidence_review',v_case.subject_role='farmer'));
  insert into public.identity_onboarding_review_actions(case_id,actor_user_id,actor_role,action_type,reason_code,message)
    values(p_case_id,v_actor,'admin','admin_decision_recorded',p_reason_code,p_notes);
  return v_case;
end;
$function$
;
