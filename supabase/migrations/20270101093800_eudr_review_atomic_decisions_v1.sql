-- EUDR-1.6: transaction-safe reviewer assignment and final evidence decisions.
create unique index if not exists eudr_one_final_review_decision_per_evidence
 on public.eudr_evidence_events(evidence_id)
 where event_type in ('verified','rejected','superseded');
create or replace function public.assign_eudr_evidence_reviewer_service(p_evidence_id uuid,p_reviewer_id uuid,p_assigned_by uuid)
returns uuid language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_submitter uuid; v_assignment uuid;
 v_jwt_role text:=coalesce(nullif(current_setting('request.jwt.claim.role',true),''),
 nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'role','');
begin
 if v_jwt_role<>'service_role' then raise exception 'Trusted assignment service required' using errcode='42501'; end if;
 select recorded_by into v_submitter from public.eudr_evidence_records where id=p_evidence_id for update;
 if v_submitter is null then raise exception 'Evidence not found' using errcode='P0002'; end if;
 if p_reviewer_id is null or p_reviewer_id=v_submitter or p_assigned_by=v_submitter or p_reviewer_id=p_assigned_by then
  raise exception 'Submitter, reviewer and assigning administrator must be three distinct users' using errcode='42501';
 end if;
 if not exists(select 1 from auth.users where id=p_reviewer_id) or not exists(select 1 from auth.users where id=p_assigned_by) then
  raise exception 'Reviewer or administrator account not found' using errcode='23503';
 end if;
 if exists(select 1 from public.eudr_evidence_events where evidence_id=p_evidence_id and event_type in ('verified','rejected','superseded')) then
  raise exception 'Evidence already has a final decision' using errcode='23505';
 end if;
 update public.eudr_evidence_reviewer_assignments set revoked_at=now(),revoke_reason='Reassigned by administrator' where evidence_id=p_evidence_id and revoked_at is null;
 insert into public.eudr_evidence_reviewer_assignments(evidence_id,reviewer_id,assigned_by) values(p_evidence_id,p_reviewer_id,p_assigned_by) returning id into v_assignment;
 insert into public.eudr_evidence_events(evidence_id,event_type,actor_id,reason,details)
 values(p_evidence_id,'review_started',p_assigned_by,'Independent reviewer assigned',jsonb_build_object('reviewer_id',p_reviewer_id,'assignment_id',v_assignment));
 return v_assignment;
end; $$;
revoke all on function public.assign_eudr_evidence_reviewer_service(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.assign_eudr_evidence_reviewer_service(uuid,uuid,uuid) to service_role;
create or replace function public.record_eudr_evidence_review_service(
 p_evidence_id uuid,p_reviewer_id uuid,p_decision text,p_reason text,p_replacement_evidence_id uuid default null
) returns uuid language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_submitter uuid; v_assignment_id uuid; v_farm_id uuid; v_replacement_farm uuid; v_event_id uuid;
 v_jwt_role text:=coalesce(nullif(current_setting('request.jwt.claim.role',true),''),
 nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'role','');
begin
 if v_jwt_role<>'service_role' then raise exception 'Trusted review service required' using errcode='42501'; end if;
 if p_decision not in ('verified','rejected','superseded') or length(btrim(coalesce(p_reason,'')))<10 or length(btrim(p_reason))>2000 then
  raise exception 'Invalid decision or reason' using errcode='22023';
 end if;
 select recorded_by,farm_id into v_submitter,v_farm_id from public.eudr_evidence_records where id=p_evidence_id for update;
 if v_submitter is null then raise exception 'Evidence not found' using errcode='P0002'; end if;
 if p_reviewer_id is null or p_reviewer_id=v_submitter then raise exception 'Reviewer must differ from submitter' using errcode='42501'; end if;
 select id into v_assignment_id from public.eudr_evidence_reviewer_assignments
 where evidence_id=p_evidence_id and reviewer_id=p_reviewer_id and revoked_at is null
 order by assigned_at desc limit 1 for update;
 if v_assignment_id is null then raise exception 'Active reviewer assignment required' using errcode='42501'; end if;
 if exists(select 1 from public.eudr_evidence_events where evidence_id=p_evidence_id and event_type in ('verified','rejected','superseded')) then
  raise exception 'Evidence already has a final decision' using errcode='23505';
 end if;
 if p_decision='superseded' then
  if p_replacement_evidence_id is null or p_replacement_evidence_id=p_evidence_id then raise exception 'Replacement evidence required' using errcode='22023'; end if;
  select farm_id into v_replacement_farm from public.eudr_evidence_records where id=p_replacement_evidence_id;
  if v_replacement_farm is null or v_replacement_farm<>v_farm_id then raise exception 'Replacement evidence must belong to same farm' using errcode='22023'; end if;
 elsif p_replacement_evidence_id is not null then raise exception 'Replacement ID is only valid for superseded decisions' using errcode='22023'; end if;
 insert into public.eudr_evidence_events(evidence_id,event_type,actor_id,reason,details)
 values(p_evidence_id,p_decision,p_reviewer_id,btrim(p_reason),
  jsonb_build_object('assignment_id',v_assignment_id,'decision',p_decision) ||
  case when p_decision='superseded' then jsonb_build_object('replacement_evidence_id',p_replacement_evidence_id) else '{}'::jsonb end)
 returning id into v_event_id;
 return v_event_id;
end; $$;
revoke all on function public.record_eudr_evidence_review_service(uuid,uuid,text,text,uuid) from public,anon,authenticated;
grant execute on function public.record_eudr_evidence_review_service(uuid,uuid,text,text,uuid) to service_role;
