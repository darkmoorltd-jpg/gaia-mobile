-- Correct the score domain: semantic_similarity is cosine similarity, not a probability.
alter table gaia_intelligence.gaia_retrieval_calibration_profiles alter column bin_count set default 20;
alter table gaia_intelligence.gaia_retrieval_calibration_profiles drop constraint if exists gaia_retrieval_calibration_profiles_bin_count_check;
alter table gaia_intelligence.gaia_retrieval_calibration_profiles add constraint gaia_retrieval_calibration_profiles_bin_count_check check(bin_count=20);
alter table gaia_intelligence.gaia_retrieval_evaluation_results drop constraint if exists gaia_retrieval_eval_calibration_split_check;
alter table gaia_intelligence.gaia_retrieval_evaluation_results add constraint gaia_retrieval_eval_calibration_split_check check(calibration_split is null or calibration_split in ('train','holdout'));

create or replace function public.gaia_researcher_attach_retrieval_score_observations(p_run_id uuid,p_observations jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); v_run gaia_intelligence.gaia_retrieval_evaluation_runs%rowtype; item jsonb; ids uuid[]; scores numeric[]; labels boolean[]; n integer:=0; v_case gaia_intelligence.gaia_retrieval_benchmark_cases%rowtype;
begin
 if u is null then raise exception 'Authentication required'; end if;
 select * into v_run from gaia_intelligence.gaia_retrieval_evaluation_runs where id=p_run_id for update;
 if not found or v_run.created_by<>u then raise exception 'Only the evaluation owner may attach score observations'; end if;
 if exists(select 1 from gaia_intelligence.gaia_retrieval_calibration_profiles p where p.source_run_id=p_run_id) then raise exception 'Score observations are immutable after calibration profile creation'; end if;
 if not exists(select 1 from gaia_intelligence.researcher_memberships m join gaia_intelligence.gaia_retrieval_benchmark_sets b on b.id=v_run.benchmark_set_id where m.auth_user_id=u and m.active and m.credential_status='verified' and m.professional_role<>'research_admin' and b.domain=any(m.domains)) then raise exception 'Verified domain researcher membership required'; end if;
 if p_observations is null or jsonb_typeof(p_observations)<>'array' or jsonb_array_length(p_observations)<>v_run.case_count
   or (select count(distinct x->>'case_id') from jsonb_array_elements(p_observations) x)<>v_run.case_count then raise exception 'Observations must cover every case exactly once'; end if;
 for item in select value from jsonb_array_elements(p_observations) loop
  if jsonb_typeof(item->'retrieved_chunk_ids')<>'array' or jsonb_typeof(item->'semantic_scores')<>'array' then raise exception 'Chunk IDs and semantic scores arrays are required'; end if;
  select coalesce(array_agg(x::uuid order by ord),'{}'::uuid[]) into ids from jsonb_array_elements_text(item->'retrieved_chunk_ids') with ordinality z(x,ord);
  select coalesce(array_agg(x::numeric order by ord),'{}'::numeric[]) into scores from jsonb_array_elements_text(item->'semantic_scores') with ordinality z(x,ord);
  if cardinality(ids)=0 or cardinality(ids)<>cardinality(scores) or cardinality(ids)>100 or exists(select 1 from unnest(scores) z(x) where x < -1 or x > 1) then raise exception 'Cosine scores must be [-1,1] values aligned with 1-100 retrieved chunk IDs'; end if;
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
 if exists(select 1 from gaia_intelligence.gaia_retrieval_evaluation_results r where r.run_id=p_run_id and (cardinality(r.retrieved_semantic_scores)=0 or cardinality(r.retrieved_semantic_scores)<>cardinality(r.relevance_labels) or r.calibration_split is null)) then raise exception 'Attach complete semantic score observations before calibration'; end if;
 if exists(select 1 from gaia_intelligence.gaia_retrieval_calibration_profiles p where p.source_run_id=p_run_id) then raise exception 'Calibration profile already exists for this run'; end if;
 with obs as (
  select r.benchmark_case_id,z.score,z.label,r.calibration_split split,least(19,greatest(0,floor((z.score+1)*10)::integer)) bin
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
 bin_json as (select coalesce(jsonb_agg(jsonb_build_object('bin_index',bin,'min_score',-1+bin/10.0,'max_score',-1+(bin+1)/10.0,'mean_score',mean_score,'calibrated_probability',calibrated_probability,'training_observations',observations) order by bin),'[]'::jsonb) value from bins)
 select c.train_n,c.holdout_n,bj.value,m.brier,m.ece into v_train,v_holdout,v_bins,v_brier,v_ece from counts c cross join bin_json bj cross join metrics m;
 if v_train<100 or v_holdout<50 or v_brier is null or v_ece is null then raise exception 'Insufficient independent observations: require >=100 training and >=50 holdout labels'; end if;
 insert into gaia_intelligence.gaia_retrieval_calibration_profiles(domain,engine_version,embedding_model,source_run_id,bin_count,calibration_bins,brier_score,expected_calibration_error,training_observations,holdout_observations,created_by)
 values(v_domain,v_run.engine_version,v_run.embedding_model,p_run_id,20,v_bins,v_brier,v_ece,v_train,v_holdout,u) returning id into v_profile;
 insert into gaia_intelligence.gaia_retrieval_evaluation_audit(actor_id,action,target_type,target_id,details) values(u,'retrieval_calibration_candidate_built','calibration_profile',v_profile,jsonb_build_object('brier_score',v_brier,'ece',v_ece,'training_observations',v_train,'holdout_observations',v_holdout,'split','deterministic_case_hash_80_20','score','cosine_similarity'));
 return v_profile;
end; $$;

create or replace function public.gaia_research_admin_activate_retrieval_calibration(p_profile_id uuid,p_rationale text)
returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); p gaia_intelligence.gaia_retrieval_calibration_profiles%rowtype;
begin
 if u is null or not exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=u and m.active and m.credential_status='verified' and m.professional_role='research_admin') then raise exception 'Active verified research_admin required'; end if;
 select * into p from gaia_intelligence.gaia_retrieval_calibration_profiles where id=p_profile_id for update;
 if not found or p.status<>'approved' or p.reviewed_by=u or p.created_by=u then raise exception 'Independently approved calibration profile required'; end if;
 if not exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=p.reviewed_by and m.active and m.credential_status='verified' and m.professional_role='research_admin') then raise exception 'Original reviewer must remain an active verified research_admin'; end if;
 if length(trim(coalesce(p_rationale,'')))<40 then raise exception 'Activation rationale must contain 40+ characters'; end if;
 update gaia_intelligence.gaia_retrieval_calibration_profiles set status='retired' where domain=p.domain and engine_version=p.engine_version and embedding_model=p.embedding_model and status='active';
 update gaia_intelligence.gaia_retrieval_calibration_profiles set status='active',activated_by=u,activated_at=now() where id=p_profile_id;
 insert into gaia_intelligence.gaia_retrieval_evaluation_audit(actor_id,action,target_type,target_id,details) values(u,'retrieval_calibration_activated','calibration_profile',p_profile_id,jsonb_build_object('rationale',trim(p_rationale)));
 return true;
end; $$;