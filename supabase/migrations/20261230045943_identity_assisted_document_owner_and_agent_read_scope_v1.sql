create or replace function public.identity_can_read_onboarding_object(p_bucket text,p_path text)
returns boolean language plpgsql stable security definer
set search_path=pg_catalog,public,auth,storage
as $$
declare v_actor uuid:=auth.uid(); v_case_country char(2); v_doc_owner uuid;
begin
 if v_actor is null or p_bucket<>'identity-onboarding-documents' then return false; end if;
 select d.user_id,coalesce(c.nationality_country_code,c.operating_country_code,c.residence_country_code)
 into v_doc_owner,v_case_country
 from public.identity_onboarding_documents d join public.identity_onboarding_cases c on c.id=d.case_id
 where d.storage_bucket=p_bucket and d.storage_path=p_path and d.deleted_at is null;
 if found then
   if v_doc_owner=v_actor then return true; end if;
   return public.has_warehouse_role(array['super_admin']::text[]) or exists(
     select 1 from public.identity_onboarding_admin_assignments a
     where a.admin_user_id=v_actor and a.country_code=v_case_country and a.active and a.revoked_at is null
   );
 end if;
 return exists(
   select 1 from public.identity_agent_assisted_intake_documents d
   join public.identity_agent_assisted_intakes i on i.id=d.intake_id
   where d.storage_bucket=p_bucket and d.storage_path=p_path and d.deleted_at is null
     and i.agent_user_id=v_actor and i.status in ('draft','awaiting_farmer_claim')
 );
end $$;
