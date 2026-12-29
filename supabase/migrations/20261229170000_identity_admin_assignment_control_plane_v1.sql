-- GAIA Global Identity: platform-admin assignment control plane.
-- Authorization is derived from active public.user_roles super_admin state.
-- User metadata, client email checks, and service-role identity are not trusted.

create table if not exists public.identity_admin_assignment_events (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null,
  admin_user_id uuid not null references auth.users(id),
  country_code char(2) not null references public.countries(code),
  action text not null check (action in ('granted','revoked')),
  actor_user_id uuid not null references auth.users(id),
  reason_code text not null check (reason_code ~ '^[A-Z0-9_.-]{3,64}$'),
  notes text check (notes is null or length(notes) <= 2000),
  created_at timestamptz not null default now()
);
create index if not exists identity_admin_assignment_events_country_created_idx
  on public.identity_admin_assignment_events(country_code, created_at desc);
create index if not exists identity_admin_assignment_events_target_created_idx
  on public.identity_admin_assignment_events(admin_user_id, created_at desc);
alter table public.identity_admin_assignment_events enable row level security;
revoke all on public.identity_admin_assignment_events from anon, authenticated, service_role;

create or replace function public.reject_identity_admin_assignment_event_mutation()
returns trigger language plpgsql set search_path = pg_catalog
as $$
begin
  raise exception 'IDENTITY_ADMIN_ASSIGNMENT_AUDIT_IMMUTABLE' using errcode='42501';
end;
$$;
drop trigger if exists identity_admin_assignment_events_append_only on public.identity_admin_assignment_events;
create trigger identity_admin_assignment_events_append_only
before update or delete on public.identity_admin_assignment_events
for each row execute function public.reject_identity_admin_assignment_event_mutation();

create unique index if not exists identity_admin_assignments_one_active_country_admin
  on public.identity_onboarding_admin_assignments(admin_user_id, country_code)
  where active = true and revoked_at is null;

create or replace function public.identity_admin_grant_country_admin(
  p_admin_user_id uuid, p_country_code char(2), p_reason_code text, p_notes text default null
) returns jsonb language plpgsql security definer
set search_path = pg_catalog, public, auth
as $$
declare v_actor uuid := auth.uid(); v_assignment public.identity_onboarding_admin_assignments;
begin
  if v_actor is null then raise exception 'IDENTITY_PLATFORM_ADMIN_AUTH_REQUIRED' using errcode='42501'; end if;
  if not public.has_warehouse_role(array['super_admin']::text[]) then raise exception 'IDENTITY_PLATFORM_ADMIN_REQUIRED' using errcode='42501'; end if;
  if p_admin_user_id is null or p_country_code is null or p_country_code !~ '^[A-Z]{2}$' then raise exception 'IDENTITY_ADMIN_ASSIGNMENT_INPUT_INVALID' using errcode='22023'; end if;
  if p_admin_user_id = v_actor then raise exception 'IDENTITY_ADMIN_SELF_ASSIGNMENT_FORBIDDEN' using errcode='42501'; end if;
  if p_reason_code is null or p_reason_code !~ '^[A-Z0-9_.-]{3,64}$' then raise exception 'IDENTITY_ADMIN_ASSIGNMENT_REASON_REQUIRED' using errcode='22023'; end if;
  if p_notes is not null and length(p_notes) > 2000 then raise exception 'IDENTITY_ADMIN_ASSIGNMENT_NOTES_TOO_LONG' using errcode='22023'; end if;
  if not exists(select 1 from auth.users u where u.id=p_admin_user_id) then raise exception 'IDENTITY_ADMIN_TARGET_USER_NOT_FOUND' using errcode='P0002'; end if;
  if not exists(select 1 from public.countries c where c.code=p_country_code) then raise exception 'IDENTITY_ADMIN_COUNTRY_NOT_FOUND' using errcode='P0002'; end if;
  if exists(select 1 from public.identity_onboarding_admin_assignments a where a.admin_user_id=p_admin_user_id and a.country_code=p_country_code and a.active=true and a.revoked_at is null) then raise exception 'IDENTITY_ADMIN_ASSIGNMENT_ALREADY_ACTIVE' using errcode='23505'; end if;
  insert into public.identity_onboarding_admin_assignments(admin_user_id,country_code,active,assigned_by)
  values(p_admin_user_id,p_country_code,true,v_actor) returning * into v_assignment;
  insert into public.identity_admin_assignment_events(assignment_id,admin_user_id,country_code,action,actor_user_id,reason_code,notes)
  values(v_assignment.id,p_admin_user_id,p_country_code,'granted',v_actor,p_reason_code,p_notes);
  return jsonb_build_object('assignment_id',v_assignment.id,'admin_user_id',v_assignment.admin_user_id,'country_code',v_assignment.country_code,'active',true,'assigned_by',v_actor,'created_at',v_assignment.created_at);
