create or replace function public.identity_agent_intake_submit(p_intake_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_agent uuid:=auth.uid(); v_intake public.identity_agent_assisted_intakes; v_form jsonb; v_doc jsonb;
begin
 if v_agent is null or not exists(select 1 from public.agents a where a.user_id=v_agent and lower(a.status)='active') then raise exception 'ACTIVE_AGENT_REQUIRED' using errcode='42501'; end if;
 select * into v_intake from public.identity_agent_assisted_intakes where id=p_intake_id and agent_user_id=v_agent for update;
 if not found or v_intake.status<>'draft' then raise exception 'AGENT_ASSISTED_INTAKE_NOT_SUBMITTABLE' using errcode='23514'; end if;
 v_form:=v_intake.configuration_snapshot->'registration_form';
 perform public.identity_validate_registration_payload(v_form,v_intake.payload);
 for v_doc in select value from jsonb_array_elements(coalesce(v_form->'required_documents','[]'::jsonb)) loop
  if coalesce((v_doc->>'required')::boolean,true) and not exists(
   select 1 from public.identity_agent_assisted_intake_documents d where d.intake_id=v_intake.id
   and d.document_type=v_doc->>'type' and d.deleted_at is null and d.status in ('scan_pending','scan_clean','accepted')
  ) then raise exception 'IDENTITY_REGISTRATION_REQUIRED_DOCUMENT_MISSING:%',coalesce(v_doc->>'type','unknown') using errcode='23514'; end if;
 end loop;
 update public.identity_agent_assisted_intakes set status='awaiting_farmer_claim',updated_at=now() where id=p_intake_id;
 return jsonb_build_object('intake_id',p_intake_id,'status','awaiting_farmer_claim','country_code','NG','farmer_account_required',true,'document_scan_pending',exists(select 1 from public.identity_agent_assisted_intake_documents d where d.intake_id=p_intake_id and d.status='scan_pending' and d.deleted_at is null));
end $$;
