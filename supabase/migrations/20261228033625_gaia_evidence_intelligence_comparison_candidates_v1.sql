-- GAIA Evidence Intelligence & Contradiction Discovery Engine v1
-- Lexical candidate retrieval only. It does not infer contradiction, scientific truth or recommendation.
create table if not exists gaia_intelligence.claim_comparison_candidates (
 id uuid primary key default gen_random_uuid(),
 claim_a_id uuid not null references gaia_intelligence.research_claims(id) on delete restrict,
 claim_b_id uuid not null references gaia_intelligence.research_claims(id) on delete restrict,
 lexical_similarity numeric(6,5) not null check(lexical_similarity between 0 and 1),
 candidate_method text not null default 'pg_trgm_lexical_v1' check(candidate_method='pg_trgm_lexical_v1'),
 candidate_reason text not null default 'Shared scientific wording; manual comparison required.',
 context_differences jsonb not null default '{}'::jsonb check(jsonb_typeof(context_differences)='object'),
 status text not null default 'pending_comparison' check(status in ('pending_comparison','reviewed_related','reviewed_not_relevant','escalated_to_adjudication')),
 generated_by uuid not null references auth.users(id) on delete restrict,
 reviewed_by uuid references auth.users(id) on delete restrict,
 reviewed_at timestamptz, review_rationale text,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check(claim_a_id<claim_b_id), check(reviewed_by is null or reviewed_by<>generated_by),
 unique(claim_a_id,claim_b_id,candidate_method)
);
create index if not exists claim_comparison_candidates_status_idx on gaia_intelligence.claim_comparison_candidates(status,lexical_similarity desc,created_at desc);
create index if not exists claim_comparison_candidates_generator_idx on gaia_intelligence.claim_comparison_candidates(generated_by,status,created_at desc);
create index if not exists claim_comparison_candidates_claim_a_idx on gaia_intelligence.claim_comparison_candidates(claim_a_id);
create index if not exists claim_comparison_candidates_claim_b_idx on gaia_intelligence.claim_comparison_candidates(claim_b_id);
alter table gaia_intelligence.claim_comparison_candidates enable row level security;
revoke all on gaia_intelligence.claim_comparison_candidates from public,anon,authenticated;

create or replace function public.gaia_researcher_generate_comparison_candidates(p_similarity_threshold numeric default 0.18,p_limit integer default 300)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,gaia_intelligence,auth as $$
declare v_uid uuid:=auth.uid(); v_domains text[]; v_is_admin boolean; v_inserted integer:=0; v_scanned integer:=0; v_threshold numeric:=coalesce(p_similarity_threshold,0.18);
begin
 if v_uid is null or not public.gaia_researcher_is_verified() then raise exception 'active verified researcher membership required'; end if;
 if v_threshold<0.08 or v_threshold>0.65 then raise exception 'similarity threshold must be between 0.08 and 0.65'; end if;
 select m.domains,(m.professional_role='research_admin') into v_domains,v_is_admin from gaia_intelligence.researcher_memberships m where m.auth_user_id=v_uid and m.active and m.credential_status='verified' limit 1;
 if not coalesce(v_is_admin,false) and coalesce(cardinality(v_domains),0)=0 then raise exception 'verified researcher must have at least one approved research domain'; end if;
 with scoped_claims as (
  select c.id,c.source_id,c.claim_text,c.domain,c.entities,c.study_design,c.sample_size,c.methods_summary,c.limitations,c.page_start,c.page_end
  from gaia_intelligence.research_claims c join gaia_intelligence.research_sources s on s.id=c.source_id
  where c.review_status='verified' and s.verification_status='verified' and (v_is_admin or c.domain=any(v_domains))
 ), candidate_pairs as (
  select least(a.id,b.id) claim_a_id,greatest(a.id,b.id) claim_b_id,
   similarity(lower(regexp_replace(a.claim_text,'[^[:alnum:] ]','','g')),lower(regexp_replace(b.claim_text,'[^[:alnum:] ]','','g'))) sim,
   jsonb_build_object('domain_a',a.domain,'domain_b',b.domain,'study_design_a',a.study_design,'study_design_b',b.study_design,
    'study_design_differs',coalesce(a.study_design,'')<>coalesce(b.study_design,''),'sample_size_a',a.sample_size,'sample_size_b',b.sample_size,
    'methods_summary_differs',coalesce(a.methods_summary,'')<>coalesce(b.methods_summary,''),'entities_a',a.entities,'entities_b',b.entities,
    'limitations_a',a.limitations,'limitations_b',b.limitations,'page_range_a',jsonb_build_array(a.page_start,a.page_end),
    'page_range_b',jsonb_build_array(b.page_start,b.page_end)) ctx
  from scoped_claims a join scoped_claims b on a.id<b.id and a.source_id<>b.source_id and a.domain=b.domain
  where similarity(lower(regexp_replace(a.claim_text,'[^[:alnum:] ]','','g')),lower(regexp_replace(b.claim_text,'[^[:alnum:] ]','','g')))>=v_threshold
  order by sim desc limit greatest(1,least(coalesce(p_limit,300),2000))
 ), inserted as (
  insert into gaia_intelligence.claim_comparison_candidates(claim_a_id,claim_b_id,lexical_similarity,context_differences,generated_by)
  select claim_a_id,claim_b_id,sim,ctx,v_uid from candidate_pairs
  on conflict(claim_a_id,claim_b_id,candidate_method) do nothing returning id
 )
 select (select count(*) from candidate_pairs),(select count(*) from inserted) into v_scanned,v_inserted;
 return jsonb_build_object('scanned_candidate_pairs',v_scanned,'new_candidates_created',v_inserted,'similarity_threshold',v_threshold,
  'method','pg_trgm lexical similarity','warning','Lexical overlap is a retrieval signal only. It is not semantic similarity, contradiction detection, evidence strength, or scientific validation.');
