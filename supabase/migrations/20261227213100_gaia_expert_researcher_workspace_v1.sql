-- GAIA Expert Researcher & Scientific Review Workspace v1
-- Private membership registry; authenticated access only through scoped RPCs.
-- No self-service credential verification and no automatic training export.

create table if not exists gaia_intelligence.researcher_memberships (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null,
  professional_role text not null check (professional_role in (
    'agronomist','plant_pathologist','soil_scientist','veterinarian',
    'aquaculture_specialist','climate_scientist','agricultural_economist',
    'field_reviewer','research_admin'
  )),
  domains text[] not null default '{}',
  credential_type text not null,
  credential_reference text not null,
  credential_issuer text,
  credential_evidence jsonb not null default '{}'::jsonb,
  credential_status text not null default 'pending'
    check (credential_status in ('pending','verified','rejected','expired')),
  verified_by uuid references auth.users(id) on delete set null,
  verified_at timestamptz,
  active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(auth_user_id),
  check (length(trim(display_name)) > 0),
  check (length(trim(credential_type)) > 0),
  check (length(trim(credential_reference)) > 0),
  check (cardinality(domains) > 0),
  check (domains <@ array['crop','pest','soil','livestock','aquaculture','agronomy','veterinary','climate','economics','farm_operations']::text[]),
  check ((credential_status = 'verified' and verified_by is not null and verified_at is not null) or credential_status <> 'verified'),
  check (not active or credential_status = 'verified')
);
create index if not exists gaia_researcher_membership_active_idx
  on gaia_intelligence.researcher_memberships(active, professional_role);

