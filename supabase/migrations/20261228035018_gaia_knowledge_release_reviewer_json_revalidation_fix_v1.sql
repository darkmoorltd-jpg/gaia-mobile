CREATE OR REPLACE FUNCTION public.gaia_research_admin_decide_knowledge_release(p_release_id uuid, p_decision text, p_rationale text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_user uuid:=auth.uid(); v_row record; v_release uuid; v_claim_count int; v_source_count int; v_panel jsonb; v_panel_row record; v_reviewer_count int;
begin
 if v_user is null or p_decision not in ('approve','reject') or length(trim(coalesce(p_rationale,'')))<50 then raise exception 'Research admin, valid decision and rationale of at least 50 characters required'; end if;
 if not exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=v_user and m.active and m.credential_status='verified' and m.professional_role='research_admin') then raise exception 'Active verified research administrator required'; end if;
 select * into v_row from gaia_intelligence.knowledge_release_candidates where id=p_release_id and status='submitted' for update;
 if not found then raise exception 'Submitted release candidate not found'; end if;
 if v_row.created_by=v_user then raise exception 'Release candidate author cannot approve or reject their own submission'; end if;
 if not exists(select 1 from gaia_intelligence.synthesis_reports r where r.id=v_row.report_id and r.status='published' and r.version=v_row.report_version) then raise exception 'Published synthesis report changed or is no longer published'; end if;
 select count(distinct rc.claim_id),count(distinct c.source_id) into v_claim_count,v_source_count from gaia_intelligence.synthesis_report_claims rc
 join gaia_intelligence.research_claims c on c.id=rc.claim_id join gaia_intelligence.research_sources s on s.id=c.source_id
 where rc.report_id=v_row.report_id and c.review_status='verified' and s.verification_status='verified';
 if v_claim_count<2 or v_source_count<2 then raise exception 'Evidence provenance no longer satisfies release requirements'; end if;
 if p_decision='approve' then
  if jsonb_array_length(v_row.expert_review_snapshot)<1 then raise exception 'Independent expert panel snapshot required'; end if;
  for v_panel in select value from jsonb_array_elements(v_row.expert_review_snapshot) loop
   select p.*,c.claim_a_id,c.claim_b_id,c.generated_by into v_panel_row
   from gaia_intelligence.multi_expert_context_panels p join gaia_intelligence.claim_semantic_candidates c on c.id=p.candidate_id
   where p.id=(v_panel->>'panel_id')::uuid and p.status='review_complete';
   if not found then raise exception 'An expert panel is no longer complete or available'; end if;
   if not exists(select 1 from gaia_intelligence.synthesis_report_claims where report_id=v_row.report_id and claim_id=v_panel_row.claim_a_id)
    or not exists(select 1 from gaia_intelligence.synthesis_report_claims where report_id=v_row.report_id and claim_id=v_panel_row.claim_b_id) then raise exception 'Expert panel claims are no longer part of this synthesis'; end if;
   select count(distinct (x.item->>'reviewer_id')::uuid) into v_reviewer_count
   from jsonb_array_elements(v_panel->'assessments') as x(item)
   join gaia_intelligence.researcher_memberships m on m.auth_user_id=(x.item->>'reviewer_id')::uuid and m.active and m.credential_status='verified'
   where (x.item->>'reviewer_id')::uuid not in (v_panel_row.opened_by,v_panel_row.generated_by);
   if v_reviewer_count<v_panel_row.minimum_reviewers then raise exception 'Expert panel no longer has enough active independent verified reviewers'; end if;
  end loop;
  insert into gaia_intelligence.gaia_brain_knowledge_releases(release_candidate_id,report_id,report_version,release_channel,knowledge_payload,applicability_boundaries,excluded_conditions,uncertainty_statement,safety_class,farmer_guidance_eligible,released_by)
  values(p_release_id,v_row.report_id,v_row.report_version,v_row.release_channel,jsonb_build_object('report_id',v_row.report_id,'report_title',(select title from gaia_intelligence.synthesis_reports where id=v_row.report_id),'evidence',v_row.evidence_snapshot,'expert_reviews',v_row.expert_review_snapshot,'adjudication',v_row.adjudication_snapshot),v_row.applicability_boundaries,v_row.excluded_conditions,v_row.uncertainty_snapshot,v_row.safety_class,false,v_user)
  returning id into v_release;
  update gaia_intelligence.knowledge_release_candidates set status='approved',decided_by=v_user,decided_at=now(),decision_rationale=trim(p_rationale),updated_at=now() where id=p_release_id;
  insert into gaia_intelligence.knowledge_release_audit(release_candidate_id,actor_id,action,rationale,snapshot) values(p_release_id,v_user,'approved',trim(p_rationale),jsonb_build_object('knowledge_release_id',v_release,'farmer_guidance_eligible',false));
  return v_release;
 else
  update gaia_intelligence.knowledge_release_candidates set status='rejected',decided_by=v_user,decided_at=now(),decision_rationale=trim(p_rationale),updated_at=now() where id=p_release_id;
  insert into gaia_intelligence.knowledge_release_audit(release_candidate_id,actor_id,action,rationale) values(p_release_id,v_user,'rejected',trim(p_rationale));
  return null;
 end if;
end; $function$

revoke all on function public.gaia_research_admin_decide_knowledge_release(uuid,text,text) from public,anon;
grant execute on function public.gaia_research_admin_decide_knowledge_release(uuid,text,text) to authenticated;
