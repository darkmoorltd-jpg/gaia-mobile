create or replace function public.gaia_researcher_retrieval_evaluation_snapshot()
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_role text; v_domains text[];
begin
 if v_uid is null then raise exception 'Authentication required'; end if;
 select professional_role,domains into v_role,v_domains from gaia_intelligence.researcher_memberships where auth_user_id=v_uid and active and credential_status='verified';
 if v_role is null then raise exception 'Verified researcher membership required'; end if;
 return jsonb_build_object(
 'role',v_role,'domains',to_jsonb(v_domains),
 'benchmark_sets',(select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'domain',s.domain,'status',s.status,'created_at',s.created_at,'approved_cases',(select count(*) from gaia_intelligence.gaia_retrieval_benchmark_cases c where c.benchmark_set_id=s.id and c.case_status='approved')) order by s.created_at desc),'[]'::jsonb) from gaia_intelligence.gaia_retrieval_benchmark_sets s where s.domain=any(v_domains) or v_role='research_admin'),
 'pending_cases',(select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'set_id',c.benchmark_set_id,'set_name',s.name,'query',c.query_text,'domain',c.domain,'gold_chunks',to_jsonb(c.expected_relevant_chunk_ids),'gold_sources',to_jsonb(c.expected_source_ids),'rationale',c.adjudication_note,'created_at',c.created_at) order by c.created_at),'[]'::jsonb) from gaia_intelligence.gaia_retrieval_benchmark_cases c join gaia_intelligence.gaia_retrieval_benchmark_sets s on s.id=c.benchmark_set_id where v_role='research_admin' and c.case_status='pending'),
 'recent_runs',(select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'benchmark_set_id',r.benchmark_set_id,'engine_version',r.engine_version,'embedding_model',r.embedding_model,'case_count',r.case_count,'precision_at_5',r.mean_precision_at_5,'recall_at_5',r.mean_recall_at_5,'mrr',r.mean_reciprocal_rank,'citation_precision',r.citation_precision,'citation_recall',r.citation_recall,'created_at',r.created_at) order by r.created_at desc),'[]'::jsonb) from gaia_intelligence.gaia_retrieval_evaluation_runs r where r.created_by=v_uid or v_role='research_admin'));
end; $$;