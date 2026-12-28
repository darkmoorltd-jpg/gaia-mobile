-- Qualify membership domains and avoid PL/pgSQL variable/column ambiguity.
create or replace function public.gaia_researcher_list_contradiction_benchmark_cases(p_set_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); role_name text; v_domains text[]; v_set gaia_intelligence.gaia_contradiction_benchmark_sets%rowtype; out_json jsonb;
begin
 if u is null then raise exception 'Authentication required'; end if;
 select m.professional_role,m.domains into role_name,v_domains from gaia_intelligence.researcher_memberships m where m.auth_user_id=u and m.active and m.credential_status='verified';
 if role_name is null then raise exception 'Verified researcher membership required'; end if;
 select * into v_set from gaia_intelligence.gaia_contradiction_benchmark_sets where id=p_set_id;
 if not found or (role_name<>'research_admin' and (v_set.created_by<>u or not (v_set.domain=any(v_domains)))) then raise exception 'Benchmark set not accessible'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('case_id',c.id,'query',c.query_text,'domain',c.domain,'context',c.context,'contradictory_chunk_ids',to_jsonb(c.expected_contradictory_chunk_ids),'supporting_chunk_ids',to_jsonb(c.expected_supporting_chunk_ids),'source_ids',to_jsonb(c.expected_source_ids)) order by c.created_at),'[]'::jsonb)
 into out_json from gaia_intelligence.gaia_contradiction_benchmark_cases c where c.set_id=p_set_id and c.case_status='approved';
 return out_json;
end; $$;
revoke all on function public.gaia_researcher_list_contradiction_benchmark_cases(uuid) from public,anon;
grant execute on function public.gaia_researcher_list_contradiction_benchmark_cases(uuid) to authenticated;