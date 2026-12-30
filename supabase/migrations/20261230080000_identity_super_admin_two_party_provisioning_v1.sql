-- Two-party, auditable provisioning for independent GAIA super-admins.
-- A requester cannot activate the target's privileges. The target must sign in
-- as themselves and explicitly attest independence before the role is granted.

create table if not exists public.identity_super_admin_provisioning_requests (
  id uuid primary key default gen_random_uuid(),
  target_user_id uuid not null references auth.users(id) on delete restrict,
  requested_by uuid not null references auth.users(id) on delete restrict,
  reason text not null check (length(btrim(reason)) >= 20),
  status text not null default 'pending'
    check (status in ('pending','accepted','rejected','revoked')),
  independence_attestation text,
  requested_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references auth.users(id) on delete restrict,
  unique (id, target_user_id)
);

create unique index if not exists identity_super_admin_one_pending_request_per_target
  on public.identity_super_admin_provisioning_requests(target_user_id)
  where status = 'pending';

create table if not exists public.identity_super_admin_provisioning_events (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.identity_super_admin_provisioning_requests(id) on delete restrict,
  actor_user_id uuid not null references auth.users(id) on delete restrict,
  target_user_id uuid not null references auth.users(id) on delete restrict,
  event_type text not null check (event_type in ('requested','accepted','rejected')),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.identity_super_admin_provisioning_requests enable row level security;
alter table public.identity_super_admin_provisioning_events enable row level security;
revoke all on public.identity_super_admin_provisioning_requests from anon, authenticated;
revoke all on public.identity_super_admin_provisioning_events from anon, authenticated;

create or replace function public.identity_super_admin_request_provisioning(p_email text, p_reason text)
returns uuid language plpgsql security definer
set search_path = pg_catalog, public, auth as $$
declare v_actor uuid := auth.uid(); v_target uuid; v_request uuid;
begin
  if v_actor is null or not public.is_super_admin() then
    raise exception 'SUPER_ADMIN_REQUIRED' using errcode = '42501';
  end if;
  if p_email is null or length(btrim(p_email)) < 6 then raise exception 'VALID_TARGET_EMAIL_REQUIRED'; end if;
  if p_reason is null or length(btrim(p_reason)) < 20 then raise exception 'PROVISIONING_REASON_MINIMUM_20_CHARACTERS_REQUIRED'; end if;
  select u.id into v_target from auth.users u
   where lower(u.email)=lower(btrim(p_email)) and u.email_confirmed_at is not null;
  if v_target is null then raise exception 'TARGET_ACCOUNT_NOT_FOUND_OR_EMAIL_UNCONFIRMED'; end if;
  if v_target=v_actor then raise exception 'CANNOT_PROVISION_SELF'; end if;
  if exists (select 1 from public.user_roles r where r.user_id=v_target and r.role='super_admin'
      and r.is_active=true and (r.expires_at is null or r.expires_at>now())) then
    raise exception 'TARGET_ALREADY_HAS_ACTIVE_SUPER_ADMIN';
  end if;
  insert into public.identity_super_admin_provisioning_requests(target_user_id,requested_by,reason)
   values(v_target,v_actor,btrim(p_reason)) returning id into v_request;
  insert into public.identity_super_admin_provisioning_events(request_id,actor_user_id,target_user_id,event_type,details)
   values(v_request,v_actor,v_target,'requested',jsonb_build_object('reason',btrim(p_reason)));
  return v_request;
end; $$;

create or replace function public.identity_super_admin_accept_provisioning(p_request_id uuid,p_independence_attestation text)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, public, auth as $$
declare v_actor uuid := auth.uid(); v_req public.identity_super_admin_provisioning_requests%rowtype;
begin
  if v_actor is null then raise exception 'AUTHENTICATION_REQUIRED' using errcode='42501'; end if;
  if p_independence_attestation is null or length(btrim(p_independence_attestation))<40 then
    raise exception 'INDEPENDENCE_ATTESTATION_REQUIRED';
  end if;
  select * into v_req from public.identity_super_admin_provisioning_requests where id=p_request_id for update;
  if not found or v_req.status<>'pending' then raise exception 'PENDING_PROVISIONING_REQUEST_NOT_FOUND'; end if;
  if v_req.target_user_id<>v_actor then raise exception 'ONLY_NAMED_TARGET_MAY_ACCEPT' using errcode='42501'; end if;
  if v_req.requested_by=v_actor then raise exception 'REQUESTER_CANNOT_ACCEPT_OWN_REQUEST' using errcode='42501'; end if;
  if not exists(select 1 from auth.users u where u.id=v_actor and u.email_confirmed_at is not null) then
    raise exception 'CONFIRMED_ACCOUNT_REQUIRED';
  end if;
  insert into public.user_roles(user_id,role,granted_by,granted_at,expires_at,is_active,notes)
   values(v_actor,'super_admin',v_req.requested_by,now(),null,true,'Independent GAIA super-admin; accepted request '||v_req.id::text)
   on conflict(user_id,role) do update set is_active=true,granted_by=excluded.granted_by,granted_at=now(),expires_at=null,notes=excluded.notes;
  update public.identity_super_admin_provisioning_requests set status='accepted',
   independence_attestation=btrim(p_independence_attestation),decided_at=now(),decided_by=v_actor where id=v_req.id;
  insert into public.identity_super_admin_provisioning_events(request_id,actor_user_id,target_user_id,event_type,details)
   values(v_req.id,v_actor,v_actor,'accepted',jsonb_build_object('requested_by',v_req.requested_by,
    'independence_attestation',btrim(p_independence_attestation),'role_granted','super_admin'));
  return jsonb_build_object('ok',true,'status','accepted','role','super_admin','user_id',v_actor);
end; $$;

create or replace function public.identity_super_admin_reject_provisioning(p_request_id uuid,p_reason text)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, public, auth as $$
declare v_actor uuid := auth.uid(); v_req public.identity_super_admin_provisioning_requests%rowtype;
begin
  if v_actor is null then raise exception 'AUTHENTICATION_REQUIRED' using errcode='42501'; end if;
  select * into v_req from public.identity_super_admin_provisioning_requests where id=p_request_id for update;
  if not found or v_req.status<>'pending' then raise exception 'PENDING_PROVISIONING_REQUEST_NOT_FOUND'; end if;
  if v_req.target_user_id<>v_actor then raise exception 'ONLY_NAMED_TARGET_MAY_REJECT' using errcode='42501'; end if;
  if p_reason is null or length(btrim(p_reason))<10 then raise exception 'REJECTION_REASON_REQUIRED'; end if;
  update public.identity_super_admin_provisioning_requests set status='rejected',decided_at=now(),decided_by=v_actor where id=v_req.id;
  insert into public.identity_super_admin_provisioning_events(request_id,actor_user_id,target_user_id,event_type,details)
   values(v_req.id,v_actor,v_actor,'rejected',jsonb_build_object('reason',btrim(p_reason)));
  return jsonb_build_object('ok',true,'status','rejected');
end; $$;

revoke all on function public.identity_super_admin_request_provisioning(text,text) from public,anon;
revoke all on function public.identity_super_admin_accept_provisioning(uuid,text) from public,anon;
revoke all on function public.identity_super_admin_reject_provisioning(uuid,text) from public,anon;
grant execute on function public.identity_super_admin_request_provisioning(text,text) to authenticated;
grant execute on function public.identity_super_admin_accept_provisioning(uuid,text) to authenticated;
grant execute on function public.identity_super_admin_reject_provisioning(uuid,text) to authenticated;
