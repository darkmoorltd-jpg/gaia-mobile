-- GAIA Scientific Retrieval Evaluation & Calibration Engine v7
-- Gold-standard benchmarks are curated by verified domain researchers and independently
-- approved by a research_admin. Evaluation scores measure retrieval/citation behavior only.
-- They do not establish scientific truth, and do not enable farmer guidance or model training.

create table if not exists gaia_intelligence.gaia_retrieval_benchmark_sets (
 id uuid primary key default gen_random_uuid(), name text not null check(length(trim(name)) between 4 and 160),
 description text not null check(length(trim(description)) between 20 and 2000),
 domain text not null check(domain in ('crop','pest','soil','livestock','aquaculture','agronomy','veterinary','climate','economics','farm_operations')),
 language_code text not null default 'en', status text not null default 'draft' check(status in ('draft','active','retired')),
 version integer not null default 1 check(version>0), created_by uuid not null references auth.users(id),
 approved_by uuid references auth.users(id), approved_at timestamptz, created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check ((status='draft' and approved_by is null and approved_at is null) or (status in ('active','retired') and approved_by is not null and approved_at is not null))
);
create table if not exists gaia_intelligence.gaia_retrieval_benchmark_cases (
 id uuid primary key default gen_random_uuid(), benchmark_set_id uuid not null references gaia_intelligence.gaia_retrieval_benchmark_sets(id) on delete restrict,
 query_text text not null check(length(trim(query_text)) between 8 and 2000),
 domain text not null check(domain in ('crop','pest','soil','livestock','aquaculture','agronomy','veterinary','climate','economics','farm_operations')),
 context_terms text[] not null default '{}', expected_relevant_chunk_ids uuid[] not null check(cardinality(expected_relevant_chunk_ids)>0 and cardinality(expected_relevant_chunk_ids)<=100),
 expected_source_ids uuid[] not null default '{}', adjudication_note text not null check(length(trim(adjudication_note)) between 20 and 2000),
 case_status text not null default 'pending' check(case_status in ('pending','approved','rejected','retired')),
 created_by uuid not null references auth.users(id), reviewed_by uuid references auth.users(id), reviewed_at timestamptz,
 created_at timestamptz not null default now(),
 check ((case_status in ('pending','retired') and reviewed_by is null and reviewed_at is null) or (case_status in ('approved','rejected') and reviewed_by is not null and reviewed_at is not null))
);
create table if not exists gaia_intelligence.gaia_retrieval_evaluation_runs (
 id uuid primary key default gen_random_uuid(), benchmark_set_id uuid not null references gaia_intelligence.gaia_retrieval_benchmark_sets(id) on delete restrict,
 engine_version text not null check(length(trim(engine_version)) between 1 and 80),
 embedding_model text not null check(length(trim(embedding_model)) between 1 and 120),
 retrieval_config jsonb not null default '{}'::jsonb check(jsonb_typeof(retrieval_config)='object' and octet_length(retrieval_config::text)<=12000),
 run_status text not null default 'completed' check(run_status in ('completed','failed')), case_count integer not null default 0 check(case_count>=0),
 mean_precision_at_5 numeric(8,6), mean_recall_at_5 numeric(8,6), mean_reciprocal_rank numeric(8,6),
 citation_precision numeric(8,6), citation_recall numeric(8,6),
 created_by uuid not null references auth.users(id), created_at timestamptz not null default now()
);
create table if not exists gaia_intelligence.gaia_retrieval_evaluation_results (
 id uuid primary key default gen_random_uuid(), run_id uuid not null references gaia_intelligence.gaia_retrieval_evaluation_runs(id) on delete cascade,
 benchmark_case_id uuid not null references gaia_intelligence.gaia_retrieval_benchmark_cases(id) on delete restrict,
 retrieved_chunk_ids uuid[] not null default '{}', cited_source_ids uuid[] not null default '{}',
 precision_at_5 numeric(8,6) not null, recall_at_5 numeric(8,6) not null, reciprocal_rank numeric(8,6) not null,
 citation_precision numeric(8,6) not null, citation_recall numeric(8,6) not null,
 created_at timestamptz not null default now(), unique(run_id,benchmark_case_id)
);
create table if not exists gaia_intelligence.gaia_retrieval_evaluation_audit (
 id uuid primary key default gen_random_uuid(), actor_id uuid not null references auth.users(id),
 action text not null, target_type text not null, target_id uuid not null, details jsonb not null default '{}',
 created_at timestamptz not null default now()
);
create index if not exists gaia_retrieval_cases_set_idx on gaia_intelligence.gaia_retrieval_benchmark_cases(benchmark_set_id,case_status);
create index if not exists gaia_retrieval_runs_set_idx on gaia_intelligence.gaia_retrieval_evaluation_runs(benchmark_set_id,created_at desc);
create index if not exists gaia_retrieval_results_run_idx on gaia_intelligence.gaia_retrieval_evaluation_results(run_id);
alter table gaia_intelligence.gaia_retrieval_benchmark_sets enable row level security;
alter table gaia_intelligence.gaia_retrieval_benchmark_cases enable row level security;
alter table gaia_intelligence.gaia_retrieval_evaluation_runs enable row level security;
alter table gaia_intelligence.gaia_retrieval_evaluation_results enable row level security;
alter table gaia_intelligence.gaia_retrieval_evaluation_audit enable row level security;
revoke all on gaia_intelligence.gaia_retrieval_benchmark_sets,gaia_intelligence.gaia_retrieval_benchmark_cases,gaia_intelligence.gaia_retrieval_evaluation_runs,gaia_intelligence.gaia_retrieval_evaluation_results,gaia_intelligence.gaia_retrieval_evaluation_audit from public,anon,authenticated;
grant select,insert,update,delete on gaia_intelligence.gaia_retrieval_benchmark_sets,gaia_intelligence.gaia_retrieval_benchmark_cases,gaia_intelligence.gaia_retrieval_evaluation_runs,gaia_intelligence.gaia_retrieval_evaluation_results,gaia_intelligence.gaia_retrieval_evaluation_audit to service_role;

