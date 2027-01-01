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
