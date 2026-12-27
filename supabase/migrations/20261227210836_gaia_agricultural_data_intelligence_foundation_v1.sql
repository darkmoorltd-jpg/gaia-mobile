-- GAIA Agricultural Data Intelligence foundation.
-- Raw product telemetry is separate from curated training data.
-- No historical chat/scan records are backfilled into training data.

create table if not exists public.gaia_data_consent (
  user_id uuid primary key references auth.users(id) on delete cascade,
  service_analytics boolean not null default true,
  research_training boolean not null default false,
  voice_research boolean not null default false,
  image_research boolean not null default false,
  consent_version text not null,
  consented_at timestamptz,
  withdrawn_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint gaia_data_consent_version_nonempty check (length(trim(consent_version)) > 0),
  constraint gaia_data_consent_state_consistent check (
    (research_training = false and voice_research = false and image_research = false)
    or (research_training = true and consented_at is not null and withdrawn_at is null)
  )
);

create table if not exists public.gaia_agricultural_data_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null check (event_type in (
    'crop_scan','pest_scan','soil_scan','livestock_scan','aquaculture_scan',
    'agronomy_chat_turn','veterinary_chat_turn','aquaculture_chat_turn',
    'farm_observation','treatment_followup','harvest_observation','market_observation',
    'weather_observation'
  )),
  domain text not null check (domain in (
    'crop','pest','soil','livestock','aquaculture','agronomy','veterinary',
    'climate','economics','farm_operations'
  )),
  source_table text not null,
  source_record_id text,
  schema_version text not null default '1',
  payload jsonb not null default '{}'::jsonb,
  payload_sha256 text,
  consent_version text not null,
  captured_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  quality_status text not null default 'unreviewed'
    check (quality_status in ('unreviewed','accepted','rejected','needs_review')),
  privacy_status text not null default 'minimized'
    check (privacy_status in ('minimized','deidentified','restricted','deleted')),
  constraint gaia_event_payload_object check (jsonb_typeof(payload) = 'object'),
  constraint gaia_event_schema_nonempty check (length(trim(schema_version)) > 0),
  constraint gaia_event_consent_nonempty check (length(trim(consent_version)) > 0)
);

create index if not exists gaia_data_events_user_time_idx
  on public.gaia_agricultural_data_events(user_id, captured_at desc);
create index if not exists gaia_data_events_domain_type_idx
  on public.gaia_agricultural_data_events(domain, event_type, captured_at desc);
create index if not exists gaia_data_events_quality_idx
  on public.gaia_agricultural_data_events(quality_status, created_at);

alter table public.gaia_data_consent enable row level security;
alter table public.gaia_agricultural_data_events enable row level security;

drop policy if exists gaia_data_consent_select_own on public.gaia_data_consent;
create policy gaia_data_consent_select_own on public.gaia_data_consent
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists gaia_data_consent_insert_own on public.gaia_data_consent;
create policy gaia_data_consent_insert_own on public.gaia_data_consent
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists gaia_data_consent_update_own on public.gaia_data_consent;
create policy gaia_data_consent_update_own on public.gaia_data_consent
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists gaia_data_events_select_own on public.gaia_agricultural_data_events;
create policy gaia_data_events_select_own on public.gaia_agricultural_data_events
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists gaia_data_events_insert_with_consent on public.gaia_agricultural_data_events;
create policy gaia_data_events_insert_with_consent on public.gaia_agricultural_data_events
  for insert to authenticated with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.gaia_data_consent c
      where c.user_id = (select auth.uid())
        and c.research_training = true
        and c.consented_at is not null
        and c.withdrawn_at is null
        and c.consent_version = gaia_agricultural_data_events.consent_version
        and (
          (gaia_agricultural_data_events.event_type in ('crop_scan','pest_scan','soil_scan','livestock_scan','aquaculture_scan') and c.image_research = true)
          or
          (gaia_agricultural_data_events.event_type in ('agronomy_chat_turn','veterinary_chat_turn','aquaculture_chat_turn') and c.voice_research = true)
          or
          gaia_agricultural_data_events.event_type not in (
            'crop_scan','pest_scan','soil_scan','livestock_scan','aquaculture_scan',
            'agronomy_chat_turn','veterinary_chat_turn','aquaculture_chat_turn'
          )
        )
    )
  );

drop policy if exists gaia_data_events_delete_own on public.gaia_agricultural_data_events;
create policy gaia_data_events_delete_own on public.gaia_agricultural_data_events
  for delete to authenticated using ((select auth.uid()) = user_id);

revoke all on public.gaia_data_consent from anon;
revoke all on public.gaia_agricultural_data_events from anon;
grant select, insert, update on public.gaia_data_consent to authenticated;
grant select, insert, delete on public.gaia_agricultural_data_events to authenticated;

create schema if not exists gaia_intelligence;
revoke all on schema gaia_intelligence from public, anon, authenticated;

create table if not exists gaia_intelligence.dataset_versions (
  id uuid primary key default gen_random_uuid(),
  dataset_key text not null,
  version text not null,
  domain text not null,
  description text,
  source_event_count bigint not null default 0 check (source_event_count >= 0),
  accepted_example_count bigint not null default 0 check (accepted_example_count >= 0),
  quality_report jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  status text not null default 'draft' check (status in ('draft','review','approved','retired')),
  unique(dataset_key, version)
);

create table if not exists gaia_intelligence.training_examples (
  id uuid primary key default gen_random_uuid(),
  dataset_version_id uuid not null references gaia_intelligence.dataset_versions(id) on delete cascade,
  source_event_id uuid references public.gaia_agricultural_data_events(id) on delete set null,
  domain text not null,
  task text not null,
  input_payload jsonb not null,
  target_payload jsonb not null,
  label_status text not null default 'unverified'
    check (label_status in ('unverified','expert_verified','field_verified','rejected')),
  provenance jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique(dataset_version_id, source_event_id)
);

create index if not exists gaia_training_examples_dataset_idx
  on gaia_intelligence.training_examples(dataset_version_id, label_status);

revoke all on all tables in schema gaia_intelligence from public, anon, authenticated;
revoke all on all sequences in schema gaia_intelligence from public, anon, authenticated;
