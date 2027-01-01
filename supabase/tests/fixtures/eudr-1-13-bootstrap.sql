create role authenticated nologin;
create role anon nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users(id uuid primary key);
create table public.farms(id uuid primary key);
create table public.farm_plots(id uuid primary key);
create table public.eudr_shipments(id uuid primary key, owner_id uuid not null references auth.users(id));
create table public.eudr_shipment_dossier_archives(id uuid primary key);

create or replace function auth.uid()
returns uuid language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

-- Minimal risk and archive schema required by EUDR-1.13.1 migration contracts.
alter table public.eudr_shipment_dossier_archives
  add column owner_id uuid references auth.users(id),
  add column sha256_hex text,
  add column dossier_version integer,
  add column snapshot_sha256_hex text;
create table public.eudr_risk_assessments (
  id uuid primary key,
  owner_id uuid not null references auth.users(id),
  outstanding_information jsonb not null default '[]'::jsonb,
  risk_band text not null default 'indeterminate',
  legal_compliance_status text not null default 'not_assessed',
  source_dossier_version integer not null,
  source_snapshot_sha256 text not null
);
