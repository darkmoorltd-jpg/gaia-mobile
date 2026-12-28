-- UAIA Gate 3.1: owner-bound field cases, private evidence ledger and purpose-aware consent.
-- Additive migration. Does not alter legacy scan_sessions or scan_history.

create table if not exists public.gaia_field_cases (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  farm_id uuid not null references public.farmer_farms(id) on delete restrict,
  session_id uuid not null,
  status text not null default 'capturing'
    check (status in ('capturing','completed','failed','abandoned')),
  crop_context jsonb not null default '{}'::jsonb
    check (jsonb_typeof(crop_context) = 'object'),
  capture_consent_granted boolean not null default false,
  capture_consent_version text not null,
  capture_consent_at timestamptz,
  location_consent_granted boolean not null default false,
  location_consent_at timestamptz,
  location_lat double precision,
  location_lon double precision,
  location_accuracy_m numeric(10,2),
  location_captured_at timestamptz,
  research_training_eligible boolean not null default false,
  research_consent_version text,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (id, owner_user_id),
  unique (owner_user_id, session_id),
  check (capture_consent_granted = true),
  check (capture_consent_version <> ''),
  check (
    (location_lat is null and location_lon is null and location_accuracy_m is null and location_captured_at is null)
    or (
      location_consent_granted = true
      and location_lat between -90 and 90
      and location_lon between -180 and 180
      and (location_accuracy_m is null or location_accuracy_m >= 0)
      and location_captured_at is not null
    )
  ),
  check ((status = 'completed' and completed_at is not null) or status <> 'completed')
);

create index if not exists gaia_field_cases_owner_created_idx
  on public.gaia_field_cases(owner_user_id, created_at desc);
create index if not exists gaia_field_cases_farm_created_idx
  on public.gaia_field_cases(farm_id, created_at desc);

create table if not exists public.gaia_field_evidence (
  id uuid primary key,
  case_id uuid not null,
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  bucket_id text not null default 'gaia-field-evidence'
    check (bucket_id = 'gaia-field-evidence'),
  object_path text not null unique,
  modality text not null check (modality in ('photo','video_frame')),
  mime_type text not null check (mime_type in ('image/jpeg','image/png','image/webp')),
  byte_size bigint not null check (byte_size > 0 and byte_size <= 15728640),
  sha256_hex text check (sha256_hex is null or sha256_hex ~ '^[0-9a-f]{64}$'),
  captured_at timestamptz not null,
  frame_index integer check (frame_index is null or frame_index >= 0),
  quality jsonb not null default '{}'::jsonb check (jsonb_typeof(quality) = 'object'),
  latitude double precision,
  longitude double precision,
  accuracy_m numeric(10,2),
  location_captured_at timestamptz,
  created_at timestamptz not null default now(),
  constraint gaia_field_evidence_case_owner_fk
    foreign key (case_id, owner_user_id)
    references public.gaia_field_cases(id, owner_user_id) on delete cascade,
  constraint gaia_field_evidence_object_path_guard check (
    split_part(object_path, '/', 1) = owner_user_id::text
    and split_part(object_path, '/', 2) = case_id::text
    and split_part(object_path, '/', 3) <> ''
    and array_length(string_to_array(object_path, '/'), 1) = 3
  ),
  check (
    (latitude is null and longitude is null and accuracy_m is null and location_captured_at is null)
    or (
      latitude between -90 and 90 and longitude between -180 and 180
      and (accuracy_m is null or accuracy_m >= 0)
      and location_captured_at is not null
    )
  )
);
create index if not exists gaia_field_evidence_case_time_idx
  on public.gaia_field_evidence(case_id, captured_at);