create or replace function public.gaia_researcher_create_retrieval_benchmark_set(p_name text,p_description text,p_domain text,p_language_code text default 'en')
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); id uuid;
begin
 if u is null or not exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=u and m.active and m.credential_status='verified' and m.professional_role<>'research_admin' and p_domain=any(m.domains)) then raise exception 'Verified domain researcher membership required'; end if;
 if p_domain not in ('crop','pest','soil','livestock','aquaculture','agronomy','veterinary','climate','economics','farm_operations') then raise exception 'Unsupported domain'; end if;
 insert into gaia_intelligence.gaia_retrieval_benchmark_sets(name,description,domain,language_code,created_by) values(trim(p_name),trim(p_description),p_domain,coalesce(nullif(trim(p_language_code),''),'en'),u) returning gaia_retrieval_benchmark_sets.id into id;
 insert into gaia_intelligence.gaia_retrieval_evaluation_audit(actor_id,action,target_type,target_id) values(u,'benchmark_set_created','benchmark_set',id); return id;
end; $$;

create or replace function public.gaia_researcher_add_retrieval_benchmark_case(p_set_id uuid,p_query text,p_domain text,p_context_terms text[],p_expected_chunk_ids uuid[],p_expected_source_ids uuid[],p_adjudication_note text)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); s gaia_intelligence.gaia_retrieval_benchmark_sets%rowtype; id uuid;
begin
 if u is null then raise exception 'Authentication required'; end if;
 select * into s from gaia_intelligence.gaia_retrieval_benchmark_sets where gaia_retrieval_benchmark_sets.id=p_set_id for update;
 if not found or s.created_by<>u or s.status<>'draft' then raise exception 'Only owner may add cases to a draft set'; end if;
 if not exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=u and m.active and m.credential_status='verified' and m.professional_role<>'research_admin' and p_domain=any(m.domains)) then raise exception 'Verified domain researcher membership required'; end if;
 if p_domain<>s.domain then raise exception 'Case domain must match benchmark set'; end if;
 if coalesce(cardinality(p_expected_chunk_ids),0)=0 or cardinality(p_expected_chunk_ids)>100 then raise exception 'Expected chunk IDs required (1-100)'; end if;
 if exists(select 1 from unnest(p_expected_chunk_ids) z(id) where not exists(select 1 from gaia_intelligence.gaia_brain_knowledge_chunks c join gaia_intelligence.gaia_brain_knowledge_releases r on r.id=c.knowledge_release_id and r.retired_at is null join gaia_intelligence.knowledge_release_candidates k on k.id=r.release_candidate_id and k.status='approved' join gaia_intelligence.research_claims cl on cl.id=c.claim_id and cl.review_status='verified' join gaia_intelligence.research_sources src on src.id=c.source_id and src.verification_status='verified' where c.id=z.id and c.claim_domain=p_domain and c.farmer_guidance_eligible=false)) then raise exception 'Gold chunks must have active release and verified claim/source provenance in this domain'; end if;
 if exists(select 1 from unnest(coalesce(p_expected_source_ids,'{}'::uuid[])) z(id) where not exists(select 1 from gaia_intelligence.research_sources src where src.id=z.id and src.verification_status='verified')) then raise exception 'Expected citation sources must be verified'; end if;
 insert into gaia_intelligence.gaia_retrieval_benchmark_cases(benchmark_set_id,query_text,domain,context_terms,expected_relevant_chunk_ids,expected_source_ids,adjudication_note,created_by)
 values(p_set_id,trim(p_query),p_domain,coalesce(p_context_terms,'{}'),p_expected_chunk_ids,coalesce(p_expected_source_ids,'{}'),trim(p_adjudication_note)) returning gaia_retrieval_benchmark_cases.id into id;
 insert into gaia_intelligence.gaia_retrieval_evaluation_audit(actor_id,action,target_type,target_id) values(u,'benchmark_case_created','benchmark_case',id); return id;
