create or replace function public.identity_agent_can_upload_onboarding_document(p_case_id uuid,p_agent_user_id uuid)
returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
 select exists(select 1 from public.identity_agent_assisted_registrations x
 join public.identity_onboarding_cases c on c.id=x.case_id join public.agents a on a.user_id=x.agent_user_id
 where x.case_id=p_case_id and x.agent_user_id=p_agent_user_id and x.farmer_user_id=c.user_id
 and c.nationality_country_code='NG' and lower(a.status)='active' and c.status in ('draft','rejected'))
$$;
drop policy if exists identity_agent_doc_insert_assisted on storage.objects;
create policy identity_agent_doc_insert_assisted on storage.objects for insert to authenticated
with check(bucket_id='identity-onboarding-documents' and (storage.foldername(name))[1]=auth.uid()::text
and public.identity_agent_can_upload_onboarding_document(
 case when (storage.foldername(name))[2] ~* '^[0-9a-f-]{36}$' then ((storage.foldername(name))[2])::uuid else null end,auth.uid()));

create or replace function public.identity_agent_registration_resume(p_case_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_agent uuid:=auth.uid(); v_case public.identity_onboarding_cases; v_docs jsonb;
begin
 if v_agent is null or not exists(select 1 from public.agents a where a.user_id=v_agent and lower(a.status)='active') then raise exception 'ACTIVE_AGENT_REQUIRED' using errcode='42501'; end if;
 select c.* into v_case from public.identity_onboarding_cases c join public.identity_agent_assisted_registrations x on x.case_id=c.id
 where c.id=p_case_id and x.agent_user_id=v_agent and x.farmer_user_id=c.user_id and c.nationality_country_code='NG';
 if not found then raise exception 'AGENT_ASSISTED_CASE_NOT_FOUND' using errcode='P0002'; end if;
 select coalesce(jsonb_object_agg(q.document_type,q.status),'{}'::jsonb) into v_docs from (
 select distinct on(d.document_type) d.document_type,d.status from public.identity_onboarding_documents d
 where d.case_id=v_case.id and d.deleted_at is null order by d.document_type,d.created_at desc) q;
 return jsonb_build_object('case_id',v_case.id,'farmer_user_id',v_case.user_id,'status',v_case.status,'payload',v_case.payload,'documents',v_docs,'submitted_at',v_case.submitted_at);
end $$;
revoke all on function public.identity_agent_registration_create_draft(uuid,char,text,boolean,text) from public,anon;
revoke all on function public.identity_agent_registration_save_payload(uuid,jsonb) from public,anon;
revoke all on function public.identity_agent_private_identifier_submit(uuid,text,text) from public,anon;
revoke all on function public.identity_agent_document_register(uuid,text,text,text,text,bigint,text) from public,anon;
revoke all on function public.identity_agent_registration_submit(uuid) from public,anon;
revoke all on function public.identity_agent_can_upload_onboarding_document(uuid,uuid) from public,anon;
revoke all on function public.identity_agent_registration_resume(uuid) from public,anon;
grant execute on function public.identity_agent_can_upload_onboarding_document(uuid,uuid) to authenticated;
grant execute on function public.identity_agent_registration_resume(uuid) to authenticated;
