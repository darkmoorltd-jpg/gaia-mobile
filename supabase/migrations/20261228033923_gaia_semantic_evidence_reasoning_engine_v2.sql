-- GAIA Semantic Evidence Reasoning Engine v2
-- Supabase gte-small embeddings: 384 dimensions, English only, max 512 tokens.
-- Similarity retrieves related evidence; it never proves agreement or contradiction.
create table if not exists gaia_intelligence.research_claim_embeddings (
 claim_id uuid not null references gaia_intelligence.research_claims(id) on delete restrict,
 source_id uuid not null references gaia_intelligence.research_sources(id) on delete restrict,
 model_id text not null check(model_id='Supabase/gte-small@supabase-edge-v1'),
 dimensions integer not null default 384 check(dimensions=384),
 input_sha256 text not null check(input_sha256 ~ '^[0-9a-f]{64}$'),
 embedding public.vector(384) not null,
 language_code text not null default 'en' check(language_code='en'),
 input_token_limit integer not null default 512 check(input_token_limit=512),
 generated_at timestamptz not null default now(),
 primary key(claim_id,model_id)
);
create index if not exists research_claim_embeddings_hnsw_idx
 on gaia_intelligence.research_claim_embeddings using hnsw (embedding public.vector_cosine_ops);
create index if not exists research_claim_embeddings_source_idx
 on gaia_intelligence.research_claim_embeddings(source_id,model_id);
alter table gaia_intelligence.research_claim_embeddings enable row level security;
revoke all on gaia_intelligence.research_claim_embeddings from public,anon,authenticated;
grant usage on schema gaia_intelligence to service_role;
grant select,insert,update on gaia_intelligence.research_claim_embeddings to service_role;

create table if not exists gaia_intelligence.claim_semantic_candidates (
 id uuid primary key default gen_random_uuid(),
 claim_a_id uuid not null references gaia_intelligence.research_claims(id) on delete restrict,
 claim_b_id uuid not null references gaia_intelligence.research_claims(id) on delete restrict,
 model_id text not null check(model_id='Supabase/gte-small@supabase-edge-v1'),
 cosine_similarity numeric(7,6) not null check(cosine_similarity between -1 and 1),
 context_snapshot jsonb not null default '{}'::jsonb check(jsonb_typeof(context_snapshot)='object'),
 status text not null default 'pending_expert_assessment'
  check(status in ('pending_expert_assessment','expert_assessed','referred_to_adjudication')),
 assessment text check(assessment in ('supports','contradicts','context_dependent','inconclusive','not_comparable')),
 generated_by uuid not null references auth.users(id) on delete restrict,
 reviewed_by uuid references auth.users(id) on delete restrict,
 reviewed_at timestamptz, review_rationale text,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check(claim_a_id<claim_b_id), check(reviewed_by is null or reviewed_by<>generated_by),
 unique(claim_a_id,claim_b_id,model_id)
);
create index if not exists claim_semantic_candidates_status_idx
 on gaia_intelligence.claim_semantic_candidates(status,cosine_similarity desc,created_at desc);
create index if not exists claim_semantic_candidates_claim_a_idx on gaia_intelligence.claim_semantic_candidates(claim_a_id);
create index if not exists claim_semantic_candidates_claim_b_idx on gaia_intelligence.claim_semantic_candidates(claim_b_id);
alter table gaia_intelligence.claim_semantic_candidates enable row level security;
revoke all on gaia_intelligence.claim_semantic_candidates from public,anon,authenticated;

