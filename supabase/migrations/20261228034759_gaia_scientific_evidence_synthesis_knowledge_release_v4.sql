create table if not exists gaia_intelligence.knowledge_release_candidates (id uuid primary key default gen_random_uuid(),report_id uuid not null references gaia_intelligence.synthesis_reports(id) on delete restrict,report_version integer not null,created_by uuid not null references auth.users(id),status text not null default 'draft' check(status in ('draft','submitted','approved','rejected','retired')),release_channel text not null default 'gaia_brain_internal' check(release_channel in ('gaia_brain_internal','research_reference')),applicability_boundaries text not null check(length(trim(applicability_boundaries)) between 80 and 5000),excluded_conditions text not null check(length(trim(excluded_conditions)) between 40 and 3000),evidence_snapshot jsonb not null,expert_review_snapshot jsonb not null,adjudication_snapshot jsonb not null default '[]'::jsonb,uncertainty_snapshot text not null check(length(trim(uncertainty_snapshot)) between 40 and 3000),safety_class text not null check(safety_class in ('research_only','decision_support_candidate','restricted_high_impact')),farmer_guidance_eligible boolean not null default false check(farmer_guidance_eligible=false),submitted_at timestamptz,decided_by uuid references auth.users(id),decided_at timestamptz,decision_rationale text,created_at timestamptz not null default now(),updated_at timestamptz not null default now());
create index if not exists knowledge_release_candidates_status_idx on gaia_intelligence.knowledge_release_candidates(status,created_at desc);
create table if not exists gaia_intelligence.knowledge_release_audit (id uuid primary key default gen_random_uuid(),release_candidate_id uuid not null references gaia_intelligence.knowledge_release_candidates(id) on delete restrict,actor_id uuid not null references auth.users(id),action text not null check(action in ('created','submitted','approved','rejected','retired')),rationale text not null check(length(trim(rationale))>=20),snapshot jsonb not null default '{}'::jsonb,created_at timestamptz not null default now());
create table if not exists gaia_intelligence.gaia_brain_knowledge_releases (id uuid primary key default gen_random_uuid(),release_candidate_id uuid not null unique references gaia_intelligence.knowledge_release_candidates(id) on delete restrict,report_id uuid not null references gaia_intelligence.synthesis_reports(id) on delete restrict,report_version integer not null,release_channel text not null check(release_channel in ('gaia_brain_internal','research_reference')),knowledge_payload jsonb not null,applicability_boundaries text not null,excluded_conditions text not null,uncertainty_statement text not null,safety_class text not null,farmer_guidance_eligible boolean not null default false check(farmer_guidance_eligible=false),released_by uuid not null references auth.users(id),released_at timestamptz not null default now(),retired_at timestamptz);
create index if not exists gaia_brain_knowledge_releases_report_idx on gaia_intelligence.gaia_brain_knowledge_releases(report_id,report_version desc);
alter table gaia_intelligence.knowledge_release_candidates enable row level security;
alter table gaia_intelligence.knowledge_release_audit enable row level security;
alter table gaia_intelligence.gaia_brain_knowledge_releases enable row level security;
revoke all on gaia_intelligence.knowledge_release_candidates,gaia_intelligence.knowledge_release_audit,gaia_intelligence.gaia_brain_knowledge_releases from public,anon,authenticated;
grant select,insert,update on gaia_intelligence.knowledge_release_candidates,gaia_intelligence.knowledge_release_audit,gaia_intelligence.gaia_brain_knowledge_releases to service_role;
CREATE OR REPLACE FUNCTION public.gaia_research_admin_decide_knowledge_release(p_release_id uuid, p_decision text, p_rationale text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_user uuid:=auth.uid(); v_row record; v_release uuid; v_claim_count int; v_source_count int;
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
 select coalesce(jsonb_agg(jsonb_build_object('claim_id',c.id,'claim_text',c.claim_text,'source_id',s.id,'source_title',s.title,'publisher',s.publisher,'doi',s.doi,'evidence_role',rc.evidence_role,'interpretation',rc.interpretation,'domain',c.domain,'study_design',c.study_design,'sample_size',c.sample_size,'methods',c.methods_summary,'limitations',c.limitations) order by c.id),'[]'::jsonb)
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


CREATE OR REPLACE FUNCTION public.gaia_researcher_list_knowledge_release_candidates(p_limit integer DEFAULT 30)
 RETURNS TABLE(release_id uuid, report_id uuid, report_version integer, status text, release_channel text, safety_class text, farmer_guidance_eligible boolean, applicability_boundaries text, excluded_conditions text, uncertainty_snapshot text, evidence_snapshot jsonb, expert_review_snapshot jsonb, adjudication_snapshot jsonb, decision_rationale text, created_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_user uuid:=auth.uid();
begin
 if v_user is null or not exists(select 1 from gaia_intelligence.researcher_memberships where auth_user_id=v_user and active and credential_status='verified') then raise exception 'Verified researcher membership required'; end if;
 return query select k.id,k.report_id,k.report_version,k.status,k.release_channel,k.safety_class,k.farmer_guidance_eligible,k.applicability_boundaries,k.excluded_conditions,k.uncertainty_snapshot,k.evidence_snapshot,k.expert_review_snapshot,k.adjudication_snapshot,k.decision_rationale,k.created_at
 from gaia_intelligence.knowledge_release_candidates k
 where k.created_by=v_user or exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=v_user and m.active and m.credential_status='verified' and m.professional_role='research_admin')
 order by k.created_at desc limit greatest(1,least(coalesce(p_limit,30),60));
end; $function$


CREATE OR REPLACE FUNCTION public.gaia_researcher_submit_knowledge_release_candidate(p_release_id uuid, p_rationale text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_user uuid:=auth.uid(); v_row record;
begin
 if v_user is null or length(trim(coalesce(p_rationale,'')))<30 then raise exception 'Authentication and submission rationale of at least 30 characters required'; end if;
 if not exists(select 1 from gaia_intelligence.researcher_memberships where auth_user_id=v_user and active and credential_status='verified') then raise exception 'Verified researcher membership required'; end if;
 select * into v_row from gaia_intelligence.knowledge_release_candidates where id=p_release_id and created_by=v_user and status='draft' for update;
 if not found then raise exception 'Your draft release candidate was not found'; end if;
 if not exists(select 1 from gaia_intelligence.synthesis_reports r where r.id=v_row.report_id and r.status='published' and r.version=v_row.report_version) then raise exception 'Published report version changed or is no longer published'; end if;
 update gaia_intelligence.knowledge_release_candidates set status='submitted',submitted_at=now(),updated_at=now() where id=p_release_id;
 insert into gaia_intelligence.knowledge_release_audit(release_candidate_id,actor_id,action,rationale,snapshot) values(p_release_id,v_user,'submitted',trim(p_rationale),jsonb_build_object('report_version',v_row.report_version));
end; $function$

revoke all on function public.gaia_researcher_create_knowledge_release_candidate(uuid,text,text,text,text,text) from public,anon;
grant execute on function public.gaia_researcher_create_knowledge_release_candidate(uuid,text,text,text,text,text) to authenticated;
revoke all on function public.gaia_researcher_submit_knowledge_release_candidate(uuid,text) from public,anon;
grant execute on function public.gaia_researcher_submit_knowledge_release_candidate(uuid,text) to authenticated;
revoke all on function public.gaia_research_admin_decide_knowledge_release(uuid,text,text) from public,anon;
grant execute on function public.gaia_research_admin_decide_knowledge_release(uuid,text,text) to authenticated;
revoke all on function public.gaia_researcher_list_knowledge_release_candidates(integer) from public,anon;
grant execute on function public.gaia_researcher_list_knowledge_release_candidates(integer) to authenticated;
