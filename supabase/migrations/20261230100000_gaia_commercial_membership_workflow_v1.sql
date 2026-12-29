-- GAIA commercial jurisdiction membership request and country-admin review workflow v1
create table if not exists public.commercial_jurisdiction_membership_events (
  id uuid primary key default gen_random_uuid(),
  membership_id uuid not null references public.commercial_jurisdiction_memberships(id) on delete restrict,
  actor_user_id uuid not null references auth.users(id),
  action text not null check (action in ('requested','approved','rejected','resubmitted','suspended')),
  from_status text,
  to_status text not null,
  country_code text not null,
  membership_type text not null,
  notes text,
  created_at timestamptz not null default now()
);
create index if not exists commercial_membership_events_case_idx
  on public.commercial_jurisdiction_membership_events(membership_id, created_at desc);
alter table public.commercial_jurisdiction_membership_events enable row level security;
revoke all on public.commercial_jurisdiction_membership_events from anon, authenticated;

drop policy if exists commercial_membership_read_country_admin on public.commercial_jurisdiction_memberships;
create policy commercial_membership_read_country_admin
  on public.commercial_jurisdiction_memberships for select to authenticated
  using (exists (
    select 1 from public.identity_onboarding_admin_assignments a
    where a.admin_user_id = (select auth.uid())
      and upper(trim(a.country_code::text)) = upper(trim(commercial_jurisdiction_memberships.country_code))
      and a.active is true and a.revoked_at is null
  ));

create or replace function public.commercial_membership_request(
  p_country_code text,
  p_membership_type text default 'individual'
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_country text := upper(trim(coalesce(p_country_code,'')));
  v_type text := coalesce(p_membership_type,'individual');
  v_row public.commercial_jurisdiction_memberships;
  v_old_status text;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
  if v_country !~ '^[A-Z]{2}$' then raise exception 'INVALID_COUNTRY_CODE' using errcode='22023'; end if;
  if v_type not in ('individual','business','cooperative') then raise exception 'INVALID_MEMBERSHIP_TYPE' using errcode='22023'; end if;
  if not exists (select 1 from public.identity_jurisdiction_platform_registry r
    where r.country_code = v_country and r.platform_status = 'platform_ready') then
    raise exception 'JURISDICTION_NOT_PLATFORM_READY' using errcode='22023';
  end if;
  select status into v_old_status from public.commercial_jurisdiction_memberships
    where user_id=v_user and country_code=v_country and membership_type=v_type for update;
  if v_old_status = 'approved' then raise exception 'MEMBERSHIP_ALREADY_APPROVED' using errcode='23505'; end if;
  if v_old_status in ('pending','suspended') then raise exception 'MEMBERSHIP_REQUEST_ALREADY_OPEN' using errcode='23505'; end if;
  if v_old_status = 'rejected' then
    update public.commercial_jurisdiction_memberships
      set status='pending', requested_at=now(), reviewed_at=null, reviewed_by=null,
          review_notes=null, updated_at=now()
      where user_id=v_user and country_code=v_country and membership_type=v_type
      returning * into v_row;
  else
    insert into public.commercial_jurisdiction_memberships(user_id,country_code,membership_type)
      values(v_user,v_country,v_type) returning * into v_row;
  end if;
  insert into public.commercial_jurisdiction_membership_events(
    membership_id,actor_user_id,action,from_status,to_status,country_code,membership_type
  ) values(v_row.id,v_user,case when v_old_status='rejected' then 'resubmitted' else 'requested' end,
    v_old_status,'pending',v_country,v_type);
  return jsonb_build_object('membership_id',v_row.id,'country_code',v_country,
    'membership_type',v_type,'status','pending');
end;
$$;

create or replace function public.commercial_membership_admin_decide(
  p_membership_id uuid,
  p_decision text,
  p_notes text default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_row public.commercial_jurisdiction_memberships;
  v_next text := lower(trim(coalesce(p_decision,'')));
begin
  if v_actor is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
  if v_next not in ('approved','rejected') then raise exception 'INVALID_DECISION' using errcode='22023'; end if;
  if p_membership_id is null then raise exception 'MEMBERSHIP_ID_REQUIRED' using errcode='22023'; end if;
  if p_notes is not null and length(p_notes)>2000 then raise exception 'REVIEW_NOTES_TOO_LONG' using errcode='22023'; end if;
  select * into v_row from public.commercial_jurisdiction_memberships
    where id=p_membership_id for update;
  if not found then raise exception 'MEMBERSHIP_NOT_FOUND' using errcode='P0002'; end if;
  if v_row.user_id=v_actor then raise exception 'SELF_REVIEW_FORBIDDEN' using errcode='42501'; end if;
  if not exists (
    select 1 from public.identity_onboarding_admin_assignments a
    where a.admin_user_id=v_actor and upper(trim(a.country_code::text))=v_row.country_code
      and a.active is true and a.revoked_at is null
  ) and not public.has_warehouse_role(array['super_admin']::text[]) then
    raise exception 'COUNTRY_ADMIN_REQUIRED' using errcode='42501';
  end if;
  if v_row.status not in ('pending') then raise exception 'MEMBERSHIP_NOT_PENDING' using errcode='23514'; end if;
  update public.commercial_jurisdiction_memberships
    set status=v_next, reviewed_at=now(), reviewed_by=v_actor,
        review_notes=nullif(trim(coalesce(p_notes,'')),''), updated_at=now()
    where id=v_row.id returning * into v_row;
  insert into public.commercial_jurisdiction_membership_events(
    membership_id,actor_user_id,action,from_status,to_status,country_code,membership_type,notes
  ) values(v_row.id,v_actor,v_next,'pending',v_next,v_row.country_code,v_row.membership_type,p_notes);
  return jsonb_build_object('membership_id',v_row.id,'user_id',v_row.user_id,
    'country_code',v_row.country_code,'membership_type',v_row.membership_type,
    'status',v_row.status,'reviewed_by',v_actor,'reviewed_at',v_row.reviewed_at);
end;
$$;

revoke all on function public.commercial_membership_request(text,text) from public, anon;
revoke all on function public.commercial_membership_admin_decide(uuid,text,text) from public, anon;
grant execute on function public.commercial_membership_request(text,text) to authenticated;
grant execute on function public.commercial_membership_admin_decide(uuid,text,text) to authenticated;