create table if not exists gaia_intelligence.researcher_workspace_audit (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  action text not null check (action in (
    'membership_submitted','membership_verified','membership_rejected',
    'task_assigned','task_claimed','review_decision'
  )),
  target_type text not null,
  target_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists gaia_researcher_workspace_audit_target_idx
  on gaia_intelligence.researcher_workspace_audit(target_type,target_id,created_at desc);

-- A worker-approved event becomes a human review task only if it is not privacy-restricted.
create or replace function gaia_intelligence.create_research_review_task()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public, gaia_intelligence
as $$
declare v_event public.gaia_agricultural_data_events%rowtype;
declare v_family text;
begin
  if new.queue_status = 'ready_for_expert_review'
     and old.queue_status is distinct from new.queue_status then
    select * into v_event
    from public.gaia_agricultural_data_events
    where id = new.event_id;
    if found and v_event.privacy_status in ('minimized','deidentified')
       and v_event.quality_status <> 'rejected'
       and v_event.duplicate_of_event_id is null then
      v_family := case
        when v_event.event_type in ('crop_scan','pest_scan') then 'diagnosis'
        when v_event.event_type = 'soil_scan' then 'soil_assessment'
        when v_event.event_type = 'livestock_scan' then 'veterinary_diagnosis'
        when v_event.event_type = 'aquaculture_scan' then 'aquatic_diagnosis'
        when v_event.event_type like '%chat_turn' then 'advice_review'
        when v_event.event_type = 'treatment_followup' then 'treatment_outcome'
        when v_event.event_type = 'harvest_observation' then 'yield_observation'
        else 'field_observation'
      end;
      insert into gaia_intelligence.dataset_review_tasks(
        queue_id,event_id,domain,task_family
      ) values (new.id,new.event_id,v_event.domain,v_family)
      on conflict (queue_id) do nothing;
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists gaia_create_research_review_task on gaia_intelligence.curation_queue;
create trigger gaia_create_research_review_task
after update of queue_status on gaia_intelligence.curation_queue
for each row execute function gaia_intelligence.create_research_review_task();

-- Reviewer self-registration: credentials are pending until independently verified by an admin.
create or replace function public.gaia_researcher_submit_membership(
  p_display_name text,
  p_professional_role text,
  p_domains text[],
  p_credential_type text,
  p_credential_reference text,
  p_credential_issuer text default null,
  p_credential_evidence jsonb default '{}'::jsonb
)
returns uuid language plpgsql security definer
set search_path = pg_catalog, public, gaia_intelligence, auth
as $$
declare v_id uuid; v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  if length(trim(coalesce(p_display_name,''))) < 2
     or length(trim(coalesce(p_credential_reference,''))) < 3
     or coalesce(cardinality(p_domains),0) = 0
     or jsonb_typeof(coalesce(p_credential_evidence,'{}'::jsonb)) <> 'object'
     or octet_length(coalesce(p_credential_evidence,'{}'::jsonb)::text) > 8192 then
    raise exception 'invalid researcher application';
  end if;
  insert into gaia_intelligence.researcher_memberships(
    auth_user_id,display_name,professional_role,domains,credential_type,
    credential_reference,credential_issuer,credential_evidence
  ) values (
    v_uid,trim(p_display_name),p_professional_role,p_domains,trim(p_credential_type),
    trim(p_credential_reference),nullif(trim(p_credential_issuer),''),p_credential_evidence
  )
  on conflict (auth_user_id) do update set
    display_name=excluded.display_name,
    professional_role=excluded.professional_role,
    domains=excluded.domains,
    credential_type=excluded.credential_type,
    credential_reference=excluded.credential_reference,
    credential_issuer=excluded.credential_issuer,
    credential_evidence=excluded.credential_evidence,
    credential_status='pending',verified_by=null,verified_at=null,active=false,updated_at=now()
  returning id into v_id;
  insert into gaia_intelligence.researcher_workspace_audit(actor_id,action,target_type,target_id)
  values(v_uid,'membership_submitted','researcher_membership',v_id);
  return v_id;
end;
$$;

-- Admins are independently verified research_admin members. This RPC never trusts user metadata.
create or replace function public.gaia_researcher_verify_membership(
  p_membership_id uuid,
  p_approve boolean,
  p_reason text
)
returns boolean language plpgsql security definer
set search_path = pg_catalog, public, gaia_intelligence, auth
as $$
declare v_uid uuid := auth.uid(); v_count integer;
begin
  if v_uid is null or length(trim(coalesce(p_reason,''))) < 5 then
    raise exception 'authenticated admin and decision reason required';
  end if;
  if not exists (
    select 1 from gaia_intelligence.researcher_memberships m
    where m.auth_user_id=v_uid and m.active=true and m.credential_status='verified'
      and m.professional_role='research_admin'
  ) then raise exception 'research admin access required'; end if;

  update gaia_intelligence.researcher_memberships
  set credential_status=case when p_approve then 'verified' else 'rejected' end,
      verified_by=v_uid,verified_at=case when p_approve then now() else null end,
      active=p_approve,updated_at=now()
  where id=p_membership_id and auth_user_id<>v_uid;
  get diagnostics v_count=row_count;
  if v_count=0 then return false; end if;
  insert into gaia_intelligence.researcher_workspace_audit(actor_id,action,target_type,target_id,details)
  values(v_uid,case when p_approve then 'membership_verified' else 'membership_rejected' end,
    'researcher_membership',p_membership_id,jsonb_build_object('reason',p_reason));
  return true;
end;
$$;

-- Reviewers can claim only unassigned tasks in their verified domains.
create or replace function public.gaia_researcher_claim_review_task(p_task_id uuid)
returns boolean language plpgsql security definer
set search_path = pg_catalog, public, gaia_intelligence, auth
as $$
declare v_uid uuid := auth.uid(); v_count integer; v_domain text;
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  select t.domain into v_domain from gaia_intelligence.dataset_review_tasks t where t.id=p_task_id;
  if v_domain is null then return false; end if;
  if not exists(select 1 from gaia_intelligence.researcher_memberships m
    where m.auth_user_id=v_uid and m.active and m.credential_status='verified'
      and v_domain=any(m.domains)
      and m.professional_role<>'research_admin') then
    raise exception 'verified domain reviewer access required';
  end if;
  update gaia_intelligence.dataset_review_tasks
  set assigned_reviewer=v_uid,assigned_at=now(),review_status='in_review',updated_at=now()
  where id=p_task_id and review_status='pending' and assigned_reviewer is null;
  get diagnostics v_count=row_count;
  if v_count=1 then
    insert into gaia_intelligence.researcher_workspace_audit(actor_id,action,target_type,target_id)
    values(v_uid,'task_claimed','dataset_review_task',p_task_id);
  end if;
  return v_count=1;
end;
$$;

create or replace function public.gaia_researcher_my_review_queue(
  p_status text default 'pending',
  p_limit integer default 25
)
returns table(
  task_id uuid,queue_id uuid,event_id uuid,domain text,task_family text,
  review_status text,quality_score numeric,quality_reasons jsonb,
  event_type text,event_payload jsonb,captured_at timestamptz,created_at timestamptz
)
language plpgsql security definer
set search_path = pg_catalog, public, gaia_intelligence, auth
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  if p_limit<1 or p_limit>100 then raise exception 'limit must be between 1 and 100'; end if;
  if not exists(select 1 from gaia_intelligence.researcher_memberships m
    where m.auth_user_id=v_uid and m.active and m.credential_status='verified') then
    raise exception 'verified researcher access required';
  end if;
  return query
  select t.id,t.queue_id,t.event_id,t.domain,t.task_family,t.review_status,
    q.quality_score,q.quality_reasons,e.event_type,
    e.payload - array['email','phone','nin','bvn','full_name','first_name','last_name','home_address','gps_lat','gps_lon','latitude','longitude','image_url','photo_url'],
    e.captured_at,t.created_at
  from gaia_intelligence.dataset_review_tasks t
  join gaia_intelligence.curation_queue q on q.id=t.queue_id
  join public.gaia_agricultural_data_events e on e.id=t.event_id
  join gaia_intelligence.researcher_memberships m on m.auth_user_id=v_uid
  where m.active and m.credential_status='verified'
    and t.domain=any(m.domains)
    and (t.assigned_reviewer=v_uid or (t.assigned_reviewer is null and t.review_status='pending'))
    and (p_status='all' or t.review_status=p_status)
    and e.privacy_status in ('minimized','deidentified')
  order by q.priority desc,t.created_at asc limit p_limit;
end;
$$;

create or replace function public.gaia_researcher_decide_review_task(
  p_task_id uuid,
  p_decision text,
  p_reason text,
  p_evidence jsonb default '{}'::jsonb
)
returns boolean language plpgsql security definer
set search_path = pg_catalog, public, gaia_intelligence, auth
as $$
declare v_uid uuid := auth.uid(); v_task gaia_intelligence.dataset_review_tasks%rowtype;
declare v_role text; v_actor_type text; v_queue_id uuid; v_event_id uuid; v_count integer;
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  if p_decision not in ('approve','reject','request_evidence')
     or length(trim(coalesce(p_reason,'')))<5
     or jsonb_typeof(coalesce(p_evidence,'{}'::jsonb))<>'object'
     or octet_length(coalesce(p_evidence,'{}'::jsonb)::text)>8192 then
    raise exception 'invalid review decision';
  end if;
  select * into v_task from gaia_intelligence.dataset_review_tasks where id=p_task_id for update;
  if not found or v_task.assigned_reviewer is distinct from v_uid or v_task.review_status<>'in_review' then
    raise exception 'task must be claimed by this reviewer';
  end if;
  select m.professional_role into v_role from gaia_intelligence.researcher_memberships m
  where m.auth_user_id=v_uid and m.active and m.credential_status='verified'
    and v_task.domain=any(m.domains);
  if v_role is null then raise exception 'verified reviewer domain access required'; end if;
  v_actor_type := case when v_role='field_reviewer' then 'field_reviewer' else 'expert' end;
  update gaia_intelligence.dataset_review_tasks
  set review_status=case p_decision when 'approve' then 'approved' when 'reject' then 'rejected' else 'needs_evidence' end,
      resolution_reason=trim(p_reason),resolution_evidence=p_evidence,
      resolved_by=v_uid,resolved_at=now(),updated_at=now()
  where id=p_task_id;
  insert into gaia_intelligence.dataset_review_decisions(review_task_id,actor_id,actor_type,decision,reason,evidence)
  values(p_task_id,v_uid,v_actor_type,p_decision,trim(p_reason),p_evidence);
  insert into gaia_intelligence.curation_decisions(queue_id,event_id,actor_type,actor_id,decision,reason,evidence)
  values(v_task.queue_id,v_task.event_id,v_actor_type,v_uid,
    case p_decision when 'approve' then 'ready_for_expert_review' when 'reject' then 'rejected' else 'needs_review' end,
    trim(p_reason),p_evidence);
  if p_decision='approve' then
    update public.gaia_agricultural_data_events set quality_status='accepted'
    where id=v_task.event_id and privacy_status in ('minimized','deidentified');
  elsif p_decision='reject' then
    update public.gaia_agricultural_data_events set quality_status='rejected'
    where id=v_task.event_id;
  end if;
  insert into gaia_intelligence.researcher_workspace_audit(actor_id,action,target_type,target_id,details)
  values(v_uid,'review_decision','dataset_review_task',p_task_id,
    jsonb_build_object('decision',p_decision,'reason',trim(p_reason)));
  return true;
end;
$$;

revoke all on schema gaia_intelligence from public,anon,authenticated;
revoke all on all tables in schema gaia_intelligence from public,anon,authenticated;
revoke all on function gaia_intelligence.create_research_review_task() from public,anon,authenticated;
revoke all on function public.gaia_researcher_submit_membership(text,text,text[],text,text,text,jsonb) from public,anon;
revoke all on function public.gaia_researcher_verify_membership(uuid,boolean,text) from public,anon;
revoke all on function public.gaia_researcher_claim_review_task(uuid) from public,anon;
revoke all on function public.gaia_researcher_my_review_queue(text,integer) from public,anon;
revoke all on function public.gaia_researcher_decide_review_task(uuid,text,text,jsonb) from public,anon;
grant usage on schema gaia_intelligence to service_role;
grant select,insert,update,delete on all tables in schema gaia_intelligence to service_role;
grant execute on function public.gaia_researcher_submit_membership(text,text,text[],text,text,text,jsonb) to authenticated;
grant execute on function public.gaia_researcher_verify_membership(uuid,boolean,text) to authenticated;
grant execute on function public.gaia_researcher_claim_review_task(uuid) to authenticated;
grant execute on function public.gaia_researcher_my_review_queue(text,integer) to authenticated;
grant execute on function public.gaia_researcher_decide_review_task(uuid,text,text,jsonb) to authenticated;
