-- Keep reviewer assignment behind the authenticated Edge Function's administrator check.
-- The database RPC is service-role-only and atomically writes assignment + audit event.
drop function if exists public.assign_eudr_evidence_reviewer(uuid,uuid);
create or replace function public.assign_eudr_evidence_reviewer_service(
 p_evidence_id uuid,p_reviewer_id uuid,p_assigned_by uuid
) returns uuid language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_submitter uuid; v_assignment uuid;
 v_jwt_role text:=coalesce(nullif(current_setting('request.jwt.claim.role',true),''),
 nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'role','');
begin
 if v_jwt_role<>'service_role' then raise exception 'Trusted assignment service required' using errcode='42501'; end if;
 select recorded_by into v_submitter from public.eudr_evidence_records where id=p_evidence_id;
 if v_submitter is null then raise exception 'Evidence not found' using errcode='P0002'; end if;
 if p_reviewer_id is null or p_reviewer_id=v_submitter then raise exception 'Reviewer must differ from submitter' using errcode='42501'; end if;
 if p_assigned_by is null or not exists(select 1 from auth.users where id=p_reviewer_id) then raise exception 'Reviewer account not found' using errcode='23503'; end if;
 update public.eudr_evidence_reviewer_assignments set revoked_at=now(),revoke_reason='Reassigned by administrator' where evidence_id=p_evidence_id and revoked_at is null;
 insert into public.eudr_evidence_reviewer_assignments(evidence_id,reviewer_id,assigned_by)
 values(p_evidence_id,p_reviewer_id,p_assigned_by) returning id into v_assignment;
 insert into public.eudr_evidence_events(evidence_id,event_type,actor_id,reason,details)
 values(p_evidence_id,'review_started',p_assigned_by,'Independent reviewer assigned',jsonb_build_object('reviewer_id',p_reviewer_id,'assignment_id',v_assignment));
 return v_assignment;
end; $$;
revoke all on function public.assign_eudr_evidence_reviewer_service(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.assign_eudr_evidence_reviewer_service(uuid,uuid,uuid) to service_role;