end;
$$;

create or replace function public.identity_admin_revoke_country_admin(
  p_assignment_id uuid, p_reason_code text, p_notes text default null
) returns jsonb language plpgsql security definer
set search_path = pg_catalog, public, auth
as $$
declare v_actor uuid := auth.uid(); v_assignment public.identity_onboarding_admin_assignments;
begin
  if v_actor is null then raise exception 'IDENTITY_PLATFORM_ADMIN_AUTH_REQUIRED' using errcode='42501'; end if;
  if not public.has_warehouse_role(array['super_admin']::text[]) then raise exception 'IDENTITY_PLATFORM_ADMIN_REQUIRED' using errcode='42501'; end if;
  if p_assignment_id is null or p_reason_code is null or p_reason_code !~ '^[A-Z0-9_.-]{3,64}$' then raise exception 'IDENTITY_ADMIN_ASSIGNMENT_REASON_REQUIRED' using errcode='22023'; end if;
  if p_notes is not null and length(p_notes) > 2000 then raise exception 'IDENTITY_ADMIN_ASSIGNMENT_NOTES_TOO_LONG' using errcode='22023'; end if;
  select * into v_assignment from public.identity_onboarding_admin_assignments where id=p_assignment_id for update;
  if not found then raise exception 'IDENTITY_ADMIN_ASSIGNMENT_NOT_FOUND' using errcode='P0002'; end if;
  if v_assignment.active is not true or v_assignment.revoked_at is not null then raise exception 'IDENTITY_ADMIN_ASSIGNMENT_ALREADY_REVOKED' using errcode='23514'; end if;
  update public.identity_onboarding_admin_assignments set active=false,revoked_at=now() where id=p_assignment_id returning * into v_assignment;
  insert into public.identity_admin_assignment_events(assignment_id,admin_user_id,country_code,action,actor_user_id,reason_code,notes)
  values(v_assignment.id,v_assignment.admin_user_id,v_assignment.country_code,'revoked',v_actor,p_reason_code,p_notes);
  return jsonb_build_object('assignment_id',v_assignment.id,'admin_user_id',v_assignment.admin_user_id,'country_code',v_assignment.country_code,'active',false,'revoked_by',v_actor,'revoked_at',v_assignment.revoked_at);
end;
$$;

create or replace function public.identity_admin_list_assignments()
returns jsonb language plpgsql security definer set search_path = pg_catalog, public, auth
as $$
declare v_actor uuid := auth.uid();
begin
  if v_actor is null then raise exception 'IDENTITY_PLATFORM_ADMIN_AUTH_REQUIRED' using errcode='42501'; end if;
  if not public.has_warehouse_role(array['super_admin']::text[]) then raise exception 'IDENTITY_PLATFORM_ADMIN_REQUIRED' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'admin_user_id',a.admin_user_id,'country_code',a.country_code,'active',a.active,'assigned_by',a.assigned_by,'created_at',a.created_at,'revoked_at',a.revoked_at) order by a.created_at desc) from public.identity_onboarding_admin_assignments a),'[]'::jsonb);
end;
$$;

create or replace function public.identity_admin_assignment_history()
returns jsonb language plpgsql security definer set search_path = pg_catalog, public, auth
as $$
declare v_actor uuid := auth.uid();
begin
  if v_actor is null then raise exception 'IDENTITY_PLATFORM_ADMIN_AUTH_REQUIRED' using errcode='42501'; end if;
  if not public.has_warehouse_role(array['super_admin']::text[]) then raise exception 'IDENTITY_PLATFORM_ADMIN_REQUIRED' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'assignment_id',e.assignment_id,'admin_user_id',e.admin_user_id,'country_code',e.country_code,'action',e.action,'actor_user_id',e.actor_user_id,'reason_code',e.reason_code,'notes',e.notes,'created_at',e.created_at) order by e.created_at desc) from public.identity_admin_assignment_events e),'[]'::jsonb);
end;
$$;

revoke all on function public.identity_admin_grant_country_admin(uuid,char,text,text) from public,anon;
revoke all on function public.identity_admin_revoke_country_admin(uuid,text,text) from public,anon;
revoke all on function public.identity_admin_list_assignments() from public,anon;
revoke all on function public.identity_admin_assignment_history() from public,anon;
grant execute on function public.identity_admin_grant_country_admin(uuid,char,text,text) to authenticated;
grant execute on function public.identity_admin_revoke_country_admin(uuid,text,text) to authenticated;
grant execute on function public.identity_admin_list_assignments() to authenticated;
grant execute on function public.identity_admin_assignment_history() to authenticated;
