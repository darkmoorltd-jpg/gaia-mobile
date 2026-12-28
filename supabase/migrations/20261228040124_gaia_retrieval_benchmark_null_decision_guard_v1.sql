create or replace function public.gaia_research_admin_review_retrieval_benchmark_case(p_case_id uuid,p_decision text,p_rationale text)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_case gaia_intelligence.gaia_retrieval_benchmark_cases%rowtype;
begin
 if v_uid is null or not exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=v_uid and m.active and m.credential_status='verified' and m.professional_role='research_admin') then raise exception 'Active verified research_admin required'; end if;
 select * into v_case from gaia_intelligence.gaia_retrieval_benchmark_cases where id=p_case_id for update;
 if not found or v_case.created_by=v_uid then raise exception 'Admin cannot review own benchmark case'; end if;
 if p_decision is null or p_decision not in ('approve','reject') or length(trim(coalesce(p_rationale,'')))<30 then raise exception 'Decision and rationale (30+ chars) required'; end if;
 if p_decision='approve' then
  if exists(select 1 from unnest(v_case.expected_relevant_chunk_ids) z(id) where not exists(select 1 from gaia_intelligence.gaia_brain_knowledge_chunks c join gaia_intelligence.gaia_brain_knowledge_releases r on r.id=c.knowledge_release_id and r.retired_at is null join gaia_intelligence.knowledge_release_candidates k on k.id=r.release_candidate_id and k.status='approved' join gaia_intelligence.research_claims cl on cl.id=c.claim_id and cl.review_status='verified' join gaia_intelligence.research_sources s on s.id=c.source_id and s.verification_status='verified' where c.id=z.id and c.claim_domain=v_case.domain and c.farmer_guidance_eligible=false)) then raise exception 'Gold evidence provenance is no longer valid'; end if;
  update gaia_intelligence.gaia_retrieval_benchmark_cases set case_status='approved',reviewed_by=v_uid,reviewed_at=now() where id=p_case_id;
 else update gaia_intelligence.gaia_retrieval_benchmark_cases set case_status='rejected',reviewed_by=v_uid,reviewed_at=now() where id=p_case_id; end if;
 insert into gaia_intelligence.gaia_retrieval_evaluation_audit(actor_id,action,target_type,target_id,details) values(v_uid,'benchmark_case_reviewed','benchmark_case',p_case_id,jsonb_build_object('decision',p_decision,'rationale',trim(p_rationale))); return true;
end; $$;