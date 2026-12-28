-- GAIA Retrieval Calibration & Scientific Reliability Engine v8
-- Supervised score calibration against independently adjudicated relevance labels.
alter table gaia_intelligence.gaia_retrieval_evaluation_results
 add column if not exists retrieved_semantic_scores numeric[] not null default '{}',
 add column if not exists relevance_labels boolean[] not null default '{}',
 add column if not exists calibration_split text;

create table if not exists gaia_intelligence.gaia_retrieval_calibration_profiles (
 id uuid primary key default gen_random_uuid(),
 domain text not null,
 engine_version text not null,
 embedding_model text not null,
 source_run_id uuid not null unique references gaia_intelligence.gaia_retrieval_evaluation_runs(id) on delete restrict,
 method text not null default 'equal_width_histogram_v1' check(method='equal_width_histogram_v1'),
 bin_count integer not null default 10 check(bin_count=10),
 calibration_bins jsonb not null check(jsonb_typeof(calibration_bins)='array'),
 brier_score numeric(10,8) not null check(brier_score between 0 and 1),
 expected_calibration_error numeric(10,8) not null check(expected_calibration_error between 0 and 1),
 training_observations integer not null check(training_observations>=100),
 holdout_observations integer not null check(holdout_observations>=50),
 status text not null default 'pending_review' check(status in ('pending_review','approved','active','rejected','retired')),
 created_by uuid not null references auth.users(id),
 reviewed_by uuid references auth.users(id), reviewed_at timestamptz, review_rationale text,
 activated_by uuid references auth.users(id), activated_at timestamptz,
 created_at timestamptz not null default now()
);
alter table gaia_intelligence.gaia_retrieval_calibration_profiles
 add constraint gaia_retrieval_calibration_profile_lifecycle_check check (
  (status='pending_review' and reviewed_by is null and reviewed_at is null and activated_by is null and activated_at is null)
  or (status in ('approved','rejected') and reviewed_by is not null and reviewed_at is not null and activated_by is null and activated_at is null)
  or (status in ('active','retired') and reviewed_by is not null and reviewed_at is not null and activated_by is not null and activated_at is not null)
 );
create index if not exists gaia_retrieval_calibration_lookup_idx on gaia_intelligence.gaia_retrieval_calibration_profiles(domain,engine_version,embedding_model,status);
create unique index if not exists gaia_retrieval_one_active_calibration_idx on gaia_intelligence.gaia_retrieval_calibration_profiles(domain,engine_version,embedding_model) where status='active';
alter table gaia_intelligence.gaia_retrieval_calibration_profiles enable row level security;
revoke all on gaia_intelligence.gaia_retrieval_calibration_profiles from public,anon,authenticated;
grant select,insert,update,delete on gaia_intelligence.gaia_retrieval_calibration_profiles to service_role;
grant update(retrieved_semantic_scores,relevance_labels,calibration_split) on gaia_intelligence.gaia_retrieval_evaluation_results to service_role;

create or replace function public.gaia_researcher_attach_retrieval_score_observations(p_run_id uuid,p_observations jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); v_run gaia_intelligence.gaia_retrieval_evaluation_runs%rowtype; item jsonb; ids uuid[]; scores numeric[]; labels boolean[]; n integer:=0; v_case gaia_intelligence.gaia_retrieval_benchmark_cases%rowtype;
begin
 if u is null then raise exception 'Authentication required'; end if;
 select * into v_run from gaia_intelligence.gaia_retrieval_evaluation_runs where id=p_run_id for update;
 if not found or v_run.created_by<>u then raise exception 'Only the evaluation owner may attach score observations'; end if;
 if not exists(select 1 from gaia_intelligence.researcher_memberships m join gaia_intelligence.gaia_retrieval_benchmark_sets b on b.id=v_run.benchmark_set_id where m.auth_user_id=u and m.active and m.credential_status='verified' and m.professional_role<>'research_admin' and b.domain=any(m.domains)) then raise exception 'Verified domain researcher membership required'; end if;
 if jsonb_typeof(p_observations)<>'array' or jsonb_array_length(p_observations)<>v_run.case_count then raise exception 'Observations must cover every case in the evaluation run'; end if;
 for item in select value from jsonb_array_elements(p_observations) loop
  if jsonb_typeof(item->'retrieved_chunk_ids')<>'array' or jsonb_typeof(item->'semantic_scores')<>'array' then raise exception 'Chunk IDs and semantic scores arrays are required'; end if;
  select coalesce(array_agg(x::uuid order by ord),'{}'::uuid[]) into ids from jsonb_array_elements_text(item->'retrieved_chunk_ids') with ordinality z(x,ord);
  select coalesce(array_agg(x::numeric order by ord),'{}'::numeric[]) into scores from jsonb_array_elements_text(item->'semantic_scores') with ordinality z(x,ord);
  if cardinality(ids)=0 or cardinality(ids)<>cardinality(scores) or cardinality(ids)>100 or exists(select 1 from unnest(scores) z(x) where x<0 or x>1) then raise exception 'Scores must be [0,1] values aligned with 1-100 retrieved chunk IDs'; end if;
  select * into v_case from gaia_intelligence.gaia_retrieval_benchmark_cases where id=(item->>'case_id')::uuid and benchmark_set_id=v_run.benchmark_set_id and case_status='approved';
  if not found then raise exception 'Observation references an unapproved case'; end if;
  select coalesce(array_agg(x=any(v_case.expected_relevant_chunk_ids) order by ord),'{}'::boolean[]) into labels from unnest(ids) with ordinality z(x,ord);
  update gaia_intelligence.gaia_retrieval_evaluation_results set retrieved_semantic_scores=scores,relevance_labels=labels,
   calibration_split=case when mod(abs(hashtext(v_case.id::text)::bigint),5)=0 then 'holdout' else 'train' end
   where run_id=p_run_id and benchmark_case_id=v_case.id and retrieved_chunk_ids=ids;
  if not found then raise exception 'Observed ranking differs from the saved evaluation result'; end if;
  n:=n+cardinality(ids);
 end loop;
 return n;
