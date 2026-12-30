create or replace function public.identity_agent_intake_resume(p_intake_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_agent uuid:=auth.uid(); v_intake public.identity_agent_assisted_intakes; v_docs jsonb;
begin
 if v_agent is null or not exists(select 1 from public.agents a where a.user_id=v_agent and lower(a.status)='active') then raise exception 'ACTIVE_AGENT_REQUIRED' using errcode='42501'; end if;
 select * into v_intake from public.identity_agent_assisted_intakes where id=p_intake_id and agent_user_id=v_agent;
 if not found then raise exception 'AGENT_ASSISTED_INTAKE_NOT_FOUND' using errcode='P0002'; end if;
 select coalesce(jsonb_object_agg(q.document_type,q.status),'{}'::jsonb) into v_docs from (
  select distinct on(d.document_type) d.document_type,d.status from public.identity_agent_assisted_intake_documents d
  where d.intake_id=v_intake.id and d.deleted_at is null order by d.document_type,d.created_at desc) q;
 return jsonb_build_object('intake_id',v_intake.id,'status',v_intake.status,'payload',v_intake.payload,
   'documents',v_docs,'residence_country_code',v_intake.residence_country_code,'created_at',v_intake.created_at);
end $$;