end; $$;

create or replace function public.gaia_research_admin_review_retrieval_benchmark_case(p_case_id uuid,p_decision text,p_rationale text)
returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); c gaia_intelligence.gaia_retrieval_benchmark_cases%rowtype;
begin
 if u is null or not exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=u and m.active and m.credential_status='verified' and m.professional_role='research_admin') then raise exception 'Active verified research_admin required'; end if;
 select * into c from gaia_intelligence.gaia_retrieval_benchmark_cases where id=p_case_id for update;
 if not found or c.created_by=u then raise exception 'Admin cannot review own benchmark case'; end if;
 if p_decision is null or p_decision not in ('approve','reject') or length(trim(coalesce(p_rationale,'')))<30 then raise exception 'Decision and rationale (30+ chars) required'; end if;
 if p_decision='approve' then
  if exists(select 1 from unnest(c.expected_relevant_chunk_ids) z(id) where not exists(select 1 from gaia_intelligence.gaia_brain_knowledge_chunks ch join gaia_intelligence.gaia_brain_knowledge_releases r on r.id=ch.knowledge_release_id and r.retired_at is null join gaia_intelligence.knowledge_release_candidates k on k.id=r.release_candidate_id and k.status='approved' join gaia_intelligence.research_claims cl on cl.id=ch.claim_id and cl.review_status='verified' join gaia_intelligence.research_sources src on src.id=ch.source_id and src.verification_status='verified' where ch.id=z.id and ch.claim_domain=c.domain and ch.farmer_guidance_eligible=false)) then raise exception 'Gold evidence provenance is no longer valid'; end if;
  update gaia_intelligence.gaia_retrieval_benchmark_cases set case_status='approved',reviewed_by=u,reviewed_at=now() where id=p_case_id;
 else update gaia_intelligence.gaia_retrieval_benchmark_cases set case_status='rejected',reviewed_by=u,reviewed_at=now() where id=p_case_id; end if;
 insert into gaia_intelligence.gaia_retrieval_evaluation_audit(actor_id,action,target_type,target_id,details) values(u,'benchmark_case_reviewed','benchmark_case',p_case_id,jsonb_build_object('decision',p_decision,'rationale',trim(p_rationale))); return true;
end; $$;

create or replace function public.gaia_research_admin_activate_retrieval_benchmark_set(p_set_id uuid,p_rationale text)
returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); s gaia_intelligence.gaia_retrieval_benchmark_sets%rowtype; n integer;
begin
 if u is null or not exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=u and m.active and m.credential_status='verified' and m.professional_role='research_admin') then raise exception 'Active verified research_admin required'; end if;
 select * into s from gaia_intelligence.gaia_retrieval_benchmark_sets where id=p_set_id for update;
 if not found or s.created_by=u then raise exception 'Admin cannot activate own benchmark set'; end if;
 if length(trim(coalesce(p_rationale,'')))<40 then raise exception 'Activation rationale must contain 40+ characters'; end if;
 select count(*) into n from gaia_intelligence.gaia_retrieval_benchmark_cases where benchmark_set_id=p_set_id and case_status='approved';
 if n<10 then raise exception 'At least 10 independently approved cases required'; end if;
 update gaia_intelligence.gaia_retrieval_benchmark_sets set status='active',approved_by=u,approved_at=now(),updated_at=now() where id=p_set_id;
 insert into gaia_intelligence.gaia_retrieval_evaluation_audit(actor_id,action,target_type,target_id,details) values(u,'benchmark_set_activated','benchmark_set',p_set_id,jsonb_build_object('approved_case_count',n,'rationale',trim(p_rationale))); return true;
