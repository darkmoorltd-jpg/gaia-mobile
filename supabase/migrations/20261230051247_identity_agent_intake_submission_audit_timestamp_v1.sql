alter table public.identity_agent_assisted_intakes add column if not exists submitted_at timestamptz;
create or replace function public.identity_agent_intake_submit(p_intake_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_agent uuid:=auth.uid(); v_intake public.identity_agent_assisted_intakes; v_form jsonb; v_doc jsonb; v_age integer;
begin
 if v_agent is null or not exists(select 1 from public.agents a where a.user_id=v_agent and lower(a.status)='active') then raise exception 'ACTIVE_AGENT_REQUIRED' using errcode='42501'; end if;
 select * into v_intake from public.identity_agent_assisted_intakes where id=p_intake_id and agent_user_id=v_agent for update;
 if not found or v_intake.status<>'draft' then raise exception 'AGENT_ASSISTED_INTAKE_NOT_SUBMITTABLE' using errcode='23514'; end if;
 v_form:=v_intake.configuration_snapshot->'registration_form';
 perform public.identity_validate_registration_payload(v_form,v_intake.payload);
 if coalesce(v_intake.payload->>'date_of_birth','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'IDENTITY_DATE_OF_BIRTH_REQUIRED' using errcode='22023'; end if;
 v_age:=extract(year from age(current_date,(v_intake.payload->>'date_of_birth')::date))::integer;
 if v_intake.nin_ciphertext is null then raise exception 'IDENTITY_NIN_REQUIRED' using errcode='23514'; end if;
 if v_age>=18 and v_intake.bvn_ciphertext is null then raise exception 'IDENTITY_BVN_REQUIRED_FOR_ADULT' using errcode='23514'; end if;
 if v_age<18 and v_intake.bvn_ciphertext is not null then raise exception 'IDENTITY_BVN_NOT_APPLICABLE_FOR_MINOR' using errcode='23514'; end if;
 for v_doc in select value from jsonb_array_elements(coalesce(v_form->'required_documents','[]'::jsonb)) loop
  if coalesce((v_doc->>'required')::boolean,true) and not exists(select 1 from public.identity_agent_assisted_intake_documents d where d.intake_id=v_intake.id and d.document_type=v_doc->>'type' and d.deleted_at is null and d.status in ('scan_pending','scan_clean','accepted')) then
   raise exception 'IDENTITY_REGISTRATION_REQUIRED_DOCUMENT_MISSING:%',coalesce(v_doc->>'type','unknown') using errcode='23514';
  end if;
 end loop;
 update public.identity_agent_assisted_intakes set status='awaiting_farmer_claim',submitted_at=now(),updated_at=now() where id=p_intake_id;
 return jsonb_build_object('intake_id',p_intake_id,'status','awaiting_farmer_claim','country_code','NG','farmer_account_required',true,'document_scan_pending',exists(select 1 from public.identity_agent_assisted_intake_documents d where d.intake_id=p_intake_id and d.status='scan_pending' and d.deleted_at is null));
end $$;

create or replace function public.identity_agent_intake_resume(p_intake_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_agent uuid:=auth.uid(); v_intake public.identity_agent_assisted_intakes; v_docs jsonb;
begin
 if v_agent is null or not exists(select 1 from public.agents a where a.user_id=v_agent and lower(a.status)='active') then raise exception 'ACTIVE_AGENT_REQUIRED' using errcode='42501'; end if;
 select * into v_intake from public.identity_agent_assisted_intakes where id=p_intake_id and agent_user_id=v_agent;
 if not found then raise exception 'AGENT_ASSISTED_INTAKE_NOT_FOUND' using errcode='P0002'; end if;
 select coalesce(jsonb_object_agg(q.document_type,q.status),'{}'::jsonb) into v_docs from (
  select distinct on(d.document_type) d.document_type,d.status from public.identity_agent_assisted_intake_documents d where d.intake_id=v_intake.id and d.deleted_at is null order by d.document_type,d.created_at desc) q;
 return jsonb_build_object('intake_id',v_intake.id,'status',v_intake.status,'payload',v_intake.payload,'documents',v_docs,'residence_country_code',v_intake.residence_country_code,'submitted_at',v_intake.submitted_at,'created_at',v_intake.created_at);
end $$;
