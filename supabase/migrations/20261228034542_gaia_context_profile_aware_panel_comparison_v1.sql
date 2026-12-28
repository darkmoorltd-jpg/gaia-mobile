create or replace function public.gaia_researcher_open_multi_expert_context_panel(p_candidate_id uuid,p_context_comparison jsonb default '{}'::jsonb,p_minimum_reviewers integer default 3)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_user uuid:=auth.uid(); v_id uuid; v_domain text; v_generator uuid; v_a uuid; v_b uuid; v_ca jsonb; v_cb jsonb; v_diff jsonb;
begin
 if v_user is null then raise exception 'Authentication required'; end if;
 if p_minimum_reviewers<3 or p_minimum_reviewers>7 then raise exception 'Panel requires 3 to 7 independent reviewers'; end if;
 if jsonb_typeof(coalesce(p_context_comparison,'{}'::jsonb))<>'object' or octet_length(coalesce(p_context_comparison,'{}'::jsonb)::text)>6000 then raise exception 'Context comparison must be a JSON object under 6 KB'; end if;
 if not exists(select 1 from gaia_intelligence.researcher_memberships where auth_user_id=v_user and active and credential_status='verified') then raise exception 'Verified researcher membership required'; end if;
 select a.domain,c.generated_by,c.claim_a_id,c.claim_b_id into v_domain,v_generator,v_a,v_b
 from gaia_intelligence.claim_semantic_candidates c join gaia_intelligence.research_claims a on a.id=c.claim_a_id
 join gaia_intelligence.research_claims b on b.id=c.claim_b_id join gaia_intelligence.research_sources sa on sa.id=a.source_id
 join gaia_intelligence.research_sources sb on sb.id=b.source_id
 where c.id=p_candidate_id and c.status in ('pending_expert_assessment','expert_assessed','referred_to_adjudication')
 and a.review_status='verified' and b.review_status='verified' and sa.verification_status='verified' and sb.verification_status='verified' and a.domain=b.domain;
 if v_domain is null then raise exception 'Candidate claims and sources must both be verified and in the same domain'; end if;
 if v_generator=v_user then raise exception 'Candidate generator cannot open their own panel'; end if;
 select context_data into v_ca from gaia_intelligence.claim_context_profiles where claim_id=v_a order by context_version desc limit 1;
 select context_data into v_cb from gaia_intelligence.claim_context_profiles where claim_id=v_b order by context_version desc limit 1;
 select coalesce(jsonb_object_agg(k,jsonb_build_object(
  'status',case when va is null or vb is null or lower(trim(va::text)) in ('"unknown"','null','""') or lower(trim(vb::text)) in ('"unknown"','null','""') then 'unknown' when va=vb then 'match' else 'mismatch' end,
  'claim_a',coalesce(va,'null'::jsonb),'claim_b',coalesce(vb,'null'::jsonb)
  )),'{}'::jsonb) into v_diff
 from (select key k from jsonb_each(coalesce(v_ca,'{}'::jsonb)) union select key k from jsonb_each(coalesce(v_cb,'{}'::jsonb))) keys
 left join lateral (select value va from jsonb_each(coalesce(v_ca,'{}'::jsonb)) x where x.key=keys.k) aa on true
 left join lateral (select value vb from jsonb_each(coalesce(v_cb,'{}'::jsonb)) x where x.key=keys.k) bb on true;
 insert into gaia_intelligence.multi_expert_context_panels(candidate_id,opened_by,minimum_reviewers,context_comparison)
 values(p_candidate_id,v_user,p_minimum_reviewers,jsonb_build_object('normalized_field_comparison',v_diff,'reviewer_supplied_context',coalesce(p_context_comparison,'{}'::jsonb),'context_profiles_available',jsonb_build_object('claim_a',v_ca is not null,'claim_b',v_cb is not null))) returning id into v_id;
 return v_id;
end; $$;
revoke all on function public.gaia_researcher_open_multi_expert_context_panel(uuid,jsonb,integer) from public,anon;
grant execute on function public.gaia_researcher_open_multi_expert_context_panel(uuid,jsonb,integer) to authenticated;