-- Create a researcher-owned cross-domain report from existing, completed benchmark runs.
create or replace function public.gaia_researcher_create_cross_domain_reliability_report(p_title text,p_retrieval_run_ids uuid[],p_contradiction_run_ids uuid[],p_methodology text,p_limitations text)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); rid uuid; d text; metrics jsonb:='{}'::jsonb; n_domains integer:=0;
begin
 if u is null or not exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=u and m.active and m.credential_status='verified' and m.professional_role<>'research_admin') then raise exception 'Verified researcher membership required'; end if;
 if cardinality(coalesce(p_retrieval_run_ids,'{}'))=0 or cardinality(coalesce(p_contradiction_run_ids,'{}'))=0 then raise exception 'At least one retrieval run and one contradiction run are required'; end if;
 if exists(select 1 from gaia_intelligence.gaia_retrieval_evaluation_runs r where r.id=any(p_retrieval_run_ids) and r.created_by<>u) or exists(select 1 from gaia_intelligence.gaia_contradiction_evaluation_runs r where r.id=any(p_contradiction_run_ids) and r.created_by<>u) then raise exception 'Only runs owned by the report creator may be included'; end if;
 for d in select distinct domain from (
  select b.domain from gaia_intelligence.gaia_retrieval_evaluation_runs r join gaia_intelligence.gaia_retrieval_benchmark_sets b on b.id=r.benchmark_set_id where r.id=any(p_retrieval_run_ids)
  union select b.domain from gaia_intelligence.gaia_contradiction_evaluation_runs r join gaia_intelligence.gaia_contradiction_benchmark_sets b on b.id=r.benchmark_set_id where r.id=any(p_contradiction_run_ids)
 ) domains order by domain loop
  declare v_rr bigint; v_cr bigint; v_p5 numeric; v_r5 numeric; v_mrr numeric; v_contr numeric; v_contrp numeric; v_support numeric; v_citation numeric;
  begin
   select count(*),avg(r.mean_precision_at_5),avg(r.mean_recall_at_5),avg(r.mean_reciprocal_rank) into v_rr,v_p5,v_r5,v_mrr
   from gaia_intelligence.gaia_retrieval_evaluation_runs r join gaia_intelligence.gaia_retrieval_benchmark_sets b on b.id=r.benchmark_set_id where r.id=any(p_retrieval_run_ids) and b.domain=d;
   select count(*),avg(r.contradiction_recall),avg(r.contradiction_precision),avg(r.support_recall),avg(r.citation_recall) into v_cr,v_contr,v_contrp,v_support,v_citation
   from gaia_intelligence.gaia_contradiction_evaluation_runs r join gaia_intelligence.gaia_contradiction_benchmark_sets b on b.id=r.benchmark_set_id where r.id=any(p_contradiction_run_ids) and b.domain=d;
   metrics:=metrics||jsonb_build_object(d,jsonb_build_object('retrieval_runs',v_rr,'precision_at_5',v_p5,'recall_at_5',v_r5,'mrr',v_mrr,'contradiction_runs',v_cr,'contradiction_recall',v_contr,'contradiction_precision',v_contrp,'support_recall',v_support,'citation_recall',v_citation));
   n_domains:=n_domains+1;
  end;
 end loop;
 if n_domains<3 then raise exception 'Cross-domain report requires evaluated evidence in at least three distinct domains'; end if;
 insert into gaia_intelligence.gaia_cross_domain_reliability_reports(title,domain_metrics,methodology,limitations,created_by)
 values(trim(p_title),metrics,trim(p_methodology),trim(p_limitations),u) returning id into rid;
 return rid;
end; $$;
create or replace function public.gaia_research_admin_review_cross_domain_reliability_report(p_report_id uuid,p_decision text,p_rationale text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); r gaia_intelligence.gaia_cross_domain_reliability_reports%rowtype;
begin
 if u is null or not exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=u and m.active and m.credential_status='verified' and m.professional_role='research_admin') then raise exception 'Active verified research administrator required'; end if;
 if p_decision not in ('approved','rejected') or length(trim(coalesce(p_rationale,'')))<50 then raise exception 'Decision and 50-character rationale required'; end if;
 select * into r from gaia_intelligence.gaia_cross_domain_reliability_reports where id=p_report_id for update;
 if not found or r.created_by=u then raise exception 'Report unavailable or reviewer is not independent'; end if;
 update gaia_intelligence.gaia_cross_domain_reliability_reports set status=p_decision,reviewed_by=u,reviewed_at=now(),review_rationale=trim(p_rationale) where id=p_report_id;
 return jsonb_build_object('id',p_report_id,'status',p_decision);
end; $$;
revoke all on function public.gaia_researcher_create_cross_domain_reliability_report(text,uuid[],uuid[],text,text) from public,anon;
revoke all on function public.gaia_research_admin_review_cross_domain_reliability_report(uuid,text,text) from public,anon;
grant execute on function public.gaia_researcher_create_cross_domain_reliability_report(text,uuid[],uuid[],text,text) to authenticated;
grant execute on function public.gaia_research_admin_review_cross_domain_reliability_report(uuid,text,text) to authenticated;