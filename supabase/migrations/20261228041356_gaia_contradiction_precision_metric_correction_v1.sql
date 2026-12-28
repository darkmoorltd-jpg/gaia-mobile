-- Correct contradiction precision denominator: all retrieved chunks are candidate predictions.
-- True-positive expected contradictory chunks divided by all retrieved chunks.
create or replace function public.gaia_researcher_submit_contradiction_evaluation(p_set_id uuid,p_engine_version text,p_embedding_model text,p_results jsonb,p_run_config jsonb default '{}'::jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); s gaia_intelligence.gaia_contradiction_benchmark_sets%rowtype; item jsonb; c gaia_intelligence.gaia_contradiction_benchmark_cases%rowtype; rid uuid; ids uuid[]; src uuid[]; n integer:=0; sum_cr numeric:=0; sum_cp numeric:=0; sum_sr numeric:=0; sum_cir numeric:=0; cr numeric; cp numeric; sr numeric; cir numeric; hit integer; gold integer; support_hit integer; support_gold integer;
begin
 if u is null then raise exception 'Authentication required'; end if;
 select * into s from gaia_intelligence.gaia_contradiction_benchmark_sets where id=p_set_id and status='active';
 if not found or not exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=u and m.active and m.credential_status='verified' and m.professional_role<>'research_admin' and s.domain=any(m.domains)) then raise exception 'Active benchmark and verified domain researcher required'; end if;
 if jsonb_typeof(p_results)<>'array' or jsonb_array_length(p_results)<10 or jsonb_array_length(p_results)>50 then raise exception 'Evaluation requires 10 to 50 cases'; end if;
 if (select count(distinct x->>'case_id') from jsonb_array_elements(p_results) x)<>jsonb_array_length(p_results) then raise exception 'Duplicate case results'; end if;
 insert into gaia_intelligence.gaia_contradiction_evaluation_runs(benchmark_set_id,engine_version,embedding_model,run_config,case_count,created_by) values(p_set_id,p_engine_version,p_embedding_model,coalesce(p_run_config,'{}'),jsonb_array_length(p_results),u) returning id into rid;
 for item in select value from jsonb_array_elements(p_results) loop
  select * into c from gaia_intelligence.gaia_contradiction_benchmark_cases where id=(item->>'case_id')::uuid and set_id=p_set_id and case_status='approved';
  if not found then raise exception 'Result references unapproved case'; end if;
  select coalesce(array_agg(value::uuid),'{}'::uuid[]) into ids from jsonb_array_elements_text(coalesce(item->'retrieved_chunk_ids','[]'));
  select coalesce(array_agg(value::uuid),'{}'::uuid[]) into src from jsonb_array_elements_text(coalesce(item->'retrieved_source_ids','[]'));
  if cardinality(ids)>100 then raise exception 'Maximum 100 retrieved chunks per case'; end if;
  gold:=cardinality(c.expected_contradictory_chunk_ids);
  select count(*) into hit from unnest(c.expected_contradictory_chunk_ids) x where x=any(ids);
  cr:=hit::numeric/greatest(gold,1);
  cp:=hit::numeric/greatest(cardinality(ids),1);
  support_gold:=cardinality(c.expected_supporting_chunk_ids);
  select count(*) into support_hit from unnest(c.expected_supporting_chunk_ids) x where x=any(ids);
  sr:=case when support_gold=0 then 1 else support_hit::numeric/support_gold end;
  cir:=case when cardinality(c.expected_source_ids)=0 then 1 else (select count(*)::numeric from unnest(c.expected_source_ids) x where x=any(src))/cardinality(c.expected_source_ids) end;
  insert into gaia_intelligence.gaia_contradiction_evaluation_results(run_id,case_id,retrieved_chunk_ids,retrieved_source_ids,contradiction_recall,contradiction_precision,support_recall,citation_recall) values(rid,c.id,ids,src,cr,cp,sr,cir);
  sum_cr:=sum_cr+cr; sum_cp:=sum_cp+cp; sum_sr:=sum_sr+sr; sum_cir:=sum_cir+cir; n:=n+1;
 end loop;
 update gaia_intelligence.gaia_contradiction_evaluation_runs set contradiction_recall=sum_cr/n,contradiction_precision=sum_cp/n,support_recall=sum_sr/n,citation_recall=sum_cir/n where id=rid;
 return rid;
end; $$;
revoke all on function public.gaia_researcher_submit_contradiction_evaluation(uuid,text,text,jsonb,jsonb) from public,anon;
grant execute on function public.gaia_researcher_submit_contradiction_evaluation(uuid,text,text,jsonb,jsonb) to authenticated;