create or replace function public.gaia_researcher_generate_semantic_candidates(p_similarity_threshold numeric default 0.68,p_limit integer default 250)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,gaia_intelligence,auth as $$
declare v_uid uuid:=auth.uid(); v_domains text[]; v_is_admin boolean; v_created integer:=0; v_scanned integer:=0; v_threshold numeric:=coalesce(p_similarity_threshold,0.68);
begin
 if v_uid is null or not public.gaia_researcher_is_verified() then raise exception 'active verified researcher membership required'; end if;
 if v_threshold<0.35 or v_threshold>0.95 then raise exception 'cosine similarity threshold must be between 0.35 and 0.95'; end if;
 select m.domains,(m.professional_role='research_admin') into v_domains,v_is_admin from gaia_intelligence.researcher_memberships m
 where m.auth_user_id=v_uid and m.active and m.credential_status='verified' limit 1;
 if not coalesce(v_is_admin,false) and coalesce(cardinality(v_domains),0)=0 then raise exception 'verified researcher must have at least one approved research domain'; end if;
 with anchor_claims as (
  select c.id,c.source_id,c.domain,c.claim_text,c.claim_type,c.entities,c.study_design,c.sample_size,c.methods_summary,c.limitations,c.supporting_excerpt,e.embedding
  from gaia_intelligence.research_claims c
  join gaia_intelligence.research_sources s on s.id=c.source_id and s.verification_status='verified'
  join gaia_intelligence.research_claim_embeddings e on e.claim_id=c.id and e.source_id=c.source_id and e.model_id='Supabase/gte-small@supabase-edge-v1'
  where c.review_status='verified' and (v_is_admin or c.domain=any(v_domains))
 ), nearest as (
  select a.*,b.id as other_id,b.source_id as other_source_id,b.domain as other_domain,b.claim_text as other_claim_text,
   b.claim_type as other_claim_type,b.entities as other_entities,b.study_design as other_study_design,b.sample_size as other_sample_size,
   b.methods_summary as other_methods_summary,b.limitations as other_limitations,b.supporting_excerpt as other_excerpt,b.similarity_score
  from anchor_claims a
  cross join lateral (
   select cb.id,cb.source_id,cb.domain,cb.claim_text,cb.claim_type,cb.entities,cb.study_design,cb.sample_size,cb.methods_summary,cb.limitations,cb.supporting_excerpt,
    (1-(eb.embedding <=> a.embedding))::numeric(7,6) as similarity_score
   from gaia_intelligence.research_claim_embeddings eb
   join gaia_intelligence.research_claims cb on cb.id=eb.claim_id
   join gaia_intelligence.research_sources sb on sb.id=cb.source_id and sb.verification_status='verified'
   where eb.model_id='Supabase/gte-small@supabase-edge-v1' and cb.review_status='verified'
    and cb.domain=a.domain and cb.source_id<>a.source_id and cb.id<>a.id and (v_is_admin or cb.domain=any(v_domains))
   order by eb.embedding <=> a.embedding limit 12
  ) b
 ), unique_pairs as (
  select distinct on (least(id,other_id),greatest(id,other_id))
   least(id,other_id) as claim_a_id,greatest(id,other_id) as claim_b_id,similarity_score,
   jsonb_build_object('domain_a',domain,'domain_b',other_domain,'claim_type_a',claim_type,'claim_type_b',other_claim_type,
    'study_design_a',study_design,'study_design_b',other_study_design,'study_design_differs',coalesce(study_design,'')<>coalesce(other_study_design,''),
    'sample_size_a',sample_size,'sample_size_b',other_sample_size,'methods_differ',coalesce(methods_summary,'')<>coalesce(other_methods_summary,''),
    'entities_a',entities,'entities_b',other_entities,'limitations_a',limitations,'limitations_b',other_limitations) as context_snapshot
  from nearest where similarity_score>=v_threshold
  order by least(id,other_id),greatest(id,other_id),similarity_score desc
  limit greatest(1,least(coalesce(p_limit,250),1000))
 ), inserted as (
  insert into gaia_intelligence.claim_semantic_candidates(claim_a_id,claim_b_id,model_id,cosine_similarity,context_snapshot,generated_by)
  select claim_a_id,claim_b_id,'Supabase/gte-small@supabase-edge-v1',similarity_score,context_snapshot,v_uid from unique_pairs
  on conflict(claim_a_id,claim_b_id,model_id) do nothing returning id
 )
 select (select count(*) from unique_pairs),(select count(*) from inserted) into v_scanned,v_created;
 return jsonb_build_object('candidate_pairs_scanned',v_scanned,'new_candidates_created',v_created,'similarity_threshold',v_threshold,
  'embedding_model','Supabase/gte-small','dimensions',384,'language','English only',
  'warning','Semantic similarity retrieves potentially related claims. It does not establish support, contradiction, causality, evidence quality, or scientific truth.');
