-- EUDR-1.5: independent evidence review and time-limited private retrieval.
drop function if exists public.register_eudr_evidence(uuid,uuid,uuid,text,text,bigint,text,text,text,text,text,timestamptz,jsonb);
create table if not exists public.eudr_evidence_reviewer_assignments (
 id uuid primary key default gen_random_uuid(),
 evidence_id uuid not null references public.eudr_evidence_records(id) on delete restrict,
 reviewer_id uuid not null references auth.users(id) on delete restrict,
 assigned_by uuid not null references auth.users(id) on delete restrict,
 assigned_at timestamptz not null default now(),
 revoked_at timestamptz null,
 revoke_reason text null,
 constraint eudr_reviewer_not_assigner check (reviewer_id <> assigned_by)
);
create unique index if not exists eudr_one_active_reviewer_per_evidence on public.eudr_evidence_reviewer_assignments(evidence_id) where revoked_at is null;
create index if not exists eudr_reviewer_assignments_reviewer_idx on public.eudr_evidence_reviewer_assignments(reviewer_id,evidence_id) where revoked_at is null;
alter table public.eudr_evidence_reviewer_assignments enable row level security;
revoke all on public.eudr_evidence_reviewer_assignments from anon,authenticated;
grant select on public.eudr_evidence_reviewer_assignments to authenticated;
create policy eudr_reviewer_assignment_read on public.eudr_evidence_reviewer_assignments for select to authenticated using(reviewer_id=(select auth.uid()) or public.is_admin());
create or replace function public.assign_eudr_evidence_reviewer(p_evidence_id uuid,p_reviewer_id uuid)
returns uuid language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_actor uuid:=auth.uid(); v_submitter uuid; v_assignment uuid;
begin
 if v_actor is null or not public.is_admin() then raise exception 'Administrator authorization required' using errcode='42501'; end if;
 select recorded_by into v_submitter from public.eudr_evidence_records where id=p_evidence_id;
 if v_submitter is null then raise exception 'Evidence not found' using errcode='P0002'; end if;
 if p_reviewer_id is null or p_reviewer_id=v_submitter then raise exception 'Reviewer must differ from submitter' using errcode='42501'; end if;
 if not exists(select 1 from auth.users where id=p_reviewer_id) then raise exception 'Reviewer account not found' using errcode='23503'; end if;
 update public.eudr_evidence_reviewer_assignments set revoked_at=now(),revoke_reason='Reassigned by administrator' where evidence_id=p_evidence_id and revoked_at is null;
 insert into public.eudr_evidence_reviewer_assignments(evidence_id,reviewer_id,assigned_by) values(p_evidence_id,p_reviewer_id,v_actor) returning id into v_assignment;
 insert into public.eudr_evidence_events(evidence_id,event_type,actor_id,reason,details) values(p_evidence_id,'review_started',v_actor,'Independent reviewer assigned',jsonb_build_object('reviewer_id',p_reviewer_id,'assignment_id',v_assignment));
 return v_assignment;
end; $$;
revoke all on function public.assign_eudr_evidence_reviewer(uuid,uuid) from public,anon;
grant execute on function public.assign_eudr_evidence_reviewer(uuid,uuid) to authenticated;
drop policy if exists eudr_evidence_events_submit on public.eudr_evidence_events;
revoke insert on public.eudr_evidence_events from authenticated;
drop policy if exists eudr_evidence_events_read on public.eudr_evidence_events;
create policy eudr_evidence_events_read on public.eudr_evidence_events for select to authenticated using (
 exists(select 1 from public.eudr_evidence_records e join public.farms f on f.id=e.farm_id where e.id=evidence_id and (f.user_id=(select auth.uid()) or public.is_admin()))
 or exists(select 1 from public.eudr_evidence_reviewer_assignments a where a.evidence_id=eudr_evidence_events.evidence_id and a.reviewer_id=(select auth.uid()) and a.revoked_at is null)
);
revoke insert on public.eudr_evidence_records from authenticated;
drop policy if exists eudr_evidence_records_insert on public.eudr_evidence_records;
