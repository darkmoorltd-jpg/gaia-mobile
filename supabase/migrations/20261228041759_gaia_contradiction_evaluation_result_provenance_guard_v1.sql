-- Prevent benchmark evaluation results from using stale or fabricated chunk/source provenance.
create or replace function gaia_intelligence.gaia_guard_contradiction_evaluation_result()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_set_id uuid; v_case gaia_intelligence.gaia_contradiction_benchmark_cases%rowtype;
begin
 select benchmark_set_id into v_set_id from gaia_intelligence.gaia_contradiction_evaluation_runs where id=new.run_id;
 select * into v_case from gaia_intelligence.gaia_contradiction_benchmark_cases where id=new.case_id;
 if v_set_id is null or v_case.id is null or v_case.set_id<>v_set_id or v_case.case_status<>'approved' then
  raise exception 'Evaluation result must reference an approved case in the run benchmark set';
 end if;
 if exists(select 1 from unnest(v_case.expected_contradictory_chunk_ids||v_case.expected_supporting_chunk_ids) z(chunk_id)
  where not exists(select 1 from gaia_intelligence.gaia_brain_knowledge_chunks k join gaia_intelligence.gaia_brain_knowledge_releases r on r.id=k.knowledge_release_id where k.id=z.chunk_id and r.retired_at is null)) then
  raise exception 'Benchmark gold evidence contains a missing or retired knowledge chunk';
 end if;
 if exists(select 1 from unnest(new.retrieved_chunk_ids) z(chunk_id)
  where not exists(select 1 from gaia_intelligence.gaia_brain_knowledge_chunks k join gaia_intelligence.gaia_brain_knowledge_releases r on r.id=k.knowledge_release_id where k.id=z.chunk_id and r.retired_at is null)) then
  raise exception 'Retrieved result contains a missing or retired knowledge chunk';
 end if;
 if exists(select 1 from unnest(new.retrieved_source_ids) z(source_id)
  where not exists(select 1 from gaia_intelligence.gaia_brain_knowledge_chunks k where k.id=any(new.retrieved_chunk_ids) and k.source_id=z.source_id)) then
  raise exception 'Retrieved source IDs must be represented by retrieved chunks';
 end if;
 return new;
end; $$;
revoke all on function gaia_intelligence.gaia_guard_contradiction_evaluation_result() from public,anon,authenticated;
drop trigger if exists gaia_contradiction_result_integrity_guard on gaia_intelligence.gaia_contradiction_evaluation_results;
create trigger gaia_contradiction_result_integrity_guard before insert or update on gaia_intelligence.gaia_contradiction_evaluation_results for each row execute function gaia_intelligence.gaia_guard_contradiction_evaluation_result();