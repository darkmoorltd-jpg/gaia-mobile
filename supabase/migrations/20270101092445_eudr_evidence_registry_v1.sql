-- EUDR-1.3: append-only evidence registry and private farm-scoped objects.
do $$
begin
 if not exists (select 1 from pg_constraint where conname='farm_plots_id_farm_id_eudr_unique' and conrelid='public.farm_plots'::regclass) then
  alter table public.farm_plots add constraint farm_plots_id_farm_id_eudr_unique unique(id,farm_id);
 end if;
end $$;

create table if not exists public.eudr_evidence_records (
 id uuid primary key default gen_random_uuid(),
 farm_id uuid not null references public.farms(id) on delete restrict,
 plot_id uuid null,
 batch_id uuid null references public.batches(id) on delete restrict,
 storage_bucket text not null default 'eudr-docs' check(storage_bucket='eudr-docs'),
 storage_path text not null unique,
 original_filename text not null check(length(original_filename) between 1 and 255),
 mime_type text not null check(mime_type='application/pdf'),
 byte_size bigint not null check(byte_size>0 and byte_size<=10485760),
 sha256_hex text not null check(sha256_hex ~ '^[0-9a-f]{64}$'),
 evidence_type text not null check(evidence_type in ('land_tenure','plot_geolocation','production_record','harvest_record','supply_chain_transaction','transport_record','customs_record','government_document','satellite_observation','independent_audit','other')),
 source_type text not null check(source_type in ('farmer_submitted','operator_submitted','official_government','satellite_derived','independently_verified','third_party_provider')),
 source_name text null,
 source_reference text null,
 collected_at timestamptz not null,
 recorded_by uuid not null references auth.users(id) on delete restrict,
 recorded_at timestamptz not null default now(),
 metadata jsonb not null default '{}'::jsonb check(jsonb_typeof(metadata)='object'),
 constraint eudr_plot_belongs_to_farm foreign key(plot_id,farm_id) references public.farm_plots(id,farm_id) on delete restrict
);
create index if not exists eudr_evidence_farm_recorded_idx on public.eudr_evidence_records(farm_id,recorded_at desc);
create index if not exists eudr_evidence_batch_idx on public.eudr_evidence_records(batch_id) where batch_id is not null;
create index if not exists eudr_evidence_plot_idx on public.eudr_evidence_records(plot_id) where plot_id is not null;

create table if not exists public.eudr_evidence_events (
 id uuid primary key default gen_random_uuid(),
 evidence_id uuid not null references public.eudr_evidence_records(id) on delete restrict,
 event_type text not null check(event_type in ('submitted','review_started','verified','rejected','superseded','accessed')),
 actor_id uuid not null references auth.users(id) on delete restrict,
 event_at timestamptz not null default now(),
 reason text null,
 details jsonb not null default '{}'::jsonb check(jsonb_typeof(details)='object')
);
create index if not exists eudr_evidence_events_history_idx on public.eudr_evidence_events(evidence_id,event_at desc,id);

alter table public.eudr_evidence_records enable row level security;
alter table public.eudr_evidence_events enable row level security;
drop policy if exists eudr_evidence_records_read on public.eudr_evidence_records;
create policy eudr_evidence_records_read on public.eudr_evidence_records for select to authenticated
using (exists(select 1 from public.farms f where f.id=farm_id and f.user_id=(select auth.uid())) or public.is_admin());
drop policy if exists eudr_evidence_records_insert on public.eudr_evidence_records;
create policy eudr_evidence_records_insert on public.eudr_evidence_records for insert to authenticated
with check(recorded_by=(select auth.uid()) and exists(select 1 from public.farms f where f.id=farm_id and f.user_id=(select auth.uid())));
drop policy if exists eudr_evidence_events_read on public.eudr_evidence_events;
create policy eudr_evidence_events_read on public.eudr_evidence_events for select to authenticated
using(exists(select 1 from public.eudr_evidence_records e join public.farms f on f.id=e.farm_id where e.id=evidence_id and (f.user_id=(select auth.uid()) or public.is_admin())));
drop policy if exists eudr_evidence_events_submit on public.eudr_evidence_events;
create policy eudr_evidence_events_submit on public.eudr_evidence_events for insert to authenticated
with check(actor_id=(select auth.uid()) and event_type='submitted' and exists(select 1 from public.eudr_evidence_records e join public.farms f on f.id=e.farm_id where e.id=evidence_id and f.user_id=(select auth.uid()) and e.recorded_by=(select auth.uid())));
revoke all on public.eudr_evidence_records from anon,authenticated;
grant select,insert on public.eudr_evidence_records to authenticated;
grant all on public.eudr_evidence_records to service_role;
revoke all on public.eudr_evidence_events from anon,authenticated;
grant select,insert on public.eudr_evidence_events to authenticated;
grant all on public.eudr_evidence_events to service_role;

create or replace function public.prevent_eudr_evidence_mutation() returns trigger language plpgsql as $$
begin raise exception 'EUDR evidence records and events are append-only'; end; $$;
drop trigger if exists eudr_evidence_records_immutable on public.eudr_evidence_records;
create trigger eudr_evidence_records_immutable before update or delete on public.eudr_evidence_records for each row execute function public.prevent_eudr_evidence_mutation();
drop trigger if exists eudr_evidence_events_immutable on public.eudr_evidence_events;
create trigger eudr_evidence_events_immutable before update or delete on public.eudr_evidence_events for each row execute function public.prevent_eudr_evidence_mutation();

update storage.buckets set public=false,file_size_limit=10485760,allowed_mime_types=array['application/pdf']::text[] where id='eudr-docs';
drop policy if exists eudr_evidence_read_owner_or_admin on storage.objects;
drop policy if exists eudr_evidence_insert_owner_or_admin on storage.objects;
drop policy if exists eudr_evidence_registry_read on storage.objects;
create policy eudr_evidence_registry_read on storage.objects for select to authenticated
using(bucket_id='eudr-docs' and (exists(select 1 from public.farms f where f.id::text=(storage.foldername(name))[1] and f.user_id=(select auth.uid())) or public.is_admin()));
drop policy if exists eudr_evidence_registry_insert on storage.objects;
create policy eudr_evidence_registry_insert on storage.objects for insert to authenticated
with check(bucket_id='eudr-docs' and (storage.foldername(name))[1] is not null and exists(select 1 from public.farms f where f.id::text=(storage.foldername(name))[1] and f.user_id=(select auth.uid())));