end; $$;

create or replace function public.gaia_researcher_build_retrieval_calibration(p_run_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); v_run gaia_intelligence.gaia_retrieval_evaluation_runs%rowtype; v_domain text; v_bins jsonb; v_brier numeric; v_ece numeric; v_train integer; v_holdout integer; v_profile uuid;
begin
 if u is null then raise exception 'Authentication required'; end if;
 select * into v_run from gaia_intelligence.gaia_retrieval_evaluation_runs where id=p_run_id;
 if not found or v_run.created_by<>u then raise exception 'Only the evaluation owner may build calibration'; end if;
 select domain into v_domain from gaia_intelligence.gaia_retrieval_benchmark_sets where id=v_run.benchmark_set_id;
 if not exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=u and m.active and m.credential_status='verified' and m.professional_role<>'research_admin' and v_domain=any(m.domains)) then raise exception 'Verified domain researcher membership required'; end if;
 if exists(select 1 from gaia_intelligence.gaia_retrieval_evaluation_results r where r.run_id=p_run_id and (cardinality(r.retrieved_semantic_scores)=0 or cardinality(r.retrieved_semantic_scores)<>cardinality(r.relevance_labels))) then raise exception 'Attach complete semantic score observations before calibration'; end if;
 with obs as (
  select r.benchmark_case_id,z.score,z.label,r.calibration_split split,least(9,greatest(0,floor(z.score*10)::integer)) bin
  from gaia_intelligence.gaia_retrieval_evaluation_results r
  cross join lateral unnest(r.retrieved_semantic_scores,r.relevance_labels) as z(score,label)
  where r.run_id=p_run_id
 ), counts as (select count(*) filter(where split='train') train_n,count(*) filter(where split='holdout') holdout_n from obs),
 global_rate as (select avg(label::integer)::numeric prevalence from obs where split='train'),
 bins as (select bin,avg(score)::numeric mean_score,avg(label::integer)::numeric calibrated_probability,count(*)::integer observations from obs where split='train' group by bin),
 holdout as (select o.*,coalesce(b.calibrated_probability,g.prevalence) predicted from obs o cross join global_rate g left join bins b on b.bin=o.bin where o.split='holdout'),
 metrics as (
  select avg(power(predicted-label::integer,2))::numeric brier,
   sum(cnt*abs(avg_pred-avg_actual))/nullif(sum(cnt),0)::numeric ece
  from (select bin,count(*) cnt,avg(predicted) avg_pred,avg(label::integer) avg_actual from holdout group by bin) x
 ),
 bin_json as (select coalesce(jsonb_agg(jsonb_build_object('bin_index',bin,'min_score',bin/10.0,'max_score',(bin+1)/10.0,'mean_score',mean_score,'calibrated_probability',calibrated_probability,'training_observations',observations) order by bin),'[]'::jsonb) value from bins)
 select c.train_n,c.holdout_n,bj.value,m.brier,m.ece into v_train,v_holdout,v_bins,v_brier,v_ece from counts c cross join bin_json bj cross join metrics m;
 if v_train<100 or v_holdout<50 or v_brier is null or v_ece is null then raise exception 'Insufficient independent observations: require >=100 training and >=50 holdout labels'; end if;
 insert into gaia_intelligence.gaia_retrieval_calibration_profiles(domain,engine_version,embedding_model,source_run_id,calibration_bins,brier_score,expected_calibration_error,training_observations,holdout_observations,created_by)
 values(v_domain,v_run.engine_version,v_run.embedding_model,p_run_id,v_bins,v_brier,v_ece,v_train,v_holdout,u) returning id into v_profile;
 insert into gaia_intelligence.gaia_retrieval_evaluation_audit(actor_id,action,target_type,target_id,details) values(u,'retrieval_calibration_candidate_built','calibration_profile',v_profile,jsonb_build_object('brier_score',v_brier,'ece',v_ece,'training_observations',v_train,'holdout_observations',v_holdout,'split','deterministic_case_hash_80_20'));
 return v_profile;
end; $$;

