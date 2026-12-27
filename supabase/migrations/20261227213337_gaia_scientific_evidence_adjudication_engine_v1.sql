-- GAIA Scientific Evidence & Adjudication Engine v1
-- Preserve independent expert findings; final adjudication is separate from primary review.
create table if not exists gaia_intelligence.adjudication_cases (
  id uuid primary key default gen_random_uuid(),
  review_task_id uuid not null unique references gaia_intelligence.dataset_review_tasks(id) on delete restrict,
  event_id uuid not null references public.gaia_agricultural_data_events(id) on delete restrict,
  domain text not null, task_family text not null,
  status text not null default 'open' check (status in ('open','evidence_requested','ready_for_adjudication','resolved','closed')),
  opened_by uuid not null references auth.users(id) on delete restrict,
  opening_reason text not null check (length(trim(opening_reason)) >= 10),
  minimum_independent_opinions integer not null default 2 check (minimum_independent_opinions between 2 and 5),
  resolution text check (resolution in ('uphold_approval','uphold_rejection','request_more_evidence','inconclusive')),
  resolution_rationale text, adjudicated_by uuid references auth.users(id) on delete restrict,
  adjudicated_at timestamptz, resolution_evidence jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check ((status = 'resolved' and resolution is not null and resolution_rationale is not null and adjudicated_by is not null and adjudicated_at is not null) or status <> 'resolved')
);
create index if not exists gaia_adjudication_cases_status_idx on gaia_intelligence.adjudication_cases(status,domain,created_at);
create table if not exists gaia_intelligence.adjudication_opinions (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references gaia_intelligence.adjudication_cases(id) on delete restrict,
  reviewer_id uuid not null references auth.users(id) on delete restrict,
  position text not null check (position in ('support_approval','support_rejection','insufficient_evidence','alternative_finding')),
  finding text not null check (length(trim(finding)) >= 20),
  rationale text not null check (length(trim(rationale)) >= 20),
  evidence jsonb not null default '{}'::jsonb, source_ids uuid[] not null default '{}',
  conflict_declared boolean not null default false, conflict_details text,
  submitted_at timestamptz not null default now(), unique(case_id,reviewer_id),
  check (jsonb_typeof(evidence)='object' and octet_length(evidence::text)<=16384),
  check (not conflict_declared or length(trim(coalesce(conflict_details,'')))>=10)
);
create index if not exists gaia_adjudication_opinions_case_idx on gaia_intelligence.adjudication_opinions(case_id,submitted_at);
create table if not exists gaia_intelligence.adjudication_audit (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references gaia_intelligence.adjudication_cases(id) on delete restrict,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null check (action in ('case_opened','opinion_submitted','evidence_requested','case_resolved','case_closed')),
  details jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);
create index if not exists gaia_adjudication_audit_case_idx on gaia_intelligence.adjudication_audit(case_id,created_at desc);

create or replace function public.gaia_researcher_open_adjudication(p_review_task_id uuid,p_reason text,p_minimum_opinions integer default 2)
returns uuid language plpgsql security definer set search_path=pg_catalog,public,gaia_intelligence,auth as $$
declare v_uid uuid:=auth.uid(); v_task gaia_intelligence.dataset_review_tasks%rowtype; v_case_id uuid;
begin
 if v_uid is null then raise exception 'authentication required'; end if;
 if length(trim(coalesce(p_reason,'')))<10 or p_minimum_opinions not between 2 and 5 then raise exception 'valid reason and opinion threshold (2-5) required'; end if;
 select * into v_task from gaia_intelligence.dataset_review_tasks where id=p_review_task_id for update;
 if not found then raise exception 'review task not found'; end if;
 if v_task.review_status not in ('approved','rejected','needs_evidence') then raise exception 'only completed or evidence-escalated reviews can be adjudicated'; end if;
 if not exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=v_uid and m.active and m.credential_status='verified' and v_task.domain=any(m.domains)) then raise exception 'verified domain researcher access required'; end if;
 insert into gaia_intelligence.adjudication_cases(review_task_id,event_id,domain,task_family,opened_by,opening_reason,minimum_independent_opinions)
 values(v_task.id,v_task.event_id,v_task.domain,v_task.task_family,v_uid,trim(p_reason),p_minimum_opinions) returning id into v_case_id;
 insert into gaia_intelligence.adjudication_audit(case_id,actor_id,action,details) values(v_case_id,v_uid,'case_opened',jsonb_build_object('reason',trim(p_reason)));
 return v_case_id;
