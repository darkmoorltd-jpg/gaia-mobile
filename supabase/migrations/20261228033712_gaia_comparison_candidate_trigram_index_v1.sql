-- Make trigram candidate discovery index-assisted for larger verified-claim collections.
create index if not exists research_claims_claim_text_trgm_idx
 on gaia_intelligence.research_claims using gin (lower(claim_text) gin_trgm_ops);

create or replace function public.gaia_researcher_generate_comparison_candidates(p_similarity_threshold numeric default 0.18,p_limit integer default 300)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,gaia_intelligence,auth as $$
declare v_uid uuid:=auth.uid(); v_domains text[]; v_is_admin boolean; v_inserted integer:=0; v_scanned integer:=0; v_threshold numeric:=coalesce(p_similarity_threshold,0.18);
begin
 if v_uid is null or not public.gaia_researcher_is_verified() then raise exception 'active verified researcher membership required'; end if;
 if v_threshold<0.08 or v_threshold>0.65 then raise exception 'similarity threshold must be between 0.08 and 0.65'; end if;
 select m.domains,(m.professional_role='research_admin') into v_domains,v_is_admin from gaia_intelligence.researcher_memberships m where m.auth_user_id=v_uid and m.active and m.credential_status='verified' limit 1;
 if not coalesce(v_is_admin,false) and coalesce(cardinality(v_domains),0)=0 then raise exception 'verified researcher must have at least one approved research domain'; end if;
 perform set_config('pg_trgm.similarity_threshold',v_threshold::text,true);
 with scoped_claims as (
  select c.id,c.source_id,c.claim_text,c.domain,c.entities,c.study_design,c.sample_size,c.methods_summary,c.limitations,c.page_start,c.page_end
  from gaia_intelligence.research_claims c join gaia_intelligence.research_sources s on s.id=c.source_id
  where c.review_status='verified' and s.verification_status='verified' and (v_is_admin or c.domain=any(v_domains))
 ), candidate_pairs as (
  select least(a.id,b.id) claim_a_id,greatest(a.id,b.id) claim_b_id,similarity(lower(a.claim_text),lower(b.claim_text)) sim,
   jsonb_build_object('domain_a',a.domain,'domain_b',b.domain,'study_design_a',a.study_design,'study_design_b',b.study_design,
    'study_design_differs',coalesce(a.study_design,'')<>coalesce(b.study_design,''),'sample_size_a',a.sample_size,'sample_size_b',b.sample_size,
    'methods_summary_differs',coalesce(a.methods_summary,'')<>coalesce(b.methods_summary,''),'entities_a',a.entities,'entities_b',b.entities,
    'limitations_a',a.limitations,'limitations_b',b.limitations,'page_range_a',jsonb_build_array(a.page_start,a.page_end),
    'page_range_b',jsonb_build_array(b.page_start,b.page_end)) ctx
  from scoped_claims a join scoped_claims b on b.id>a.id and b.source_id<>a.source_id and b.domain=a.domain and lower(b.claim_text) % lower(a.claim_text)
  where similarity(lower(a.claim_text),lower(b.claim_text))>=v_threshold
  order by sim desc limit greatest(1,least(coalesce(p_limit,300),1000))
 ), inserted as (
  insert into gaia_intelligence.claim_comparison_candidates(claim_a_id,claim_b_id,lexical_similarity,context_differences,generated_by)
  select claim_a_id,claim_b_id,sim,ctx,v_uid from candidate_pairs
  on conflict(claim_a_id,claim_b_id,candidate_method) do nothing returning id
 )
 select (select count(*) from candidate_pairs),(select count(*) from inserted) into v_scanned,v_inserted;
 return jsonb_build_object('scanned_candidate_pairs',v_scanned,'new_candidates_created',v_inserted,'similarity_threshold',v_threshold,
  'method','pg_trgm indexed lexical similarity','warning','Lexical overlap is a retrieval signal only. It is not semantic similarity, contradiction detection, evidence strength, or scientific validation.');
end; $$;
