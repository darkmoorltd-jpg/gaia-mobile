-- Preserve first publication version and return source-backed claim detail for synthesis review.
create or replace function public.gaia_research_admin_publish_synthesis_report(p_report_id uuid,p_decision text,p_rationale text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,gaia_intelligence,auth as $$
declare v_uid uuid:=auth.uid(); v_report gaia_intelligence.synthesis_reports%rowtype; v_claims int; v_sources int; v_support int; v_contradict int;
begin
 if v_uid is null or not exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=v_uid and m.professional_role='research_admin' and m.credential_status='verified' and m.active) then raise exception 'active verified research administrator required'; end if;
 if p_decision not in ('published','rejected') or length(trim(coalesce(p_rationale,'')))<30 then raise exception 'decision or publication rationale invalid'; end if;
 select * into v_report from gaia_intelligence.synthesis_reports where id=p_report_id for update;
 if not found or v_report.status<>'under_review' or v_report.created_by=v_uid then raise exception 'report unavailable or author cannot approve own synthesis'; end if;
 select count(*),count(distinct c.source_id),count(*) filter(where rc.evidence_role='supports_conclusion'),count(*) filter(where rc.evidence_role='contradicts_conclusion')
 into v_claims,v_sources,v_support,v_contradict from gaia_intelligence.synthesis_report_claims rc join gaia_intelligence.research_claims c on c.id=rc.claim_id where rc.report_id=p_report_id and c.review_status='verified';
 if p_decision='published' and (v_claims<2 or v_sources<2 or v_support=0) then raise exception 'publication criteria no longer satisfied'; end if;
 update gaia_intelligence.synthesis_reports set status=p_decision,published_by=case when p_decision='published' then v_uid else null end,published_at=case when p_decision='published' then now() else null end,publication_rationale=trim(p_rationale),updated_at=now() where id=p_report_id;
 insert into gaia_intelligence.researcher_workspace_audit(actor_id,action,target_type,target_id,details) values(v_uid,'synthesis_report_'||p_decision,'synthesis_report',p_report_id,jsonb_build_object('rationale',trim(p_rationale),'claims',v_claims,'sources',v_sources,'supporting',v_support,'contradicting',v_contradict));
 return jsonb_build_object('report_id',p_report_id,'status',p_decision,'claims',v_claims,'distinct_publications',v_sources,'supporting_claims',v_support,'contradicting_claims',v_contradict);
end; $$;

create or replace function public.gaia_researcher_list_synthesis_reports(p_limit integer default 30)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,gaia_intelligence,auth as $$
declare v_uid uuid:=auth.uid(); v_out jsonb;
begin
 if v_uid is null or not public.gaia_researcher_is_verified() then raise exception 'verified researcher membership required'; end if;
 select coalesce(jsonb_agg(item order by updated_at desc),'[]'::jsonb) into v_out from (
  select jsonb_build_object('id',r.id,'title',r.title,'domain',r.domain,'scope_statement',r.scope_statement,'geography',r.geography,'species_or_crop',r.species_or_crop,
   'conditions',r.conditions,'evidence_summary',r.evidence_summary,'uncertainty_statement',r.uncertainty_statement,'practical_implications',r.practical_implications,
   'status',r.status,'version',r.version,'created_by',r.created_by,'publication_rationale',r.publication_rationale,
   'claim_count',(select count(*) from gaia_intelligence.synthesis_report_claims rc where rc.report_id=r.id),
   'source_count',(select count(distinct c.source_id) from gaia_intelligence.synthesis_report_claims rc join gaia_intelligence.research_claims c on c.id=rc.claim_id where rc.report_id=r.id),
   'claims',(select coalesce(jsonb_agg(jsonb_build_object('claim_id',c.id,'claim_text',c.claim_text,'excerpt',c.supporting_excerpt,'page_start',c.page_start,'page_end',c.page_end,'domain',c.domain,'claim_type',c.claim_type,'study_design',c.study_design,'sample_size',c.sample_size,'limitations',c.limitations,'source_id',s.id,'source_title',s.title,'publisher',s.publisher,'doi',s.doi,'evidence_role',rc.evidence_role,'interpretation',rc.interpretation) order by s.title),'[]'::jsonb)
    from gaia_intelligence.synthesis_report_claims rc join gaia_intelligence.research_claims c on c.id=rc.claim_id join gaia_intelligence.research_sources s on s.id=c.source_id where rc.report_id=r.id),
   'created_at',r.created_at,'updated_at',r.updated_at) item,r.updated_at
  from gaia_intelligence.synthesis_reports r where r.status='published' or r.created_by=v_uid or exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=v_uid and m.professional_role='research_admin' and m.credential_status='verified' and m.active)
  order by r.updated_at desc limit greatest(1,least(coalesce(p_limit,30),100))
 ) q;
 return v_out;
end; $$;
revoke all on function public.gaia_researcher_list_synthesis_reports(integer) from public,anon;
grant execute on function public.gaia_researcher_list_synthesis_reports(integer) to authenticated;
revoke all on function public.gaia_research_admin_publish_synthesis_report(uuid,text,text) from public,anon;
grant execute on function public.gaia_research_admin_publish_synthesis_report(uuid,text,text) to authenticated;