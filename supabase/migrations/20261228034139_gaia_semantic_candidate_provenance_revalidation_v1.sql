-- Revalidate evidence provenance when listing or assessing semantic candidates.
create or replace function public.gaia_researcher_list_semantic_candidates(p_status text default 'pending_expert_assessment',p_limit integer default 50)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,gaia_intelligence,auth as $$
declare v_uid uuid:=auth.uid(); v_is_admin boolean; v_out jsonb;
begin
 if v_uid is null or not public.gaia_researcher_is_verified() then raise exception 'active verified researcher membership required'; end if;
 select exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=v_uid and m.active and m.credential_status='verified' and m.professional_role='research_admin') into v_is_admin;
 if p_status not in ('all','pending_expert_assessment','expert_assessed','referred_to_adjudication') then raise exception 'invalid semantic candidate status'; end if;
 select coalesce(jsonb_agg(x.item order by x.score desc,x.created_at desc),'[]'::jsonb) into v_out from (
  select c.cosine_similarity score,c.created_at,jsonb_build_object('id',c.id,'cosine_similarity',c.cosine_similarity,'model_id',c.model_id,
   'context_snapshot',c.context_snapshot,'status',c.status,'assessment',c.assessment,'review_rationale',c.review_rationale,'created_at',c.created_at,
   'claim_a',jsonb_build_object('id',a.id,'claim_text',a.claim_text,'excerpt',a.supporting_excerpt,'domain',a.domain,'claim_type',a.claim_type,'entities',a.entities,
    'study_design',a.study_design,'sample_size',a.sample_size,'methods_summary',a.methods_summary,'limitations',a.limitations,'page_start',a.page_start,'page_end',a.page_end,
    'source_title',sa.title,'publisher',sa.publisher,'doi',sa.doi),
   'claim_b',jsonb_build_object('id',b.id,'claim_text',b.claim_text,'excerpt',b.supporting_excerpt,'domain',b.domain,'claim_type',b.claim_type,'entities',b.entities,
    'study_design',b.study_design,'sample_size',b.sample_size,'methods_summary',b.methods_summary,'limitations',b.limitations,'page_start',b.page_start,'page_end',b.page_end,
    'source_title',sb.title,'publisher',sb.publisher,'doi',sb.doi)) item
  from gaia_intelligence.claim_semantic_candidates c
  join gaia_intelligence.research_claims a on a.id=c.claim_a_id and a.review_status='verified'
  join gaia_intelligence.research_claims b on b.id=c.claim_b_id and b.review_status='verified'
  join gaia_intelligence.research_sources sa on sa.id=a.source_id and sa.verification_status='verified'
  join gaia_intelligence.research_sources sb on sb.id=b.source_id and sb.verification_status='verified'
  where (p_status='all' or c.status=p_status) and (v_is_admin or c.generated_by=v_uid)
  order by c.cosine_similarity desc,c.created_at desc limit greatest(1,least(coalesce(p_limit,50),100))
 ) x;
 return v_out;
end; $$;

create or replace function public.gaia_research_admin_assess_semantic_candidate(p_candidate_id uuid,p_assessment text,p_rationale text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,gaia_intelligence,auth as $$
declare v_uid uuid:=auth.uid(); v_candidate gaia_intelligence.claim_semantic_candidates%rowtype;
begin
 if v_uid is null or not exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=v_uid and m.professional_role='research_admin' and m.credential_status='verified' and m.active) then
  raise exception 'active verified research administrator required';
 end if;
 if p_assessment not in ('supports','contradicts','context_dependent','inconclusive','not_comparable','referred_to_adjudication') then raise exception 'invalid semantic assessment'; end if;
 if length(trim(coalesce(p_rationale,'')))<60 then raise exception 'assessment rationale must contain at least 60 characters'; end if;
 select * into v_candidate from gaia_intelligence.claim_semantic_candidates where id=p_candidate_id for update;
 if not found or v_candidate.generated_by=v_uid then raise exception 'candidate unavailable or reviewer must be independent'; end if;
 if v_candidate.status<>'pending_expert_assessment' then raise exception 'candidate has already received an expert assessment'; end if;
 if not exists(select 1 from gaia_intelligence.research_claims a join gaia_intelligence.research_sources sa on sa.id=a.source_id
  join gaia_intelligence.research_claims b on b.id=v_candidate.claim_b_id join gaia_intelligence.research_sources sb on sb.id=b.source_id
  where a.id=v_candidate.claim_a_id and a.review_status='verified' and sa.verification_status='verified'
   and b.review_status='verified' and sb.verification_status='verified') then
  raise exception 'both claims and their source publications must remain verified before expert assessment';
 end if;
 update gaia_intelligence.claim_semantic_candidates set status=case when p_assessment='referred_to_adjudication' then 'referred_to_adjudication' else 'expert_assessed' end,
  assessment=case when p_assessment='referred_to_adjudication' then null else p_assessment end,
  reviewed_by=v_uid,reviewed_at=now(),review_rationale=trim(p_rationale),updated_at=now() where id=p_candidate_id;
 insert into gaia_intelligence.researcher_workspace_audit(actor_id,action,target_type,target_id,details)
 values(v_uid,'semantic_candidate_'||p_assessment,'claim_semantic_candidate',p_candidate_id,jsonb_build_object('assessment',p_assessment,'rationale',trim(p_rationale)));
 return jsonb_build_object('candidate_id',p_candidate_id,'status',case when p_assessment='referred_to_adjudication' then 'referred_to_adjudication' else 'expert_assessed' end,
  'assessment',case when p_assessment='referred_to_adjudication' then null else p_assessment end,
  'note','This is one independent expert assessment, not a consensus finding or automatic GAIA Brain publication.');
end; $$;
revoke all on function public.gaia_researcher_list_semantic_candidates(text,integer) from public,anon;
revoke all on function public.gaia_research_admin_assess_semantic_candidate(uuid,text,text) from public,anon;
grant execute on function public.gaia_researcher_list_semantic_candidates(text,integer) to authenticated;
grant execute on function public.gaia_research_admin_assess_semantic_candidate(uuid,text,text) to authenticated;