create or replace function public.gaia_research_admin_review_retrieval_calibration(p_profile_id uuid,p_decision text,p_rationale text)
returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); p gaia_intelligence.gaia_retrieval_calibration_profiles%rowtype;
begin
 if u is null or not exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=u and m.active and m.credential_status='verified' and m.professional_role='research_admin') then raise exception 'Active verified research_admin required'; end if;
 select * into p from gaia_intelligence.gaia_retrieval_calibration_profiles where id=p_profile_id for update;
 if not found or p.created_by=u then raise exception 'Independent administrator review required'; end if;
 if p.status<>'pending_review' or p_decision is null or p_decision not in ('approve','reject') or length(trim(coalesce(p_rationale,'')))<40 then raise exception 'Pending profile, valid decision and 40+ character rationale required'; end if;
 if p_decision='approve' and (p.holdout_observations<50 or p.brier_score>0.25 or p.expected_calibration_error>0.15) then raise exception 'Candidate does not meet the current reliability gate'; end if;
 update gaia_intelligence.gaia_retrieval_calibration_profiles set status=case when p_decision='approve' then 'approved' else 'rejected' end,reviewed_by=u,reviewed_at=now(),review_rationale=trim(p_rationale) where id=p_profile_id;
 insert into gaia_intelligence.gaia_retrieval_evaluation_audit(actor_id,action,target_type,target_id,details) values(u,'retrieval_calibration_reviewed','calibration_profile',p_profile_id,jsonb_build_object('decision',p_decision,'rationale',trim(p_rationale)));
 return true;
end; $$;

create or replace function public.gaia_research_admin_activate_retrieval_calibration(p_profile_id uuid,p_rationale text)
returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); p gaia_intelligence.gaia_retrieval_calibration_profiles%rowtype;
begin
 if u is null or not exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=u and m.active and m.credential_status='verified' and m.professional_role='research_admin') then raise exception 'Active verified research_admin required'; end if;
 select * into p from gaia_intelligence.gaia_retrieval_calibration_profiles where id=p_profile_id for update;
 if not found or p.status<>'approved' or p.reviewed_by=u or p.created_by=u then raise exception 'Independently approved calibration profile required'; end if;
 if length(trim(coalesce(p_rationale,'')))<40 then raise exception 'Activation rationale must contain 40+ characters'; end if;
 update gaia_intelligence.gaia_retrieval_calibration_profiles set status='retired' where domain=p.domain and engine_version=p.engine_version and embedding_model=p.embedding_model and status='active';
 update gaia_intelligence.gaia_retrieval_calibration_profiles set status='active',activated_by=u,activated_at=now() where id=p_profile_id;
 insert into gaia_intelligence.gaia_retrieval_evaluation_audit(actor_id,action,target_type,target_id,details) values(u,'retrieval_calibration_activated','calibration_profile',p_profile_id,jsonb_build_object('rationale',trim(p_rationale)));
 return true;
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
 'recent_runs',(select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'benchmark_set_id',x.benchmark_set_id,'engine_version',x.engine_version,'embedding_model',x.embedding_model,'case_count',x.case_count,'precision_at_5',x.mean_precision_at_5,'recall_at_5',x.mean_recall_at_5,'mrr',x.mean_reciprocal_rank,'citation_precision',x.citation_precision,'citation_recall',x.citation_recall,'created_at',x.created_at) order by x.created_at desc),'[]'::jsonb) from gaia_intelligence.gaia_retrieval_evaluation_runs x where x.created_by=u or role_name='research_admin'),
 'calibration_profiles',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'domain',p.domain,'engine_version',p.engine_version,'embedding_model',p.embedding_model,'status',p.status,'brier_score',p.brier_score,'ece',p.expected_calibration_error,'training_observations',p.training_observations,'holdout_observations',p.holdout_observations,'created_at',p.created_at) order by p.created_at desc),'[]'::jsonb) from gaia_intelligence.gaia_retrieval_calibration_profiles p where p.created_by=u or role_name='research_admin'),
 'pending_calibrations',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'domain',p.domain,'engine_version',p.engine_version,'embedding_model',p.embedding_model,'brier_score',p.brier_score,'ece',p.expected_calibration_error,'holdout_observations',p.holdout_observations,'created_by',p.created_by) order by p.created_at),'[]'::jsonb) from gaia_intelligence.gaia_retrieval_calibration_profiles p where role_name='research_admin' and p.status='pending_review')
 );
end; $$;

revoke all on function public.gaia_researcher_attach_retrieval_score_observations(uuid,jsonb),public.gaia_researcher_build_retrieval_calibration(uuid),public.gaia_research_admin_review_retrieval_calibration(uuid,text,text),public.gaia_research_admin_activate_retrieval_calibration(uuid,text) from public,anon;
grant execute on function public.gaia_researcher_attach_retrieval_score_observations(uuid,jsonb),public.gaia_researcher_build_retrieval_calibration(uuid),public.gaia_research_admin_review_retrieval_calibration(uuid,text,text),public.gaia_research_admin_activate_retrieval_calibration(uuid,text) to authenticated;
revoke all on function public.gaia_researcher_retrieval_evaluation_snapshot() from public,anon;
grant execute on function public.gaia_researcher_retrieval_evaluation_snapshot() to authenticated;