create table if not exists public.gaia_specialist_observations (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null,
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  domain text not null check (domain in ('crop','weed','pest','soil')),
  specialist_id text not null check (
    (domain = 'crop' and specialist_id = 'CropID') or
    (domain = 'weed' and specialist_id = 'WeedID') or
    (domain = 'pest' and specialist_id = 'PestID') or
    (domain = 'soil' and specialist_id = 'SoilID')
  ),
  specialist_version text,
  status text not null check (status in (
    'identified','candidate','not_detected','insufficient_evidence',
    'needs_field_verification','failed'
  )),
  predictions jsonb not null default '[]'::jsonb
    check (jsonb_typeof(predictions) = 'array'),
  evidence_ids uuid[] not null,
  confirmation text not null check (confirmation in (
    'visual_observation','specialist_model_candidate','field_verified',
    'laboratory_confirmed','not_applicable'
  )),
  limitations jsonb not null default '[]'::jsonb
    check (jsonb_typeof(limitations) = 'array'),
  provider_metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(provider_metadata) = 'object'),
  observed_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint gaia_specialist_observation_case_owner_fk
    foreign key (case_id, owner_user_id)
    references public.gaia_field_cases(id, owner_user_id) on delete cascade,
  check (cardinality(evidence_ids) > 0)
);
create index if not exists gaia_specialist_observations_case_time_idx
  on public.gaia_specialist_observations(case_id, observed_at desc);

create or replace function public.gaia_guard_field_case_write()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_farm_owner uuid;
  v_image_research boolean := false;
  v_research_training boolean := false;
  v_consent_version text;
begin
  if tg_op = 'INSERT' then
    if v_uid is null or new.owner_user_id <> v_uid then
      raise exception 'Field case owner must be the authenticated user' using errcode='42501';
    end if;
    select farmer_user_id into v_farm_owner
      from public.farmer_farms where id = new.farm_id;
    if v_farm_owner is distinct from v_uid then
      raise exception 'Selected farm is not owned by the authenticated user' using errcode='42501';
    end if;
    if new.capture_consent_granted is not true or coalesce(new.capture_consent_version,'') = '' then
      raise exception 'Explicit field capture consent is required' using errcode='42501';
    end if;
    new.capture_consent_at := coalesce(new.capture_consent_at, now());
    if new.location_consent_granted is false then
      new.location_consent_at := null;
      new.location_lat := null;
      new.location_lon := null;
      new.location_accuracy_m := null;
      new.location_captured_at := null;
    elsif new.location_consent_at is null then
      new.location_consent_at := now();
    end if;
    select coalesce(image_research,false), coalesce(research_training,false), consent_version
      into v_image_research, v_research_training, v_consent_version
      from public.gaia_data_consent
      where user_id = v_uid and withdrawn_at is null
      order by updated_at desc limit 1;
    new.research_training_eligible := coalesce(v_image_research,false) and coalesce(v_research_training,false);
    new.research_consent_version := case
      when new.research_training_eligible then v_consent_version
      else null
    end;
    return new;
  end if;

  if new.owner_user_id is distinct from old.owner_user_id
     or new.farm_id is distinct from old.farm_id
     or new.session_id is distinct from old.session_id
     or new.capture_consent_granted is distinct from old.capture_consent_granted
     or new.capture_consent_version is distinct from old.capture_consent_version
     or new.capture_consent_at is distinct from old.capture_consent_at
     or new.location_consent_granted is distinct from old.location_consent_granted
     or new.location_consent_at is distinct from old.location_consent_at
     or new.location_lat is distinct from old.location_lat
     or new.location_lon is distinct from old.location_lon
     or new.location_accuracy_m is distinct from old.location_accuracy_m
     or new.location_captured_at is distinct from old.location_captured_at
     or new.research_training_eligible is distinct from old.research_training_eligible
     or new.research_consent_version is distinct from old.research_consent_version then
    raise exception 'Field case identity and consent snapshot are immutable' using errcode='42501';
  end if;
  if old.status <> 'capturing' or new.status not in ('completed','failed','abandoned') then
    raise exception 'Only a capturing field case may transition to a terminal status' using errcode='22023';
  end if;
  if new.status = 'completed' then new.completed_at := coalesce(new.completed_at, now());
  else new.completed_at := null; end if;
  return new;
