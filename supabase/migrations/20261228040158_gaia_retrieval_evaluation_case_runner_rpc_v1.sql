-- Returns approved benchmark cases only to a verified researcher authorized for the set's domain.
-- Gold labels remain inside the authenticated research workflow.
create or replace function public.gaia_researcher_list_retrieval_benchmark_cases(p_set_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); d text; result jsonb;
begin
 if u is null then raise exception 'Authentication required'; end if;
 select domain into d from gaia_intelligence.gaia_retrieval_benchmark_sets where id=p_set_id and status='active';
 if d is null then raise exception 'Active benchmark set required'; end if;
 if not exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=u and m.active and m.credential_status='verified' and m.professional_role<>'research_admin' and d=any(m.domains)) then raise exception 'Verified domain researcher membership required'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('case_id',c.id,'query',c.query_text,'domain',c.domain,'context_terms',c.context_terms,'expected_relevant_chunk_ids',to_jsonb(c.expected_relevant_chunk_ids),'expected_source_ids',to_jsonb(c.expected_source_ids)) order by c.created_at),'[]'::jsonb) into result
 from gaia_intelligence.gaia_retrieval_benchmark_cases c where c.benchmark_set_id=p_set_id and c.case_status='approved';
 return result;
end; $$;
revoke all on function public.gaia_researcher_list_retrieval_benchmark_cases(uuid) from public,anon;
grant execute on function public.gaia_researcher_list_retrieval_benchmark_cases(uuid) to authenticated;