end; $$;

create or replace function public.gaia_researcher_submit_adjudication_opinion(
 p_case_id uuid,p_position text,p_finding text,p_rationale text,p_evidence jsonb default '{}'::jsonb,
 p_source_ids uuid[] default '{}',p_conflict_declared boolean default false,p_conflict_details text default null)
returns uuid language plpgsql security definer set search_path=pg_catalog,public,gaia_intelligence,auth as $$
declare v_uid uuid:=auth.uid(); v_case gaia_intelligence.adjudication_cases%rowtype; v_opinion_id uuid;
begin
 if v_uid is null then raise exception 'authentication required'; end if;
 if p_position not in ('support_approval','support_rejection','insufficient_evidence','alternative_finding')
 or length(trim(coalesce(p_finding,'')))<20 or length(trim(coalesce(p_rationale,'')))<20
 or jsonb_typeof(coalesce(p_evidence,'{}'::jsonb))<>'object' or octet_length(coalesce(p_evidence,'{}'::jsonb)::text)>16384
 or (coalesce(p_conflict_declared,false) and length(trim(coalesce(p_conflict_details,'')))<10) then raise exception 'invalid adjudication opinion'; end if;
 select * into v_case from gaia_intelligence.adjudication_cases where id=p_case_id for update;
 if not found or v_case.status not in ('open','evidence_requested') then raise exception 'adjudication case is not accepting opinions'; end if;
 if not exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=v_uid and m.active and m.credential_status='verified' and v_case.domain=any(m.domains) and m.professional_role<>'research_admin') then raise exception 'verified domain expert access required'; end if;
 if exists(select 1 from gaia_intelligence.dataset_review_decisions d where d.review_task_id=v_case.review_task_id and d.actor_id=v_uid)
 or exists(select 1 from gaia_intelligence.dataset_review_tasks t where t.id=v_case.review_task_id and (t.assigned_reviewer=v_uid or t.resolved_by=v_uid)) then raise exception 'prior participation in the primary review creates a conflict'; end if;
 if p_conflict_declared then raise exception 'conflicted reviewers cannot submit an adjudication opinion'; end if;
 insert into gaia_intelligence.adjudication_opinions(case_id,reviewer_id,position,finding,rationale,evidence,source_ids,conflict_declared,conflict_details)
 values(p_case_id,v_uid,p_position,trim(p_finding),trim(p_rationale),coalesce(p_evidence,'{}'::jsonb),coalesce(p_source_ids,'{}'::uuid[]),false,null) returning id into v_opinion_id;
 insert into gaia_intelligence.adjudication_audit(case_id,actor_id,action,details) values(p_case_id,v_uid,'opinion_submitted',jsonb_build_object('position',p_position,'opinion_id',v_opinion_id));
 if (select count(*) from gaia_intelligence.adjudication_opinions where case_id=p_case_id)>=v_case.minimum_independent_opinions then
 update gaia_intelligence.adjudication_cases set status='ready_for_adjudication',updated_at=now() where id=p_case_id and status in ('open','evidence_requested'); end if;
 return v_opinion_id;
end; $$;

