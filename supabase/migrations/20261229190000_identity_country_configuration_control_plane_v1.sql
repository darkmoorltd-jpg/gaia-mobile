-- Country configuration control plane: immutable submissions, separated approval.
create table if not exists public.identity_country_configurations (
  id uuid primary key default gen_random_uuid(),
  country_code char(2) not null references public.countries(code),
  revision integer not null check (revision > 0),
  configuration jsonb not null check (jsonb_typeof(configuration) = 'object'),
  legal_evidence_reference text not null check (legal_evidence_reference ~ '^https://[^[:space:]]+$'),
  status text not null default 'submitted' check (status in ('submitted','approved','rejected')),
  submitted_by uuid not null references auth.users(id),
  submitted_at timestamptz not null default now(),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  review_reason_code text,
  review_notes text,
  unique(country_code, revision),
  check ((status='submitted' and reviewed_by is null and reviewed_at is null)
      or (status in ('approved','rejected') and reviewed_by is not null and reviewed_at is not null)),
  check (review_reason_code is null or review_reason_code ~ '^[A-Z0-9_.-]{3,64}$'),
  check (review_notes is null or length(review_notes)<=2000)
);
create index if not exists identity_country_config_country_revision_idx on public.identity_country_configurations(country_code,revision desc);
create index if not exists identity_country_config_status_idx on public.identity_country_configurations(status,submitted_at desc);
alter table public.identity_country_configurations enable row level security;
revoke all on public.identity_country_configurations from public,anon,authenticated,service_role;

create table if not exists public.identity_country_config_events (
  id uuid primary key default gen_random_uuid(),
  configuration_id uuid not null references public.identity_country_configurations(id),
  country_code char(2) not null references public.countries(code),
  revision integer not null,
  action text not null check(action in ('submitted','approved','rejected')),
  actor_user_id uuid not null references auth.users(id),
  reason_code text not null check(reason_code ~ '^[A-Z0-9_.-]{3,64}$'),
  notes text check(notes is null or length(notes)<=2000),
  created_at timestamptz not null default now()
);
create index if not exists identity_country_config_events_country_created_idx on public.identity_country_config_events(country_code,created_at desc);
alter table public.identity_country_config_events enable row level security;
revoke all on public.identity_country_config_events from public,anon,authenticated,service_role;

create or replace function public.reject_identity_country_config_mutation()
returns trigger language plpgsql set search_path=pg_catalog
as $$ begin raise exception 'IDENTITY_COUNTRY_CONFIG_IMMUTABLE' using errcode='42501'; end; $$;
drop trigger if exists identity_country_config_events_append_only on public.identity_country_config_events;
create trigger identity_country_config_events_append_only before update or delete on public.identity_country_config_events
for each row execute function public.reject_identity_country_config_mutation();

create or replace function public.reject_identity_country_config_revision_mutation()
returns trigger language plpgsql set search_path=pg_catalog
as $$
begin
  if tg_op='DELETE' then raise exception 'IDENTITY_COUNTRY_CONFIG_DELETE_FORBIDDEN' using errcode='42501'; end if;
  if new.id is distinct from old.id or new.country_code is distinct from old.country_code
    or new.revision is distinct from old.revision or new.configuration is distinct from old.configuration
    or new.legal_evidence_reference is distinct from old.legal_evidence_reference
    or new.submitted_by is distinct from old.submitted_by or new.submitted_at is distinct from old.submitted_at
    or old.status<>'submitted' or new.status not in ('approved','rejected')
    or new.reviewed_by is null or new.reviewed_at is null
    or old.reviewed_by is not null or old.reviewed_at is not null then
    raise exception 'IDENTITY_COUNTRY_CONFIG_REVISION_IMMUTABLE' using errcode='42501';
  end if;
  return new;
end;
$$;
drop trigger if exists identity_country_configurations_immutable on public.identity_country_configurations;
create trigger identity_country_configurations_immutable before update or delete on public.identity_country_configurations
for each row execute function public.reject_identity_country_config_revision_mutation();