end; $$;

create or replace function public.gaia_researcher_list_comparison_candidates(p_status text default 'pending_comparison',p_limit integer default 50)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,gaia_intelligence,auth as $$
declare v_uid uuid:=auth.uid(); v_is_admin boolean; v_out jsonb;
begin
 if v_uid is null or not public.gaia_researcher_is_verified() then raise exception 'active verified researcher membership required'; end if;
 select exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=v_uid and m.active and m.credential_status='verified' and m.professional_role='research_admin') into v_is_admin;
 if p_status not in ('all','pending_comparison','reviewed_related','reviewed_not_relevant','escalated_to_adjudication') then raise exception 'invalid candidate status'; end if;
 select coalesce(jsonb_agg(x.item order by x.similarity desc,x.created_at desc),'[]'::jsonb) into v_out from (
  select c.lexical_similarity similarity,c.created_at,jsonb_build_object('id',c.id,'lexical_similarity',c.lexical_similarity,'candidate_method',c.candidate_method,
   'candidate_reason',c.candidate_reason,'context_differences',c.context_differences,'status',c.status,'review_rationale',c.review_rationale,'created_at',c.created_at,
   'claim_a',jsonb_build_object('id',a.id,'claim_text',a.claim_text,'excerpt',a.supporting_excerpt,'domain',a.domain,'claim_type',a.claim_type,'entities',a.entities,
    'study_design',a.study_design,'sample_size',a.sample_size,'methods_summary',a.methods_summary,'limitations',a.limitations,'page_start',a.page_start,'page_end',a.page_end,
    'source_title',sa.title,'publisher',sa.publisher,'doi',sa.doi),
   'claim_b',jsonb_build_object('id',b.id,'claim_text',b.claim_text,'excerpt',b.supporting_excerpt,'domain',b.domain,'claim_type',b.claim_type,'entities',b.entities,
    'study_design',b.study_design,'sample_size',b.sample_size,'methods_summary',b.methods_summary,'limitations',b.limitations,'page_start',b.page_start,'page_end',b.page_end,
    'source_title',sb.title,'publisher',sb.publisher,'doi',sb.doi)) item
  from gaia_intelligence.claim_comparison_candidates c join gaia_intelligence.research_claims a on a.id=c.claim_a_id
  join gaia_intelligence.research_claims b on b.id=c.claim_b_id join gaia_intelligence.research_sources sa on sa.id=a.source_id
  join gaia_intelligence.research_sources sb on sb.id=b.source_id
  where (p_status='all' or c.status=p_status) and (v_is_admin or c.generated_by=v_uid)
  order by c.lexical_similarity desc,c.created_at desc limit greatest(1,least(coalesce(p_limit,50),100))
 ) x;
 return v_out;
end; $$;

create or replace function public.gaia_research_admin_review_comparison_candidate(p_candidate_id uuid,p_decision text,p_rationale text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,gaia_intelligence,auth as $$
declare v_uid uuid:=auth.uid(); v_candidate gaia_intelligence.claim_comparison_candidates%rowtype;
begin
 if v_uid is null or not exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=v_uid and m.professional_role='research_admin' and m.credential_status='verified' and m.active) then
  raise exception 'active verified research administrator required';
 end if;
 if p_decision not in ('reviewed_related','reviewed_not_relevant','escalated_to_adjudication') then raise exception 'invalid review decision'; end if;
 if length(trim(coalesce(p_rationale,'')))<30 then raise exception 'review rationale must contain at least 30 characters'; end if;
 select * into v_candidate from gaia_intelligence.claim_comparison_candidates where id=p_candidate_id for update;
 if not found or v_candidate.generated_by=v_uid then raise exception 'candidate unavailable or reviewer must be independent'; end if;
 update gaia_intelligence.claim_comparison_candidates set status=p_decision,reviewed_by=v_uid,reviewed_at=now(),review_rationale=trim(p_rationale),updated_at=now() where id=p_candidate_id;
 insert into gaia_intelligence.researcher_workspace_audit(actor_id,action,target_type,target_id,details)
 values(v_uid,'comparison_candidate_'||p_decision,'claim_comparison_candidate',p_candidate_id,jsonb_build_object('rationale',trim(p_rationale)));
 return jsonb_build_object('candidate_id',p_candidate_id,'status',p_decision);
end; $$;

revoke all on function public.gaia_researcher_generate_comparison_candidates(numeric,integer) from public,anon;
revoke all on function public.gaia_researcher_list_comparison_candidates(text,integer) from public,anon;
revoke all on function public.gaia_research_admin_review_comparison_candidate(uuid,text,text) from public,anon;
grant execute on function public.gaia_researcher_generate_comparison_candidates(numeric,integer) to authenticated;
grant execute on function public.gaia_researcher_list_comparison_candidates(text,integer) to authenticated;
grant execute on function public.gaia_research_admin_review_comparison_candidate(uuid,text,text) to authenticated;
