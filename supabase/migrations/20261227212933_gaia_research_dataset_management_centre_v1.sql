-- GAIA Research & Dataset Management Centre v1
-- Private research operations only. No client-facing grants and no automatic model training.

alter table gaia_intelligence.dataset_versions
  add column if not exists task_family text,
  add column if not exists schema_version text not null default '1',
  add column if not exists license_id text,
  add column if not exists split_strategy text not null default 'none',
  add column if not exists release_notes text,
  add column if not exists coverage_report jsonb not null default '{}'::jsonb,
  add column if not exists approved_at timestamptz,
  add column if not exists approved_by uuid references auth.users(id) on delete set null,
  add column if not exists retired_at timestamptz;

alter table gaia_intelligence.dataset_versions
  add constraint gaia_dataset_schema_version_nonempty
    check (length(trim(schema_version)) > 0),
  add constraint gaia_dataset_split_strategy_valid
    check (split_strategy in ('none','random','temporal','geographic','farm_group','stratified'));

create table if not exists gaia_intelligence.research_sources (
  id uuid primary key default gen_random_uuid(),
  source_key text not null unique,
  title text not null,
  publisher text,
  source_kind text not null check (source_kind in (
    'peer_reviewed_paper','government_standard','intergovernmental_guidance',
    'textbook','field_protocol','laboratory_report','dataset','other'
  )),
  canonical_url text,
  doi text,
  publication_date date,
  accessed_at timestamptz,
  license_id text,
  verification_status text not null default 'pending'
    check (verification_status in ('pending','verified','rejected','withdrawn')),
  verification_evidence jsonb not null default '{}'::jsonb,
  verified_by uuid references auth.users(id) on delete set null,
  verified_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (length(trim(source_key)) > 0),
  check (length(trim(title)) > 0),
  check (canonical_url is null or canonical_url ~ '^https?://'),
  check (doi is null or length(trim(doi)) > 0),
  check (
    (verification_status = 'verified' and verified_at is not null)
    or verification_status <> 'verified'
  )
);

create index if not exists gaia_research_sources_status_idx
  on gaia_intelligence.research_sources(verification_status, source_kind);

create table if not exists gaia_intelligence.dataset_version_sources (
  dataset_version_id uuid not null
    references gaia_intelligence.dataset_versions(id) on delete cascade,
  source_id uuid not null
    references gaia_intelligence.research_sources(id) on delete restrict,
  source_role text not null default 'evidence'
    check (source_role in ('evidence','label_guideline','protocol','benchmark','license')),
  notes text,
  created_at timestamptz not null default now(),
  primary key (dataset_version_id, source_id, source_role)
);

create table if not exists gaia_intelligence.dataset_review_tasks (
  id uuid primary key default gen_random_uuid(),
  queue_id uuid not null unique
    references gaia_intelligence.curation_queue(id) on delete restrict,
  event_id uuid not null
    references public.gaia_agricultural_data_events(id) on delete restrict,
  domain text not null,
  task_family text not null,
  review_status text not null default 'pending'
    check (review_status in (
      'pending','assigned','in_review','approved','rejected','needs_evidence','withdrawn'
    )),
  assigned_reviewer uuid references auth.users(id) on delete set null,
  assigned_at timestamptz,
  due_at timestamptz,
  resolution_reason text,
  resolution_evidence jsonb not null default '{}'::jsonb,
  resolved_by uuid references auth.users(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (review_status = 'approved' and resolved_at is not null and resolved_by is not null)
    or review_status <> 'approved'
  )
);

create index if not exists gaia_dataset_review_workload_idx
  on gaia_intelligence.dataset_review_tasks(review_status, domain, due_at);

create index if not exists gaia_dataset_review_assignee_idx
  on gaia_intelligence.dataset_review_tasks(assigned_reviewer, review_status, updated_at desc);

create table if not exists gaia_intelligence.dataset_review_decisions (
  id uuid primary key default gen_random_uuid(),
  review_task_id uuid not null
    references gaia_intelligence.dataset_review_tasks(id) on delete restrict,
  actor_id uuid references auth.users(id) on delete set null,
  actor_type text not null check (actor_type in ('expert','field_reviewer','research_admin')),
  decision text not null check (decision in (
    'approve','reject','request_evidence','withdraw_approval','reassign'
  )),
  reason text not null,
  evidence jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  check (length(trim(reason)) > 0)
);