end; $$;

create or replace function public.gaia_researcher_submit_retrieval_evaluation(p_set_id uuid,p_engine_version text,p_embedding_model text,p_retrieval_config jsonb,p_results jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); s gaia_intelligence.gaia_retrieval_benchmark_sets%rowtype; run_id uuid; item jsonb; c gaia_intelligence.gaia_retrieval_benchmark_cases%rowtype; got uuid[]; cited uuid[]; hits integer; first_rank integer; cite_hits integer; denom integer; p numeric; r numeric; rr numeric; cp numeric; cr numeric; total integer:=0;
begin
 if u is null or not exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=u and m.active and m.credential_status='verified' and m.professional_role<>'research_admin') then raise exception 'Verified researcher membership required'; end if;
 select * into s from gaia_intelligence.gaia_retrieval_benchmark_sets where id=p_set_id and status='active';
 if not found or not exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=u and m.active and m.credential_status='verified' and s.domain=any(m.domains)) then raise exception 'Active benchmark and verified domain membership required'; end if;
 if jsonb_typeof(p_results)<>'array' or jsonb_array_length(p_results)<10 or jsonb_array_length(p_results)>500 then raise exception 'Provide 10-500 benchmark case results'; end if;
 if exists(select 1 from jsonb_array_elements(p_results) x where jsonb_typeof(x)<>'object' or not(x ? 'case_id') or jsonb_typeof(x->'retrieved_chunk_ids')<>'array' or jsonb_typeof(x->'cited_source_ids')<>'array') then raise exception 'Malformed evaluation result payload'; end if;
 insert into gaia_intelligence.gaia_retrieval_evaluation_runs(benchmark_set_id,engine_version,embedding_model,retrieval_config,created_by) values(p_set_id,trim(p_engine_version),trim(p_embedding_model),coalesce(p_retrieval_config,'{}'),u) returning id into run_id;
 for item in select value from jsonb_array_elements(p_results) loop
  select * into c from gaia_intelligence.gaia_retrieval_benchmark_cases where id=(item->>'case_id')::uuid and benchmark_set_id=p_set_id and case_status='approved';
  if not found then raise exception 'Each case must be approved and belong to this benchmark set'; end if;
  select coalesce(array_agg(z::uuid),'{}'::uuid[]) into got from jsonb_array_elements_text(item->'retrieved_chunk_ids') z;
  select coalesce(array_agg(z::uuid),'{}'::uuid[]) into cited from jsonb_array_elements_text(item->'cited_source_ids') z;
  if cardinality(got)>100 or cardinality(cited)>100 then raise exception 'Per-case list exceeds 100'; end if;
  select count(*) into hits from unnest(got[1:5]) z(id) where z.id=any(c.expected_relevant_chunk_ids);
  select min(ord)::integer into first_rank from unnest(got) with ordinality z(id,ord) where z.id=any(c.expected_relevant_chunk_ids);
  p:=case when least(cardinality(got),5)=0 then 0 else hits::numeric/least(cardinality(got),5) end;
  r:=hits::numeric/cardinality(c.expected_relevant_chunk_ids);
  rr:=case when first_rank is null then 0 else 1::numeric/first_rank end;
  select count(*) into cite_hits from unnest(cited) z(id) where z.id=any(c.expected_source_ids);
  denom:=cardinality(c.expected_source_ids);
  cp:=case when cardinality(cited)=0 then 0 else cite_hits::numeric/cardinality(cited) end;
  cr:=case when denom=0 then 0 else cite_hits::numeric/denom end;
  insert into gaia_intelligence.gaia_retrieval_evaluation_results(run_id,benchmark_case_id,retrieved_chunk_ids,cited_source_ids,precision_at_5,recall_at_5,reciprocal_rank,citation_precision,citation_recall)
  values(run_id,c.id,got,cited,least(1,greatest(0,p)),least(1,greatest(0,r)),least(1,greatest(0,rr)),least(1,greatest(0,cp)),least(1,greatest(0,cr)));
  total:=total+1;
 end loop;
 update gaia_intelligence.gaia_retrieval_evaluation_runs x set case_count=total,
 mean_precision_at_5=(select avg(y.precision_at_5) from gaia_intelligence.gaia_retrieval_evaluation_results y where y.run_id=run_id),
 mean_recall_at_5=(select avg(y.recall_at_5) from gaia_intelligence.gaia_retrieval_evaluation_results y where y.run_id=run_id),
 mean_reciprocal_rank=(select avg(y.reciprocal_rank) from gaia_intelligence.gaia_retrieval_evaluation_results y where y.run_id=run_id),
 citation_precision=(select avg(y.citation_precision) from gaia_intelligence.gaia_retrieval_evaluation_results y where y.run_id=run_id),
 citation_recall=(select avg(y.citation_recall) from gaia_intelligence.gaia_retrieval_evaluation_results y where y.run_id=run_id and exists(select 1 from gaia_intelligence.gaia_retrieval_benchmark_cases bc where bc.id=y.benchmark_case_id and cardinality(bc.expected_source_ids)>0))
 where x.id=run_id;
 insert into gaia_intelligence.gaia_retrieval_evaluation_audit(actor_id,action,target_type,target_id,details) values(u,'retrieval_evaluation_submitted','evaluation_run',run_id,jsonb_build_object('case_count',total,'engine_version',p_engine_version,'embedding_model',p_embedding_model)); return run_id;
