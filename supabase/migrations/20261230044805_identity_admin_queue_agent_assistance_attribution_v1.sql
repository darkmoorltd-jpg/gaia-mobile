create or replace function public.identity_admin_farmer_case_queue(p_country_code character default null,p_status text default null,p_limit integer default 50,p_offset integer default 0)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_actor uuid:=auth.uid(); v_rows jsonb;
begin
 if v_actor is null then raise exception 'IDENTITY_ADMIN_AUTH_REQUIRED' using errcode='42501'; end if;
 if p_limit<1 or p_limit>100 or p_offset<0 then raise exception 'IDENTITY_QUEUE_PAGINATION_INVALID' using errcode='22023'; end if;
 if not public.has_warehouse_role(array['super_admin']::text[]) and not exists(
  select 1 from public.identity_onboarding_admin_assignments a where a.admin_user_id=v_actor and a.active and a.revoked_at is null
  and (p_country_code is null or a.country_code=p_country_code)) then raise exception 'IDENTITY_COUNTRY_ADMIN_REQUIRED' using errcode='42501'; end if;
 select coalesce(jsonb_agg(x.row_data order by x.created_at desc),'[]'::jsonb) into v_rows from (
  select c.created_at,jsonb_build_object('id',c.id,'user_id',c.user_id,
   'country_code',coalesce(c.nationality_country_code,c.operating_country_code,c.residence_country_code),
   'residence_country_code',c.residence_country_code,'status',c.status,'payload',c.payload,
   'configuration_revision',c.configuration_revision,'submitted_at',c.submitted_at,
   'document_count',(select count(*) from public.identity_onboarding_documents d where d.case_id=c.id and d.deleted_at is null),
   'recommendation',(select r.recommendation from public.identity_onboarding_recommendations r where r.case_id=c.id order by r.created_at desc limit 1),
   'assisted_by_agent',exists(select 1 from public.identity_agent_assisted_registrations x where x.case_id=c.id),
   'assisting_agent_code',(select ag.agent_code from public.identity_agent_assisted_registrations x join public.agents ag on ag.user_id=x.agent_user_id where x.case_id=c.id limit 1),
   'assisting_agent_organization',(select ag.agent_organization from public.identity_agent_assisted_registrations x join public.agents ag on ag.user_id=x.agent_user_id where x.case_id=c.id limit 1),
   'assisted_at',(select x.consent_attested_at from public.identity_agent_assisted_registrations x where x.case_id=c.id limit 1)) row_data
  from public.identity_onboarding_cases c where c.subject_role='farmer'
  and c.status in ('manual_review','ministry_review','verification_pending','correction_required','approved','rejected')
  and (p_country_code is null or coalesce(c.nationality_country_code,c.operating_country_code,c.residence_country_code)=p_country_code)
  and (public.has_warehouse_role(array['super_admin']::text[]) or exists(select 1 from public.identity_onboarding_admin_assignments a
    where a.admin_user_id=v_actor and a.country_code=coalesce(c.nationality_country_code,c.operating_country_code,c.residence_country_code) and a.active and a.revoked_at is null))
  and (p_status is null or c.status=p_status) order by c.created_at desc limit p_limit offset p_offset
 ) x;
 return v_rows;
end $$;
