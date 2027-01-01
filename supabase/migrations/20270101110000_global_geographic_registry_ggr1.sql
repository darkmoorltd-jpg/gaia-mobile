-- GAIA Global Geographic Registry (GGR) — canonical schema.
-- This migration creates the controlled data model only. It does not publish
-- imported geography or change registration runtime behaviour.

create schema if not exists gaia_geo;

create table if not exists gaia_geo.datasets (
  id uuid primary key default gen_random_uuid(),
  dataset_key text not null,
  version text not null,
  status text not null default 'draft'
    check (status in ('draft','validated','published','superseded','rejected')),
  source_release text,
  description text,
  manifest_sha256 text,
  created_at timestamptz not null default now(),
  validated_at timestamptz,
  published_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  unique (dataset_key, version)
);

create table if not exists gaia_geo.jurisdictions (
  id uuid primary key default gen_random_uuid(),
  dataset_id uuid not null references gaia_geo.datasets(id) on delete cascade,
  country_code char(2) not null,
  iso_alpha3 char(3) not null,
  display_name text not null,
  jurisdiction_class text,
  coverage_status text not null default 'not_assessed'
    check (coverage_status in ('not_assessed','metadata_available','partial','validated','unavailable','manual_only')),
  highest_available_level smallint check (highest_available_level between 0 and 10),
  notes text,
  unique (dataset_id, country_code),
  unique (dataset_id, iso_alpha3)
);

create table if not exists gaia_geo.sources (
  id uuid primary key default gen_random_uuid(),
  dataset_id uuid not null references gaia_geo.datasets(id) on delete cascade,
  source_key text not null,
  provider_name text not null,
  provider_release text,
  source_url text not null,
  source_reference text,
  license_name text,
  license_url text,
  attribution_text text,
  source_published_at timestamptz,
  retrieved_at timestamptz not null default now(),
  checksum_sha256 text,
  metadata jsonb not null default '{}'::jsonb,
  unique (dataset_id, source_key)
);

create table if not exists gaia_geo.admin_units (
  id uuid primary key default gen_random_uuid(),
  dataset_id uuid not null references gaia_geo.datasets(id) on delete cascade,
  jurisdiction_id uuid not null references gaia_geo.jurisdictions(id) on delete cascade,
  parent_id uuid,
  source_id uuid references gaia_geo.sources(id) on delete set null,
  source_unit_id text,
  unit_code text,
  level integer not null check (level between 0 and 10),
  level_label text not null,
  name text not null,
  name_normalized text not null,
  boundary_type text,
  boundary_year text,
  geometry_format text,
  geometry_storage_key text,
  geometry_sha256 text,
  source_attributes jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (dataset_id, jurisdiction_id, level, source_unit_id),
  constraint admin_units_parent_fk
    foreign key (parent_id) references gaia_geo.admin_units(id) on delete restrict
);

create index if not exists admin_units_parent_idx on gaia_geo.admin_units(parent_id);
create index if not exists admin_units_lookup_idx
  on gaia_geo.admin_units(dataset_id, jurisdiction_id, level, name_normalized);
create index if not exists jurisdictions_iso_idx
  on gaia_geo.jurisdictions(dataset_id, country_code);

-- Only service-role ingestion and controlled backend processes may write/read
-- this private schema. It is deliberately not exposed as a PostgREST schema.
revoke all on schema gaia_geo from public, anon, authenticated;
grant usage on schema gaia_geo to service_role;
grant select, insert, update, delete on all tables in schema gaia_geo to service_role;
alter default privileges in schema gaia_geo
  grant select, insert, update, delete on tables to service_role;

create or replace function gaia_geo.prevent_mutating_published_dataset()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  current_status text;
begin
  select d.status into current_status
  from gaia_geo.datasets d
  where d.id = coalesce(new.dataset_id, old.dataset_id);

  if current_status in ('published','superseded') then
    raise exception 'Published geographic dataset content is immutable; create a new version';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists admin_units_immutable_after_publish on gaia_geo.admin_units;
create trigger admin_units_immutable_after_publish
before update or delete on gaia_geo.admin_units
for each row execute function gaia_geo.prevent_mutating_published_dataset();

drop trigger if exists jurisdictions_immutable_after_publish on gaia_geo.jurisdictions;
create trigger jurisdictions_immutable_after_publish
before update or delete on gaia_geo.jurisdictions
for each row execute function gaia_geo.prevent_mutating_published_dataset();

drop trigger if exists sources_immutable_after_publish on gaia_geo.sources;
create trigger sources_immutable_after_publish
before update or delete on gaia_geo.sources
for each row execute function gaia_geo.prevent_mutating_published_dataset();

comment on schema gaia_geo is
  'Private, versioned geographic registry. Registration must only consume published datasets through a controlled backend interface.';