end; $$;

create or replace function public.gaia_researcher_retrieval_evaluation_snapshot()
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); role_name text; domain_list text[];
begin
 if u is null then raise exception 'Authentication required'; end if;
 select professional_role,domains into role_name,domain_list from gaia_intelligence.researcher_memberships where auth_user_id=u and active and credential_status='verified';
 if role_name is null then raise exception 'Verified researcher membership required'; end if;
 return jsonb_build_object(
 'role',role_name,'domains',to_jsonb(domain_list),
 'benchmark_sets',(select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'name',b.name,'domain',b.domain,'status',b.status,'created_at',b.created_at,'approved_cases',(select count(*) from gaia_intelligence.gaia_retrieval_benchmark_cases c where c.benchmark_set_id=b.id and c.case_status='approved')) order by b.created_at desc),'[]'::jsonb) from gaia_intelligence.gaia_retrieval_benchmark_sets b where b.domain=any(domain_list) or role_name='research_admin'),
 'recent_runs',(select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'benchmark_set_id',x.benchmark_set_id,'engine_version',x.engine_version,'embedding_model',x.embedding_model,'case_count',x.case_count,'precision_at_5',x.mean_precision_at_5,'recall_at_5',x.mean_recall_at_5,'mrr',x.mean_reciprocal_rank,'citation_precision',x.citation_precision,'citation_recall',x.citation_recall,'created_at',x.created_at) order by x.created_at desc),'[]'::jsonb) from gaia_intelligence.gaia_retrieval_evaluation_runs x where x.created_by=u or role_name='research_admin'));
end; $$;

revoke all on function public.gaia_researcher_create_retrieval_benchmark_set(text,text,text,text),public.gaia_researcher_add_retrieval_benchmark_case(uuid,text,text,text[],uuid[],uuid[],text),public.gaia_research_admin_review_retrieval_benchmark_case(uuid,text,text),public.gaia_research_admin_activate_retrieval_benchmark_set(uuid,text),public.gaia_researcher_submit_retrieval_evaluation(uuid,text,text,jsonb,jsonb),public.gaia_researcher_retrieval_evaluation_snapshot() from public,anon;
grant execute on function public.gaia_researcher_create_retrieval_benchmark_set(text,text,text,text),public.gaia_researcher_add_retrieval_benchmark_case(uuid,text,text,text[],uuid[],uuid[],text),public.gaia_research_admin_review_retrieval_benchmark_case(uuid,text,text),public.gaia_research_admin_activate_retrieval_benchmark_set(uuid,text),public.gaia_researcher_submit_retrieval_evaluation(uuid,text,text,jsonb,jsonb),public.gaia_researcher_retrieval_evaluation_snapshot() to authenticated;