end;
$$;
revoke all on function public.gaia_guard_field_case_write() from public, anon, authenticated;
drop trigger if exists gaia_field_case_write_guard on public.gaia_field_cases;
create trigger gaia_field_case_write_guard
before insert or update on public.gaia_field_cases
for each row execute function public.gaia_guard_field_case_write();

create or replace function public.gaia_guard_field_evidence_write()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_case public.gaia_field_cases%rowtype;
begin
  if tg_op = 'INSERT' then
    if auth.uid() is null or new.owner_user_id <> auth.uid() then
      raise exception 'Evidence owner must be the authenticated user' using errcode='42501';
    end if;
    select * into v_case from public.gaia_field_cases
      where id = new.case_id and owner_user_id = auth.uid();
    if not found or v_case.status <> 'capturing' then
      raise exception 'Evidence requires an active field case owned by the user' using errcode='42501';
    end if;
    if new.latitude is not null and not v_case.location_consent_granted then
      raise exception 'Location evidence requires location consent' using errcode='42501';
    end if;
    return new;
  end if;
  raise exception 'Evidence ledger entries are append-only; delete the case to exercise deletion rights'
    using errcode='42501';
end;
$$;
revoke all on function public.gaia_guard_field_evidence_write() from public, anon, authenticated;
drop trigger if exists gaia_field_evidence_write_guard on public.gaia_field_evidence;
create trigger gaia_field_evidence_write_guard
before insert or update on public.gaia_field_evidence
for each row execute function public.gaia_guard_field_evidence_write();

create or replace function public.gaia_guard_specialist_observation_write()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_count integer;
begin
  if tg_op <> 'INSERT' then
    raise exception 'Specialist observations are append-only' using errcode='42501';
  end if;
  if auth.uid() is null or new.owner_user_id <> auth.uid() then
    raise exception 'Observation owner must be the authenticated user' using errcode='42501';
  end if;
  select count(*) into v_count
    from public.gaia_field_evidence e
    where e.case_id = new.case_id
      and e.owner_user_id = new.owner_user_id
      and e.id = any(new.evidence_ids);
  if v_count <> cardinality(new.evidence_ids) then
    raise exception 'Every specialist observation must reference evidence in the same field case'
      using errcode='23514';
  end if;
  return new;
end;
$$;
revoke all on function public.gaia_guard_specialist_observation_write() from public, anon, authenticated;
drop trigger if exists gaia_specialist_observation_write_guard on public.gaia_specialist_observations;
create trigger gaia_specialist_observation_write_guard
before insert or update on public.gaia_specialist_observations
for each row execute function public.gaia_guard_specialist_observation_write();

alter table public.gaia_field_cases enable row level security;
alter table public.gaia_field_evidence enable row level security;
alter table public.gaia_specialist_observations enable row level security;

revoke all on public.gaia_field_cases from anon, authenticated;
revoke all on public.gaia_field_evidence from anon, authenticated;
revoke all on public.gaia_specialist_observations from anon, authenticated;
grant select, insert, update, delete on public.gaia_field_cases to authenticated;
grant select, insert, delete on public.gaia_field_evidence to authenticated;
grant select, insert on public.gaia_specialist_observations to authenticated;

