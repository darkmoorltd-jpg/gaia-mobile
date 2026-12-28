-- Keep zero-hit benchmark queries in evaluation runs and restore admin benchmark case queue.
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
  if cardinality(ids)<>cardinality(scores) or cardinality(ids)>100 or exists(select 1 from unnest(scores) z(x) where x < -1 or x > 1) then raise exception 'Cosine scores must be [-1,1] values aligned with at most 100 retrieved chunk IDs'; end if;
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
 'pending_cases',(select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'set_id',c.benchmark_set_id,'set_name',s.name,'query',c.query_text,'domain',c.domain,'gold_chunks',to_jsonb(c.expected_relevant_chunk_ids),'gold_sources',to_jsonb(c.expected_source_ids),'rationale',c.adjudication_note,'created_at',c.created_at) order by c.created_at),'[]'::jsonb) from gaia_intelligence.gaia_retrieval_benchmark_cases c join gaia_intelligence.gaia_retrieval_benchmark_sets s on s.id=c.benchmark_set_id where role_name='research_admin' and c.case_status='pending'),
 'recent_runs',(select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'benchmark_set_id',x.benchmark_set_id,'engine_version',x.engine_version,'embedding_model',x.embedding_model,'case_count',x.case_count,'precision_at_5',x.mean_precision_at_5,'recall_at_5',x.mean_recall_at_5,'mrr',x.mean_reciprocal_rank,'citation_precision',x.citation_precision,'citation_recall',x.citation_recall,'created_at',x.created_at) order by x.created_at desc),'[]'::jsonb) from gaia_intelligence.gaia_retrieval_evaluation_runs x where x.created_by=u or role_name='research_admin'),
 'calibration_profiles',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'domain',p.domain,'engine_version',p.engine_version,'embedding_model',p.embedding_model,'status',p.status,'brier_score',p.brier_score,'ece',p.expected_calibration_error,'training_observations',p.training_observations,'holdout_observations',p.holdout_observations,'created_at',p.created_at) order by p.created_at desc),'[]'::jsonb) from gaia_intelligence.gaia_retrieval_calibration_profiles p where p.created_by=u or role_name='research_admin'),
 'pending_calibrations',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'domain',p.domain,'engine_version',p.engine_version,'embedding_model',p.embedding_model,'brier_score',p.brier_score,'ece',p.expected_calibration_error,'holdout_observations',p.holdout_observations,'created_by',p.created_by) order by p.created_at),'[]'::jsonb) from gaia_intelligence.gaia_retrieval_calibration_profiles p where role_name='research_admin' and p.status='pending_review')
 );
end; $$;