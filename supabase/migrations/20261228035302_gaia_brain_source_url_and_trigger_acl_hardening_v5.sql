CREATE OR REPLACE FUNCTION public.gaia_researcher_create_knowledge_release_candidate(p_report_id uuid, p_applicability_boundaries text, p_excluded_conditions text, p_uncertainty_snapshot text, p_safety_class text, p_release_channel text DEFAULT 'gaia_brain_internal'::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_user uuid:=auth.uid(); v_id uuid; v_report record; v_claims jsonb; v_experts jsonb; v_claim_count int; v_source_count int; v_panel_count int;
begin
 if v_user is null then raise exception 'Authentication required'; end if;
 if not exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=v_user and m.active and m.credential_status='verified') then raise exception 'Verified researcher membership required'; end if;
 if length(trim(coalesce(p_applicability_boundaries,'')))<80 or length(trim(coalesce(p_excluded_conditions,'')))<40 or length(trim(coalesce(p_uncertainty_snapshot,'')))<40 then raise exception 'Applicability, exclusions and uncertainty must be substantive'; end if;
 if p_safety_class not in ('research_only','decision_support_candidate','restricted_high_impact') or p_release_channel not in ('gaia_brain_internal','research_reference') then raise exception 'Invalid release classification'; end if;
 select * into v_report from gaia_intelligence.synthesis_reports r where r.id=p_report_id and r.status='published';
 if not found then raise exception 'Only a published synthesis report can be considered for release'; end if;
 if v_report.created_by=v_user then raise exception 'Report author cannot create its independent release candidate'; end if;
 select count(distinct rc.claim_id),count(distinct c.source_id) into v_claim_count,v_source_count
 from gaia_intelligence.synthesis_report_claims rc join gaia_intelligence.research_claims c on c.id=rc.claim_id join gaia_intelligence.research_sources s on s.id=c.source_id
 where rc.report_id=p_report_id and c.review_status='verified' and s.verification_status='verified';
 if v_claim_count<2 or v_source_count<2 then raise exception 'Release requires at least two currently verified claims from two distinct verified publications'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('claim_id',c.id,'claim_text',c.claim_text,'supporting_excerpt',c.supporting_excerpt,'page_start',c.page_start,'page_end',c.page_end,'section_heading',c.section_heading,'claim_type',c.claim_type,'entities',c.entities,'source_id',s.id,'source_title',s.title,'publisher',s.publisher,'doi',s.doi,'canonical_url',s.canonical_url,'evidence_role',rc.evidence_role,'interpretation',rc.interpretation,'domain',c.domain,'study_design',c.study_design,'sample_size',c.sample_size,'methods',c.methods_summary,'limitations',c.limitations) order by c.id),'[]'::jsonb)
 into v_claims from gaia_intelligence.synthesis_report_claims rc join gaia_intelligence.research_claims c on c.id=rc.claim_id join gaia_intelligence.research_sources s on s.id=c.source_id
 where rc.report_id=p_report_id and c.review_status='verified' and s.verification_status='verified';
 select coalesce(jsonb_agg(jsonb_build_object('panel_id',p.id,'candidate_id',p.candidate_id,'minimum_reviewers',p.minimum_reviewers,'opened_by',p.opened_by,'candidate_generator',sc.generated_by,'context_comparison',p.context_comparison,'assessments',x.assessments)),'[]'::jsonb),count(*)
 into v_experts,v_panel_count
 from gaia_intelligence.multi_expert_context_panels p
 cross join lateral (select jsonb_agg(jsonb_build_object('reviewer_id',a.reviewer_id,'assessment',a.assessment,'applicability',a.applicability,'methodological_quality',a.methodological_quality,'limitations',a.limitations,'context_alignment',a.context_alignment)) assessments,count(*) n
 from gaia_intelligence.multi_expert_context_assessments a join gaia_intelligence.researcher_memberships m on m.auth_user_id=a.reviewer_id and m.active and m.credential_status='verified'
 where a.panel_id=p.id and not a.declared_conflict) x
 join gaia_intelligence.claim_semantic_candidates sc on sc.id=p.candidate_id
 where p.status='review_complete' and x.n>=p.minimum_reviewers
 and exists(select 1 from gaia_intelligence.synthesis_report_claims z where z.report_id=p_report_id and z.claim_id=sc.claim_a_id)
 and exists(select 1 from gaia_intelligence.synthesis_report_claims z where z.report_id=p_report_id and z.claim_id=sc.claim_b_id);
 if v_panel_count=0 then raise exception 'At least one completed independent expert panel on claims included in this report is required'; end if;
 insert into gaia_intelligence.knowledge_release_candidates(report_id,report_version,created_by,release_channel,applicability_boundaries,excluded_conditions,evidence_snapshot,expert_review_snapshot,adjudication_snapshot,uncertainty_snapshot,safety_class,farmer_guidance_eligible)
 values(p_report_id,v_report.version,v_user,p_release_channel,trim(p_applicability_boundaries),trim(p_excluded_conditions),v_claims,v_experts,'[]'::jsonb,trim(p_uncertainty_snapshot),p_safety_class,false) returning id into v_id;
 insert into gaia_intelligence.knowledge_release_audit(release_candidate_id,actor_id,action,rationale,snapshot)
 values(v_id,v_user,'created','Created evidence-bound knowledge release candidate for independent governance review.',jsonb_build_object('report_id',p_report_id,'report_version',v_report.version,'verified_claims',v_claim_count,'distinct_publications',v_source_count,'expert_panels',v_panel_count));
 return v_id;
end; $function$
;
revoke all on function public.gaia_researcher_create_knowledge_release_candidate(uuid,text,text,text,text,text) from public,anon;
grant execute on function public.gaia_researcher_create_knowledge_release_candidate(uuid,text,text,text,text,text) to authenticated;
revoke all on function gaia_intelligence.ingest_approved_knowledge_release() from public,anon,authenticated;