drop policy if exists gaia_field_cases_owner_select on public.gaia_field_cases;
create policy gaia_field_cases_owner_select on public.gaia_field_cases
for select to authenticated using ((select auth.uid()) = owner_user_id);
drop policy if exists gaia_field_cases_owner_insert on public.gaia_field_cases;
create policy gaia_field_cases_owner_insert on public.gaia_field_cases
for insert to authenticated with check (
  (select auth.uid()) = owner_user_id
  and exists (select 1 from public.farmer_farms f
    where f.id = farm_id and f.farmer_user_id = (select auth.uid()))
  and capture_consent_granted = true
);
drop policy if exists gaia_field_cases_owner_update on public.gaia_field_cases;
create policy gaia_field_cases_owner_update on public.gaia_field_cases
for update to authenticated using (
  (select auth.uid()) = owner_user_id and status = 'capturing'
) with check ((select auth.uid()) = owner_user_id);
drop policy if exists gaia_field_cases_owner_delete on public.gaia_field_cases;
create policy gaia_field_cases_owner_delete on public.gaia_field_cases
for delete to authenticated using ((select auth.uid()) = owner_user_id);

drop policy if exists gaia_field_evidence_owner_select on public.gaia_field_evidence;
create policy gaia_field_evidence_owner_select on public.gaia_field_evidence
for select to authenticated using ((select auth.uid()) = owner_user_id);
drop policy if exists gaia_field_evidence_owner_insert on public.gaia_field_evidence;
create policy gaia_field_evidence_owner_insert on public.gaia_field_evidence
for insert to authenticated with check (
  (select auth.uid()) = owner_user_id
  and exists (select 1 from public.gaia_field_cases c
    where c.id = case_id and c.owner_user_id = (select auth.uid()) and c.status = 'capturing')
);
drop policy if exists gaia_field_evidence_owner_delete on public.gaia_field_evidence;
create policy gaia_field_evidence_owner_delete on public.gaia_field_evidence
for delete to authenticated using ((select auth.uid()) = owner_user_id);

drop policy if exists gaia_specialist_observations_owner_select on public.gaia_specialist_observations;
create policy gaia_specialist_observations_owner_select on public.gaia_specialist_observations
for select to authenticated using ((select auth.uid()) = owner_user_id);
drop policy if exists gaia_specialist_observations_owner_insert on public.gaia_specialist_observations;
create policy gaia_specialist_observations_owner_insert on public.gaia_specialist_observations
for insert to authenticated with check (
  (select auth.uid()) = owner_user_id
  and exists (select 1 from public.gaia_field_cases c
    where c.id = case_id and c.owner_user_id = (select auth.uid()))
);

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values (
  'gaia-field-evidence','gaia-field-evidence',false,15728640,
  array['image/jpeg','image/png','image/webp']::text[]
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists gaia_field_evidence_storage_insert on storage.objects;
create policy gaia_field_evidence_storage_insert on storage.objects
for insert to authenticated with check (
  bucket_id = 'gaia-field-evidence'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and exists (
    select 1 from public.gaia_field_cases c
    where c.id::text = (storage.foldername(name))[2]
      and c.owner_user_id = (select auth.uid())
      and c.status = 'capturing'
  )
);
drop policy if exists gaia_field_evidence_storage_select on storage.objects;
create policy gaia_field_evidence_storage_select on storage.objects
for select to authenticated using (
  bucket_id = 'gaia-field-evidence'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and exists (
    select 1 from public.gaia_field_evidence e
    where e.object_path = name and e.owner_user_id = (select auth.uid())
      and e.bucket_id = 'gaia-field-evidence'
  )
);
drop policy if exists gaia_field_evidence_storage_delete on storage.objects;
create policy gaia_field_evidence_storage_delete on storage.objects
for delete to authenticated using (
  bucket_id = 'gaia-field-evidence'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and exists (
    select 1 from public.gaia_field_cases c
    where c.id::text = (storage.foldername(name))[2]
      and c.owner_user_id = (select auth.uid())
  )
);

comment on table public.gaia_field_cases is
  'Owner-bound UAIA field sessions. Capture consent is mandatory; research eligibility is snapshotted independently from operational diagnosis.';
comment on table public.gaia_field_evidence is
  'Append-only private evidence ledger for photo and sampled video frames. Storage paths are private and owner/case scoped.';
comment on table public.gaia_specialist_observations is
  'Append-only specialist results restricted to verified field adapters and linked to same-case evidence.';