create or replace function public.identity_country_config_submit(
  p_country_code char(2),p_configuration jsonb,p_legal_evidence_reference text,p_reason_code text,p_notes text default null
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth
as $$
declare v_actor uuid:=auth.uid(); v_revision integer; v_id uuid;
begin
  if v_actor is null then raise exception 'IDENTITY_COUNTRY_CONFIG_AUTH_REQUIRED' using errcode='42501'; end if;
  if p_country_code is null or p_country_code !~ '^[A-Z]{2}$' or not exists(select 1 from public.countries c where c.code=p_country_code) then
    raise exception 'IDENTITY_COUNTRY_CONFIG_COUNTRY_INVALID' using errcode='22023'; end if;
  if not public.has_warehouse_role(array['super_admin']::text[]) and not exists(
    select 1 from public.identity_onboarding_admin_assignments a where a.admin_user_id=v_actor and a.country_code=p_country_code and a.active and a.revoked_at is null
  ) then raise exception 'IDENTITY_COUNTRY_CONFIG_COUNTRY_ADMIN_REQUIRED' using errcode='42501'; end if;
  if p_configuration is null or jsonb_typeof(p_configuration)<>'object'
    or jsonb_typeof(p_configuration->'identity_types')<>'array' or jsonb_array_length(coalesce(p_configuration->'identity_types','[]'::jsonb))=0
    or jsonb_typeof(p_configuration->'document_types')<>'array' or jsonb_array_length(coalesce(p_configuration->'document_types','[]'::jsonb))=0
    or jsonb_typeof(p_configuration->'verification_methods')<>'array' or jsonb_array_length(coalesce(p_configuration->'verification_methods','[]'::jsonb))=0
    or jsonb_typeof(p_configuration->'manual_review_allowed')<>'boolean'
    or jsonb_typeof(p_configuration->'data_residency_required')<>'boolean' then
    raise exception 'IDENTITY_COUNTRY_CONFIG_SCHEMA_INVALID' using errcode='22023'; end if;
  if p_legal_evidence_reference is null or p_legal_evidence_reference !~ '^https://[^[:space:]]+$' then
    raise exception 'IDENTITY_COUNTRY_CONFIG_LEGAL_EVIDENCE_REQUIRED' using errcode='22023'; end if;
  if p_reason_code is null or p_reason_code !~ '^[A-Z0-9_.-]{3,64}$' or (p_notes is not null and length(p_notes)>2000) then
    raise exception 'IDENTITY_COUNTRY_CONFIG_REASON_INVALID' using errcode='22023'; end if;
  select coalesce(max(revision),0)+1 into v_revision from public.identity_country_configurations where country_code=p_country_code;
  insert into public.identity_country_configurations(country_code,revision,configuration,legal_evidence_reference,submitted_by)
  values(p_country_code,v_revision,p_configuration,p_legal_evidence_reference,v_actor) returning id into v_id;
  insert into public.identity_country_config_events(configuration_id,country_code,revision,action,actor_user_id,reason_code,notes)
  values(v_id,p_country_code,v_revision,'submitted',v_actor,p_reason_code,p_notes);
  return jsonb_build_object('id',v_id,'country_code',p_country_code,'revision',v_revision,'status','submitted','submitted_by',v_actor);
end;
$$;

create or replace function public.identity_country_config_review(
  p_configuration_id uuid,p_decision text,p_reason_code text,p_notes text default null
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth
as $$
declare v_actor uuid:=auth.uid(); v_config public.identity_country_configurations;
begin
  if v_actor is null then raise exception 'IDENTITY_COUNTRY_CONFIG_AUTH_REQUIRED' using errcode='42501'; end if;
  if not public.has_warehouse_role(array['super_admin']::text[]) then raise exception 'IDENTITY_COUNTRY_CONFIG_PLATFORM_REVIEWER_REQUIRED' using errcode='42501'; end if;
  if p_decision not in ('approved','rejected') or p_reason_code is null or p_reason_code !~ '^[A-Z0-9_.-]{3,64}$'
    or (p_notes is not null and length(p_notes)>2000) then raise exception 'IDENTITY_COUNTRY_CONFIG_REVIEW_INPUT_INVALID' using errcode='22023'; end if;
  select * into v_config from public.identity_country_configurations where id=p_configuration_id for update;
  if not found then raise exception 'IDENTITY_COUNTRY_CONFIG_NOT_FOUND' using errcode='P0002'; end if;
  if v_config.status<>'submitted' then raise exception 'IDENTITY_COUNTRY_CONFIG_ALREADY_REVIEWED' using errcode='23514'; end if;
  if v_config.submitted_by=v_actor then raise exception 'IDENTITY_COUNTRY_CONFIG_SELF_APPROVAL_FORBIDDEN' using errcode='42501'; end if;
  update public.identity_country_configurations set status=p_decision,reviewed_by=v_actor,reviewed_at=now(),
    review_reason_code=p_reason_code,review_notes=p_notes where id=p_configuration_id;
  insert into public.identity_country_config_events(configuration_id,country_code,revision,action,actor_user_id,reason_code,notes)
  values(p_configuration_id,v_config.country_code,v_config.revision,p_decision,v_actor,p_reason_code,p_notes);
  return jsonb_build_object('id',p_configuration_id,'country_code',v_config.country_code,'revision',v_config.revision,'status',p_decision,'reviewed_by',v_actor);
end;
$$;

create or replace function public.identity_country_config_list(p_country_code char(2) default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth
as $$
declare v_actor uuid:=auth.uid();
begin
  if v_actor is null then raise exception 'IDENTITY_COUNTRY_CONFIG_AUTH_REQUIRED' using errcode='42501'; end if;
  if not public.has_warehouse_role(array['super_admin']::text[]) and (p_country_code is null or not exists(
    select 1 from public.identity_onboarding_admin_assignments a where a.admin_user_id=v_actor and a.country_code=p_country_code and a.active and a.revoked_at is null
  )) then raise exception 'IDENTITY_COUNTRY_CONFIG_COUNTRY_ADMIN_REQUIRED' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id',c.id,'country_code',c.country_code,'revision',c.revision,'configuration',c.configuration,
    'legal_evidence_reference',c.legal_evidence_reference,'status',c.status,'submitted_by',c.submitted_by,
    'submitted_at',c.submitted_at,'reviewed_by',c.reviewed_by,'reviewed_at',c.reviewed_at,
    'review_reason_code',c.review_reason_code,'review_notes',c.review_notes
  ) order by c.country_code,c.revision desc) from public.identity_country_configurations c
    where (p_country_code is null or c.country_code=p_country_code)
    and (public.has_warehouse_role(array['super_admin']::text[]) or exists(
      select 1 from public.identity_onboarding_admin_assignments a where a.admin_user_id=v_actor and a.country_code=c.country_code and a.active and a.revoked_at is null
    ))),'[]'::jsonb);
end;
$$;
revoke all on function public.identity_country_config_submit(char,jsonb,text,text,text) from public,anon;
revoke all on function public.identity_country_config_review(uuid,text,text,text) from public,anon;
revoke all on function public.identity_country_config_list(char) from public,anon;
grant execute on function public.identity_country_config_submit(char,jsonb,text,text,text) to authenticated;
grant execute on function public.identity_country_config_review(uuid,text,text,text) to authenticated;
grant execute on function public.identity_country_config_list(char) to authenticated;
