create or replace function public.gaia_researcher_command_centre_snapshot()
returns jsonb language plpgsql security definer
set search_path=pg_catalog,public,gaia_intelligence,auth
as $$
declare
 v_uid uuid:=auth.uid();
 v_member gaia_intelligence.researcher_memberships%rowtype;
 v_cases jsonb:='[]'::jsonb;
 v_completed jsonb:='[]'::jsonb;
begin
 if v_uid is null then raise exception 'authentication required'; end if;
 select * into v_member from gaia_intelligence.researcher_memberships where auth_user_id=v_uid limit 1;
 if not found then return jsonb_build_object('membership',null,'cases','[]'::jsonb,'completed_tasks','[]'::jsonb,'is_verified',false); end if;
 if v_member.active and v_member.credential_status='verified' then
  select coalesce(jsonb_agg(case_json order by created_at desc),'[]'::jsonb) into v_cases
  from (
   select c.created_at,jsonb_build_object(
    'id',c.id,'review_task_id',c.review_task_id,'event_id',c.event_id,'domain',c.domain,'task_family',c.task_family,
    'status',c.status,'opening_reason',c.opening_reason,'minimum_independent_opinions',c.minimum_independent_opinions,
    'resolution',c.resolution,'resolution_rationale',c.resolution_rationale,'resolution_evidence',c.resolution_evidence,
    'opened_by',c.opened_by,'adjudicated_by',c.adjudicated_by,'adjudicated_at',c.adjudicated_at,
    'created_at',c.created_at,'updated_at',c.updated_at,
    'opinions',coalesce((select jsonb_agg(jsonb_build_object(
      'id',o.id,'reviewer_id',o.reviewer_id,'reviewer_name',coalesce(r.display_name,'Verified researcher'),
      'position',o.position,'finding',o.finding,'rationale',o.rationale,'evidence',o.evidence,
      'source_ids',o.source_ids,'submitted_at',o.submitted_at
    ) order by o.submitted_at) from gaia_intelligence.adjudication_opinions o
      left join gaia_intelligence.researcher_memberships r on r.auth_user_id=o.reviewer_id where o.case_id=c.id),'[]'::jsonb)
   ) case_json
   from gaia_intelligence.adjudication_cases c
   where c.domain=any(v_member.domains) and (v_member.professional_role='research_admin' or c.status<>'closed')
   order by c.created_at desc limit 50
  ) x;
  select coalesce(jsonb_agg(row_json order by resolved_at desc),'[]'::jsonb) into v_completed
  from (
   select jsonb_build_object(
    'task_id',t.id,'event_id',t.event_id,'domain',t.domain,'task_family',t.task_family,
    'review_status',t.review_status,'resolution_reason',t.resolution_reason,
    'resolved_at',t.resolved_at,'created_at',t.created_at,'quality_score',q.quality_score,
    'quality_reasons',q.quality_reasons,'event_type',e.event_type,'captured_at',e.captured_at
   ) as row_json,t.resolved_at
   from gaia_intelligence.dataset_review_tasks t
   join gaia_intelligence.curation_queue q on q.id=t.queue_id
   join public.gaia_agricultural_data_events e on e.id=t.event_id
   where t.resolved_by=v_uid and t.review_status in ('approved','rejected','needs_evidence')
     and e.privacy_status in ('minimized','deidentified')
   order by t.resolved_at desc limit 50
  ) completed;
 end if;
 return jsonb_build_object(
  'membership',jsonb_build_object('id',v_member.id,'display_name',v_member.display_name,
   'professional_role',v_member.professional_role,'domains',v_member.domains,'credential_type',v_member.credential_type,
   'credential_reference',v_member.credential_reference,'credential_issuer',v_member.credential_issuer,
   'credential_status',v_member.credential_status,'active',v_member.active,'created_at',v_member.created_at,'verified_at',v_member.verified_at),
  'is_verified',(v_member.active and v_member.credential_status='verified'),
  'cases',v_cases,'completed_tasks',v_completed
 );
end; $$;
revoke all on function public.gaia_researcher_command_centre_snapshot() from public,anon;
grant execute on function public.gaia_researcher_command_centre_snapshot() to authenticated;
