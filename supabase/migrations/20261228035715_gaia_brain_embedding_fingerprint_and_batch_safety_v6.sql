
alter table gaia_intelligence.gaia_brain_knowledge_chunks
 add column if not exists embedding_content_sha256 text;
create index if not exists gaia_brain_chunks_embedding_pending_idx
 on gaia_intelligence.gaia_brain_knowledge_chunks(created_at,id)
 where embedding is null or embedding_model is distinct from 'Supabase/gte-small@supabase-edge-v1'
    or embedding_content_sha256 is distinct from content_sha256;

create or replace function gaia_intelligence.gaia_brain_embedding_batch(p_offset integer default 0,p_limit integer default 20)
returns table(id uuid,content text,content_sha256 text,knowledge_release_id uuid,claim_id uuid,source_id uuid)
language sql security definer set search_path='' as $$
 select c.id,c.content,c.content_sha256,c.knowledge_release_id,c.claim_id,c.source_id
 from gaia_intelligence.gaia_brain_knowledge_chunks c
 join gaia_intelligence.gaia_brain_knowledge_releases r on r.id=c.knowledge_release_id and r.retired_at is null and r.farmer_guidance_eligible=false
 join gaia_intelligence.knowledge_release_candidates k on k.id=r.release_candidate_id and k.status='approved'
 join gaia_intelligence.research_claims cl on cl.id=c.claim_id and cl.review_status='verified'
 join gaia_intelligence.research_sources s on s.id=c.source_id and s.verification_status='verified' and s.id=cl.source_id
 where c.farmer_guidance_eligible=false
 and (c.embedding is null or c.embedding_model is distinct from 'Supabase/gte-small@supabase-edge-v1'
      or c.embedding_content_sha256 is distinct from c.content_sha256)
 order by c.created_at,c.id
 limit greatest(1,least(coalesce(p_limit,20),25));
$$;
revoke all on function gaia_intelligence.gaia_brain_embedding_batch(integer,integer) from public,anon,authenticated;
grant execute on function gaia_intelligence.gaia_brain_embedding_batch(integer,integer) to service_role;

create or replace function public.gaia_brain_hybrid_scientific_search(
 p_query text,p_query_embedding public.vector(384),p_limit integer default 8,
 p_domain text default null,p_context_terms text[] default '{}'
)
returns table(
 chunk_id uuid,knowledge_release_id uuid,report_id uuid,report_version integer,claim_id uuid,source_id uuid,
 content text,exact_supporting_passage text,page_start integer,page_end integer,section_heading text,
 source_title text,publisher text,doi text,canonical_url text,evidence_role text,study_design text,limitations text,
 applicability_boundaries text,excluded_conditions text,uncertainty_statement text,safety_class text,
 semantic_similarity real,keyword_score real,hybrid_score real,evidence_assessments jsonb,farmer_guidance_eligible boolean
)
language plpgsql security definer set search_path='' as $$
declare v_user uuid:=auth.uid(); v_tsquery tsquery;
begin
 if v_user is null then raise exception 'Authentication required'; end if;
 if not exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=v_user and m.active and m.credential_status='verified') then
  raise exception 'Verified researcher membership required';
 end if;
 if length(trim(coalesce(p_query,'')))<3 then raise exception 'Query must contain at least three characters'; end if;
 if p_query_embedding is null then raise exception 'Query embedding is required'; end if;
 v_tsquery:=websearch_to_tsquery('english',p_query);
 return query
 with eligible as (
  select c.* from gaia_intelligence.gaia_brain_knowledge_chunks c
  join gaia_intelligence.gaia_brain_knowledge_releases r on r.id=c.knowledge_release_id and r.retired_at is null and r.farmer_guidance_eligible=false
  join gaia_intelligence.knowledge_release_candidates k on k.id=r.release_candidate_id and k.status='approved'
  join gaia_intelligence.research_claims cl on cl.id=c.claim_id and cl.review_status='verified'
  join gaia_intelligence.research_sources s on s.id=c.source_id and s.verification_status='verified' and s.id=cl.source_id
  where c.embedding is not null and c.embedding_model='Supabase/gte-small@supabase-edge-v1'
   and c.embedding_content_sha256=c.content_sha256 and c.farmer_guidance_eligible=false
   and (p_domain is null or lower(c.claim_domain)=lower(p_domain))
   and (coalesce(cardinality(p_context_terms),0)=0 or exists(
     select 1 from unnest(p_context_terms) term where length(trim(term))>1 and
      (position(lower(trim(term)) in lower(c.content))>0 or position(lower(trim(term)) in lower(c.metadata::text))>0)
   ))
 ),
 keyword as (
  select e.id,row_number() over(order by ts_rank_cd(to_tsvector('english',e.content),v_tsquery) desc,e.created_at desc) as rk,
   ts_rank_cd(to_tsvector('english',e.content),v_tsquery)::real as score
  from eligible e where to_tsvector('english',e.content) @@ v_tsquery
  order by rk limit least(greatest(coalesce(p_limit,8),1),20)*4
 ),
 semantic as (
  select e.id,row_number() over(order by e.embedding <=> p_query_embedding) as rk,
   (1-(e.embedding <=> p_query_embedding))::real as score
  from eligible e order by e.embedding <=> p_query_embedding limit least(greatest(coalesce(p_limit,8),1),20)*4
 ),
 fused as (
  select coalesce(k.id,s.id) id,k.rk keyword_rank,s.rk semantic_rank,k.score keyword_score,s.score semantic_score,
   (coalesce(1.0/(50+k.rk),0)+coalesce(1.0/(50+s.rk),0))::real rrf
  from keyword k full outer join semantic s on s.id=k.id
 )
 select e.id,e.knowledge_release_id,e.report_id,e.report_version,e.claim_id,e.source_id,e.content,e.exact_supporting_passage,
  e.page_start,e.page_end,e.section_heading,e.source_title,e.publisher,e.doi,e.canonical_url,e.evidence_role,e.study_design,
  e.limitations,e.applicability_boundaries,e.excluded_conditions,e.uncertainty_statement,e.safety_class,
  coalesce(f.semantic_score,0)::real,coalesce(f.keyword_score,0)::real,coalesce(f.rrf,0)::real,
  coalesce((select jsonb_agg(jsonb_build_object('related_claim_id',case when sc.claim_a_id=e.claim_id then sc.claim_b_id else sc.claim_a_id end,
    'assessment',sc.assessment,'review_status',sc.status,'similarity',sc.cosine_similarity)
    order by sc.cosine_similarity desc)
   from gaia_intelligence.claim_semantic_candidates sc
   join gaia_intelligence.research_claims other_claim on other_claim.id=case when sc.claim_a_id=e.claim_id then sc.claim_b_id else sc.claim_a_id end and other_claim.review_status='verified'
   join gaia_intelligence.research_sources other_source on other_source.id=other_claim.source_id and other_source.verification_status='verified'
   where (sc.claim_a_id=e.claim_id or sc.claim_b_id=e.claim_id) and sc.status in ('expert_assessed','referred_to_adjudication')
    and sc.assessment in ('contradicts','context_dependent','inconclusive')), '[]'::jsonb),false
 from eligible e join fused f on f.id=e.id
 order by f.rrf desc limit greatest(1,least(coalesce(p_limit,8),20));
end; $$;
revoke all on function public.gaia_brain_hybrid_scientific_search(text,public.vector,integer,text,text[]) from public,anon;
grant execute on function public.gaia_brain_hybrid_scientific_search(text,public.vector,integer,text,text[]) to authenticated;