create or replace function public.gaia_researcher_resolve_adjudication(p_case_id uuid,p_resolution text,p_rationale text,p_evidence jsonb default '{}'::jsonb)
returns boolean language plpgsql security definer set search_path=pg_catalog,public,gaia_intelligence,auth as $$
declare v_uid uuid:=auth.uid(); v_case gaia_intelligence.adjudication_cases%rowtype; v_opinions integer;
begin
 if v_uid is null then raise exception 'authentication required'; end if;
 if p_resolution not in ('uphold_approval','uphold_rejection','request_more_evidence','inconclusive')
 or length(trim(coalesce(p_rationale,'')))<20 or jsonb_typeof(coalesce(p_evidence,'{}'::jsonb))<>'object'
 or octet_length(coalesce(p_evidence,'{}'::jsonb)::text)>16384 then raise exception 'invalid adjudication resolution'; end if;
 select * into v_case from gaia_intelligence.adjudication_cases where id=p_case_id for update;
 if not found or v_case.status<>'ready_for_adjudication' then raise exception 'case has not reached its independent opinion threshold'; end if;
 select count(*) into v_opinions from gaia_intelligence.adjudication_opinions where case_id=p_case_id and conflict_declared=false;
 if v_opinions<v_case.minimum_independent_opinions then raise exception 'insufficient independent opinions'; end if;
 if not exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=v_uid and m.active and m.credential_status='verified' and m.professional_role='research_admin' and v_case.domain=any(m.domains)) then raise exception 'verified domain research administrator required'; end if;
 if v_uid=v_case.opened_by or exists(select 1 from gaia_intelligence.adjudication_opinions o where o.case_id=p_case_id and o.reviewer_id=v_uid)
 or exists(select 1 from gaia_intelligence.dataset_review_decisions d where d.review_task_id=v_case.review_task_id and d.actor_id=v_uid)
 or exists(select 1 from gaia_intelligence.dataset_review_tasks t where t.id=v_case.review_task_id and (t.assigned_reviewer=v_uid or t.resolved_by=v_uid)) then raise exception 'adjudicator must be independent of case opening, opinions, and primary review'; end if;
 update gaia_intelligence.adjudication_cases set
 status=case when p_resolution='request_more_evidence' then 'evidence_requested' else 'resolved' end,
 resolution=case when p_resolution='request_more_evidence' then null else p_resolution end,
 resolution_rationale=case when p_resolution='request_more_evidence' then null else trim(p_rationale) end,
 adjudicated_by=case when p_resolution='request_more_evidence' then null else v_uid end,
 adjudicated_at=case when p_resolution='request_more_evidence' then null else now() end,
 resolution_evidence=coalesce(p_evidence,'{}'::jsonb),updated_at=now() where id=p_case_id;
 if p_resolution in ('uphold_approval','uphold_rejection') then
 update gaia_intelligence.dataset_review_tasks set review_status=case when p_resolution='uphold_approval' then 'approved' else 'rejected' end,
 resolution_reason='Scientific adjudication: '||trim(p_rationale),resolution_evidence=coalesce(p_evidence,'{}'::jsonb),resolved_by=v_uid,resolved_at=now(),updated_at=now()
 where id=v_case.review_task_id;
 update public.gaia_agricultural_data_events set quality_status=case when p_resolution='uphold_approval' then 'accepted' else 'rejected' end
 where id=v_case.event_id and privacy_status in ('minimized','deidentified');
 end if;
 insert into gaia_intelligence.adjudication_audit(case_id,actor_id,action,details)
 values(p_case_id,v_uid,case when p_resolution='request_more_evidence' then 'evidence_requested' else 'case_resolved' end,
 jsonb_build_object('resolution',p_resolution,'rationale',trim(p_rationale),'opinion_count',v_opinions));
 return true;
end; $$;

revoke all on schema gaia_intelligence from public,anon,authenticated;
revoke all on all tables in schema gaia_intelligence from public,anon,authenticated;
revoke all on all sequences in schema gaia_intelligence from public,anon,authenticated;
revoke all on function public.gaia_researcher_open_adjudication(uuid,text,integer) from public,anon;
revoke all on function public.gaia_researcher_submit_adjudication_opinion(uuid,text,text,text,jsonb,uuid[],boolean,text) from public,anon;
revoke all on function public.gaia_researcher_resolve_adjudication(uuid,text,text,jsonb) from public,anon;
grant execute on function public.gaia_researcher_open_adjudication(uuid,text,integer) to authenticated;
grant execute on function public.gaia_researcher_submit_adjudication_opinion(uuid,text,text,text,jsonb,uuid[],boolean,text) to authenticated;
grant execute on function public.gaia_researcher_resolve_adjudication(uuid,text,text,jsonb) to authenticated;