end; $$;

create or replace function public.gaia_researcher_list_semantic_candidates(p_status text default 'pending_expert_assessment',p_limit integer default 50)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,gaia_intelligence,auth as $$
declare v_uid uuid:=auth.uid(); v_is_admin boolean; v_out jsonb;
begin
 if v_uid is null or not public.gaia_researcher_is_verified() then raise exception 'active verified researcher membership required'; end if;
 select exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=v_uid and m.active and m.credential_status='verified'
  and m.professional_role='research_admin') into v_is_admin;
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
  from gaia_intelligence.claim_semantic_candidates c join gaia_intelligence.research_claims a on a.id=c.claim_a_id
  join gaia_intelligence.research_claims b on b.id=c.claim_b_id join gaia_intelligence.research_sources sa on sa.id=a.source_id
  join gaia_intelligence.research_sources sb on sb.id=b.source_id
  where (p_status='all' or c.status=p_status) and (v_is_admin or c.generated_by=v_uid)
  order by c.cosine_similarity desc,c.created_at desc limit greatest(1,least(coalesce(p_limit,50),100))
 ) x;
 return v_out;
end; $$;

create or replace function public.gaia_research_admin_assess_semantic_candidate(p_candidate_id uuid,p_assessment text,p_rationale text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,gaia_intelligence,auth as $$
declare v_uid uuid:=auth.uid(); v_candidate gaia_intelligence.claim_semantic_candidates%rowtype;
begin
 if v_uid is null or not exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=v_uid
  and m.professional_role='research_admin' and m.credential_status='verified' and m.active) then
  raise exception 'active verified research administrator required';
 end if;
 if p_assessment not in ('supports','contradicts','context_dependent','inconclusive','not_comparable','referred_to_adjudication') then raise exception 'invalid semantic assessment'; end if;
 if length(trim(coalesce(p_rationale,'')))<60 then raise exception 'assessment rationale must contain at least 60 characters'; end if;
 select * into v_candidate from gaia_intelligence.claim_semantic_candidates where id=p_candidate_id for update;
 if not found or v_candidate.generated_by=v_uid then raise exception 'candidate unavailable or reviewer must be independent'; end if;
 if v_candidate.status<>'pending_expert_assessment' then raise exception 'candidate has already received an expert assessment'; end if;
 update gaia_intelligence.claim_semantic_candidates set status=case when p_assessment='referred_to_adjudication' then 'referred_to_adjudication' else 'expert_assessed' end,
  assessment=case when p_assessment='referred_to_adjudication' then null else p_assessment end,
  reviewed_by=v_uid,reviewed_at=now(),review_rationale=trim(p_rationale),updated_at=now() where id=p_candidate_id;
 insert into gaia_intelligence.researcher_workspace_audit(actor_id,action,target_type,target_id,details)
 values(v_uid,'semantic_candidate_'||p_assessment,'claim_semantic_candidate',p_candidate_id,jsonb_build_object('assessment',p_assessment,'rationale',trim(p_rationale)));
 return jsonb_build_object('candidate_id',p_candidate_id,'status',case when p_assessment='referred_to_adjudication' then 'referred_to_adjudication' else 'expert_assessed' end,
  'assessment',case when p_assessment='referred_to_adjudication' then null else p_assessment end,
  'note','This is one independent expert assessment, not a consensus finding or automatic GAIA Brain publication.');
end; $$;
revoke all on function public.gaia_researcher_generate_semantic_candidates(numeric,integer) from public,anon;
revoke all on function public.gaia_researcher_list_semantic_candidates(text,integer) from public,anon;
revoke all on function public.gaia_research_admin_assess_semantic_candidate(uuid,text,text) from public,anon;
grant execute on function public.gaia_researcher_generate_semantic_candidates(numeric,integer) to authenticated;
grant execute on function public.gaia_researcher_list_semantic_candidates(text,integer) to authenticated;
grant execute on function public.gaia_research_admin_assess_semantic_candidate(uuid,text,text) to authenticated;