create index if not exists gaia_dataset_review_decisions_task_idx
  on gaia_intelligence.dataset_review_decisions(review_task_id, created_at desc);

alter table gaia_intelligence.training_examples
  add column if not exists review_task_id uuid
    references gaia_intelligence.dataset_review_tasks(id) on delete restrict,
  add column if not exists label_rationale text,
  add column if not exists verified_by uuid references auth.users(id) on delete set null,
  add column if not exists verified_at timestamptz,
  add column if not exists content_sha256 text,
  add column if not exists exclusion_reason text;

create index if not exists gaia_training_examples_review_idx
  on gaia_intelligence.training_examples(review_task_id)
  where review_task_id is not null;

create index if not exists gaia_training_examples_hash_idx
  on gaia_intelligence.training_examples(dataset_version_id, content_sha256)
  where content_sha256 is not null;

create table if not exists gaia_intelligence.dataset_release_audit (
  id uuid primary key default gen_random_uuid(),
  dataset_version_id uuid not null
    references gaia_intelligence.dataset_versions(id) on delete restrict,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null check (action in ('created','submitted_for_review','approved','rejected','retired','reopened')),
  reason text,
  snapshot jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists gaia_dataset_release_audit_version_idx
  on gaia_intelligence.dataset_release_audit(dataset_version_id, created_at desc);

-- Only an explicitly approved human review task can support a verified training label.
create or replace function gaia_intelligence.enforce_verified_training_label()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, gaia_intelligence
as $$
declare
  v_task gaia_intelligence.dataset_review_tasks%rowtype;
begin
  if new.label_status in ('expert_verified','field_verified') then
    if new.review_task_id is null then
      raise exception 'verified training labels require an approved review task';
    end if;
    select * into v_task
    from gaia_intelligence.dataset_review_tasks
    where id = new.review_task_id
    for share;
    if not found
       or v_task.review_status <> 'approved'
       or v_task.event_id is distinct from new.source_event_id
       or v_task.domain is distinct from new.domain then
      raise exception 'training label does not match an approved review task';
    end if;
    if new.verified_at is null or new.verified_by is null then
      raise exception 'verified training labels require verifier identity and timestamp';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists gaia_enforce_verified_training_label
  on gaia_intelligence.training_examples;
create trigger gaia_enforce_verified_training_label
before insert or update of label_status, review_task_id, source_event_id, domain, verified_by, verified_at
on gaia_intelligence.training_examples
for each row execute function gaia_intelligence.enforce_verified_training_label();

-- Release approval is blocked unless the version contains human-verified examples.
create or replace function gaia_intelligence.validate_dataset_release()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, gaia_intelligence
as $$
declare
  v_verified_count bigint;
  v_total_count bigint;
begin
  if new.status = 'approved' and old.status is distinct from 'approved' then
    select count(*),
           count(*) filter (where label_status in ('expert_verified','field_verified'))
      into v_total_count, v_verified_count
    from gaia_intelligence.training_examples
    where dataset_version_id = new.id;

    if v_total_count = 0 or v_verified_count <> v_total_count then
      raise exception 'dataset release requires non-empty, fully human-verified examples';
    end if;
    new.approved_at := coalesce(new.approved_at, now());
    new.accepted_example_count := v_verified_count;
  end if;
  if new.status <> 'approved' then
    new.approved_at := null;
    new.approved_by := null;
  end if;
  return new;
end;
$$;

drop trigger if exists gaia_validate_dataset_release
  on gaia_intelligence.dataset_versions;
create trigger gaia_validate_dataset_release
before update of status on gaia_intelligence.dataset_versions
for each row execute function gaia_intelligence.validate_dataset_release();

-- Private research boundary: no direct access from mobile or anonymous clients.
revoke all on schema gaia_intelligence from public, anon, authenticated;
revoke all on all tables in schema gaia_intelligence from public, anon, authenticated;
revoke all on all sequences in schema gaia_intelligence from public, anon, authenticated;
revoke all on function gaia_intelligence.enforce_verified_training_label() from public, anon, authenticated;
revoke all on function gaia_intelligence.validate_dataset_release() from public, anon, authenticated;

grant usage on schema gaia_intelligence to service_role;
grant select, insert, update, delete on all tables in schema gaia_intelligence to service_role;
grant usage, select on all sequences in schema gaia_intelligence to service_role;
