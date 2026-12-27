-- Adjudication independence and evidence-source verification hardening.
create or replace function public.gaia_researcher_submit_adjudication_opinion(
 p_case_id uuid,p_position text,p_finding text,p_rationale text,p_evidence jsonb default '{}'::jsonb,
 p_source_ids uuid[] default '{}',p_conflict_declared boolean default false,p_conflict_details text default null)
returns uuid language plpgsql security definer
set search_path=pg_catalog,public,gaia_intelligence,auth as $$
declare
 v_uid uuid:=auth.uid();
 v_case gaia_intelligence.adjudication_cases%rowtype;
 v_opinion_id uuid;
begin
 if v_uid is null then raise exception 'authentication required'; end if;
 if p_position not in ('support_approval','support_rejection','insufficient_evidence','alternative_finding')
 or length(trim(coalesce(p_finding,'')))<20 or length(trim(coalesce(p_rationale,'')))<20
 or jsonb_typeof(coalesce(p_evidence,'{}'::jsonb))<>'object'
 or octet_length(coalesce(p_evidence,'{}'::jsonb)::text)>16384
 or (coalesce(p_conflict_declared,false) and length(trim(coalesce(p_conflict_details,'')))<10) then
  raise exception 'invalid adjudication opinion';
 end if;
 select * into v_case from gaia_intelligence.adjudication_cases where id=p_case_id for update;
 if not found or v_case.status not in ('open','evidence_requested') then
  raise exception 'adjudication case is not accepting opinions';
 end if;
 if v_uid=v_case.opened_by then raise exception 'case opener cannot submit an independent opinion'; end if;
 if not exists(select 1 from gaia_intelligence.researcher_memberships m
   where m.auth_user_id=v_uid and m.active and m.credential_status='verified'
     and v_case.domain=any(m.domains) and m.professional_role<>'research_admin') then
  raise exception 'verified domain expert access required';
 end if;
 if exists(select 1 from gaia_intelligence.dataset_review_decisions d
   where d.review_task_id=v_case.review_task_id and d.actor_id=v_uid)
 or exists(select 1 from gaia_intelligence.dataset_review_tasks t
   where t.id=v_case.review_task_id and (t.assigned_reviewer=v_uid or t.resolved_by=v_uid)) then
  raise exception 'prior participation in the primary review creates a conflict';
 end if;
 if p_conflict_declared then raise exception 'conflicted reviewers cannot submit an adjudication opinion'; end if;
 if coalesce(cardinality(p_source_ids),0)>0 and exists(
   select 1 from unnest(p_source_ids) sid
   where not exists(select 1 from gaia_intelligence.research_sources s
     where s.id=sid and s.verification_status='verified')
 ) then raise exception 'all cited research sources must be verified'; end if;
 insert into gaia_intelligence.adjudication_opinions(
   case_id,reviewer_id,position,finding,rationale,evidence,source_ids,conflict_declared,conflict_details
 ) values (
   p_case_id,v_uid,p_position,trim(p_finding),trim(p_rationale),
   coalesce(p_evidence,'{}'::jsonb),coalesce(p_source_ids,'{}'::uuid[]),false,null
 ) returning id into v_opinion_id;
 insert into gaia_intelligence.adjudication_audit(case_id,actor_id,action,details)
 values(p_case_id,v_uid,'opinion_submitted',jsonb_build_object('position',p_position,'opinion_id',v_opinion_id));
 if (select count(*) from gaia_intelligence.adjudication_opinions where case_id=p_case_id)
   >=v_case.minimum_independent_opinions then
  update gaia_intelligence.adjudication_cases set status='ready_for_adjudication',updated_at=now()
   where id=p_case_id and status in ('open','evidence_requested');
 end if;
 return v_opinion_id;
end; $$;
revoke all on function public.gaia_researcher_submit_adjudication_opinion(uuid,text,text,text,jsonb,uuid[],boolean,text) from public,anon;
grant execute on function public.gaia_researcher_submit_adjudication_opinion(uuid,text,text,text,jsonb,uuid[],boolean,text) to authenticated;
