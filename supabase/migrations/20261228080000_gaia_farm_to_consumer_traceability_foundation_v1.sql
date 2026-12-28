-- GAIA Farm-to-Market-to-Consumer Traceability Foundation
-- Additive migration: preserves existing batches, marketplace, warehouse, driver and export tables.
create extension if not exists pgcrypto;

create table if not exists public.gaia_supply_chain_partners (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  partner_type text not null check (partner_type in ('farmer_group','aggregator','warehouse_operator','transporter','driver','processor','quality_inspector','exporter','importer','wholesaler','retailer','market','food_service','certification_body')),
  legal_name text not null,
  registration_number text,
  country_code char(2) not null default 'NG',
  state text, lga text, contact_email text, contact_phone text,
  verification_status text not null default 'pending' check (verification_status in ('pending','under_review','verified','rejected','suspended')),
  verification_evidence jsonb not null default '[]'::jsonb,
  verified_by uuid references auth.users(id) on delete set null,
  verified_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists gaia_scp_user_idx on public.gaia_supply_chain_partners(user_id);
create index if not exists gaia_scp_type_status_idx on public.gaia_supply_chain_partners(partner_type, verification_status);

create table if not exists public.gaia_supply_chain_locations (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid references public.gaia_supply_chain_partners(id) on delete restrict,
  location_type text not null check (location_type in ('farm','collection_point','aggregation_centre','warehouse','processing_facility','market','retail_store','port','border_post','consumer_delivery_point')),
  name text not null, address text, country_code char(2) not null default 'NG', state text, lga text,
  latitude double precision, longitude double precision, boundary_geojson jsonb, external_location_id text,
  is_active boolean not null default true, created_at timestamptz not null default now(),
  check (latitude is null or latitude between -90 and 90),
  check (longitude is null or longitude between -180 and 180)
);
create index if not exists gaia_scl_partner_idx on public.gaia_supply_chain_locations(partner_id);
create index if not exists gaia_scl_type_idx on public.gaia_supply_chain_locations(location_type);

create table if not exists public.gaia_supply_chain_events (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.batches(id) on delete restrict,
  event_type text not null check (event_type in ('harvested','collected','weighed','graded','sampled','tested','quality_released','aggregated','split','transformed','packed','stored','storage_inspected','dispatched','in_transit','temperature_excursion','received','ownership_transferred','listed_for_sale','order_placed','payment_confirmed','picked','retail_received','sold_to_consumer','delivered_to_consumer','returned','recalled','disposed','export_order_created','container_loaded','container_sealed','port_gate_in','customs_cleared','vessel_departed','vessel_arrived','import_cleared','export_delivered','corrected')),
  actor_id uuid not null references auth.users(id) on delete restrict,
  partner_id uuid references public.gaia_supply_chain_partners(id) on delete restrict,
  location_id uuid references public.gaia_supply_chain_locations(id) on delete restrict,
  occurred_at timestamptz not null, recorded_at timestamptz not null default now(),
  quantity_kg numeric(18,3) check (quantity_kg is null or quantity_kg >= 0),
  temperature_c numeric(8,3), humidity_pct numeric(6,3) check (humidity_pct is null or humidity_pct between 0 and 100),
  source_system text not null default 'gaia-mobile', source_record_id text, idempotency_key text,
  public_visible boolean not null default false,
  evidence_summary jsonb not null default '[]'::jsonb, metadata jsonb not null default '{}'::jsonb,
  event_hash text not null, created_at timestamptz not null default now(),
  unique (actor_id, idempotency_key)
);
create index if not exists gaia_sce_batch_time_idx on public.gaia_supply_chain_events(batch_id, occurred_at, recorded_at);
create index if not exists gaia_sce_actor_idx on public.gaia_supply_chain_events(actor_id);
create index if not exists gaia_sce_partner_idx on public.gaia_supply_chain_events(partner_id);
create index if not exists gaia_sce_type_idx on public.gaia_supply_chain_events(event_type);

create or replace function public.gaia_set_supply_chain_event_hash()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  new.event_hash := encode(digest(convert_to(jsonb_build_object(
    'id',new.id,'batch_id',new.batch_id,'event_type',new.event_type,'actor_id',new.actor_id,
    'partner_id',new.partner_id,'location_id',new.location_id,'occurred_at',new.occurred_at,
    'recorded_at',new.recorded_at,'quantity_kg',new.quantity_kg,'temperature_c',new.temperature_c,
    'humidity_pct',new.humidity_pct,'source_system',new.source_system,'source_record_id',new.source_record_id,
    'idempotency_key',new.idempotency_key,'public_visible',new.public_visible,
    'evidence_summary',new.evidence_summary,'metadata',new.metadata
  )::text,'UTF8'),'sha256'),'hex');
  return new;
end;
$$;
create or replace function public.gaia_reject_supply_chain_event_mutation()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  raise exception 'Supply-chain events are append-only; create a correction event instead.';
end;
$$;
drop trigger if exists gaia_sce_hash_before_insert on public.gaia_supply_chain_events;
create trigger gaia_sce_hash_before_insert before insert on public.gaia_supply_chain_events for each row execute function public.gaia_set_supply_chain_event_hash();
drop trigger if exists gaia_sce_immutable on public.gaia_supply_chain_events;
create trigger gaia_sce_immutable before update or delete on public.gaia_supply_chain_events for each row execute function public.gaia_reject_supply_chain_event_mutation();

create table if not exists public.gaia_batch_lineage (
  id uuid primary key default gen_random_uuid(),
  parent_batch_id uuid not null references public.batches(id) on delete restrict,
  child_batch_id uuid not null references public.batches(id) on delete restrict,
  relationship text not null check (relationship in ('split_into','merged_into','processed_into','repacked_into')),
  quantity_kg numeric(18,3) not null check (quantity_kg > 0),
  recorded_by uuid not null references auth.users(id) on delete restrict,
  occurred_at timestamptz not null default now(), metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  check (parent_batch_id <> child_batch_id),
  unique (parent_batch_id, child_batch_id, relationship)
);
create index if not exists gaia_batch_lineage_parent_idx on public.gaia_batch_lineage(parent_batch_id);
create index if not exists gaia_batch_lineage_child_idx on public.gaia_batch_lineage(child_batch_id);

create table if not exists public.gaia_batch_evidence (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.batches(id) on delete restrict,
  event_id uuid references public.gaia_supply_chain_events(id) on delete restrict,
  uploaded_by uuid not null references auth.users(id) on delete restrict,
  evidence_type text not null check (evidence_type in ('farm_boundary','geolocation','harvest_photo','weighbridge_ticket','quality_certificate','lab_result','warehouse_receipt','transport_proof','delivery_proof','invoice','phytosanitary_certificate','customs_document','eudr_evidence','other')),
  storage_path text not null, sha256 text, captured_at timestamptz,
  verification_status text not null default 'unverified' check (verification_status in ('unverified','verified','rejected','expired')),
  verified_by uuid references auth.users(id) on delete set null, verified_at timestamptz,
  metadata jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);
create index if not exists gaia_batch_evidence_batch_idx on public.gaia_batch_evidence(batch_id, created_at);

create table if not exists public.gaia_consumer_product_units (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.batches(id) on delete restrict,
  product_name text not null, sku text, unit_code text not null unique,
  public_token uuid not null unique default gen_random_uuid(),
  quantity numeric(18,3) not null default 1 check (quantity > 0),
  unit_of_measure text not null default 'unit', packed_at timestamptz,
  status text not null default 'packed' check (status in ('packed','in_market','sold','recalled','expired','destroyed')),
  retailer_name text, sold_at timestamptz, created_at timestamptz not null default now()
);
create index if not exists gaia_consumer_units_batch_idx on public.gaia_consumer_product_units(batch_id);
create index if not exists gaia_consumer_units_status_idx on public.gaia_consumer_product_units(status);

create table if not exists public.gaia_product_recalls (
  id uuid primary key default gen_random_uuid(), recall_code text not null unique,
  batch_id uuid not null references public.batches(id) on delete restrict,
  initiated_by uuid not null references auth.users(id) on delete restrict,
  reason text not null, severity text not null check (severity in ('low','medium','high','critical')),
  status text not null default 'open' check (status in ('open','investigating','contained','closed')),
  affected_quantity_kg numeric(18,3), public_notice text,
  opened_at timestamptz not null default now(), closed_at timestamptz,
  metadata jsonb not null default '{}'::jsonb
);
create index if not exists gaia_product_recalls_batch_idx on public.gaia_product_recalls(batch_id, opened_at desc);

alter table public.gaia_supply_chain_partners enable row level security;
alter table public.gaia_supply_chain_locations enable row level security;
alter table public.gaia_supply_chain_events enable row level security;
alter table public.gaia_batch_lineage enable row level security;
alter table public.gaia_batch_evidence enable row level security;
alter table public.gaia_consumer_product_units enable row level security;
alter table public.gaia_product_recalls enable row level security;

drop policy if exists gaia_scp_select_own on public.gaia_supply_chain_partners;
create policy gaia_scp_select_own on public.gaia_supply_chain_partners for select to authenticated using (user_id = auth.uid());
drop policy if exists gaia_scp_insert_own on public.gaia_supply_chain_partners;
create policy gaia_scp_insert_own on public.gaia_supply_chain_partners for insert to authenticated with check (user_id = auth.uid() and verification_status = 'pending');
drop policy if exists gaia_scp_update_own_pending on public.gaia_supply_chain_partners;
create policy gaia_scp_update_own_pending on public.gaia_supply_chain_partners for update to authenticated using (user_id = auth.uid() and verification_status in ('pending','rejected')) with check (user_id = auth.uid() and verification_status in ('pending','rejected'));

drop policy if exists gaia_scl_select_active on public.gaia_supply_chain_locations;
create policy gaia_scl_select_active on public.gaia_supply_chain_locations for select to authenticated using (is_active or exists (select 1 from public.gaia_supply_chain_partners p where p.id = partner_id and p.user_id = auth.uid()));
drop policy if exists gaia_scl_manage_partner on public.gaia_supply_chain_locations;
create policy gaia_scl_manage_partner on public.gaia_supply_chain_locations for all to authenticated using (exists (select 1 from public.gaia_supply_chain_partners p where p.id = partner_id and p.user_id = auth.uid())) with check (exists (select 1 from public.gaia_supply_chain_partners p where p.id = partner_id and p.user_id = auth.uid()));

drop policy if exists gaia_sce_select_related on public.gaia_supply_chain_events;
create policy gaia_sce_select_related on public.gaia_supply_chain_events for select to authenticated using (
 actor_id = auth.uid()
 or exists (select 1 from public.batches b where b.id = batch_id and b.farmer_id = auth.uid())
 or exists (select 1 from public.gaia_supply_chain_partners p where p.id = partner_id and p.user_id = auth.uid())
);
drop policy if exists gaia_sce_insert_authorized_actor on public.gaia_supply_chain_events;
create policy gaia_sce_insert_authorized_actor on public.gaia_supply_chain_events for insert to authenticated with check (
 actor_id = auth.uid() and (
  exists (select 1 from public.batches b where b.id = batch_id and b.farmer_id = auth.uid())
  or exists (select 1 from public.gaia_supply_chain_partners p where p.id = partner_id and p.user_id = auth.uid() and p.verification_status = 'verified')
 )
);

drop policy if exists gaia_lineage_select_related on public.gaia_batch_lineage;
create policy gaia_lineage_select_related on public.gaia_batch_lineage for select to authenticated using (
 exists (select 1 from public.batches b where b.id = parent_batch_id and b.farmer_id = auth.uid())
 or exists (select 1 from public.batches b where b.id = child_batch_id and b.farmer_id = auth.uid())
);
drop policy if exists gaia_lineage_insert_related on public.gaia_batch_lineage;
create policy gaia_lineage_insert_related on public.gaia_batch_lineage for insert to authenticated with check (
 recorded_by = auth.uid() and (
  exists (select 1 from public.batches b where b.id = parent_batch_id and b.farmer_id = auth.uid())
  or exists (select 1 from public.batches b where b.id = child_batch_id and b.farmer_id = auth.uid())
 )
);

drop policy if exists gaia_evidence_select_related on public.gaia_batch_evidence;
create policy gaia_evidence_select_related on public.gaia_batch_evidence for select to authenticated using (
 uploaded_by = auth.uid()
 or exists (select 1 from public.batches b where b.id = batch_id and b.farmer_id = auth.uid())
 or exists (select 1 from public.gaia_supply_chain_events e where e.id = event_id and e.actor_id = auth.uid())
);
drop policy if exists gaia_evidence_insert_related on public.gaia_batch_evidence;
create policy gaia_evidence_insert_related on public.gaia_batch_evidence for insert to authenticated with check (
 uploaded_by = auth.uid() and exists (select 1 from public.batches b where b.id = batch_id and b.farmer_id = auth.uid())
);

drop policy if exists gaia_consumer_units_public_verify on public.gaia_consumer_product_units;
create policy gaia_consumer_units_public_verify on public.gaia_consumer_product_units for select to anon, authenticated using (status in ('packed','in_market','sold','recalled','expired'));
drop policy if exists gaia_consumer_units_insert_batch_owner on public.gaia_consumer_product_units;
create policy gaia_consumer_units_insert_batch_owner on public.gaia_consumer_product_units for insert to authenticated with check (exists (select 1 from public.batches b where b.id = batch_id and b.farmer_id = auth.uid()));

drop policy if exists gaia_recalls_select_related on public.gaia_product_recalls;
create policy gaia_recalls_select_related on public.gaia_product_recalls for select to authenticated using (
 initiated_by = auth.uid() or exists (select 1 from public.batches b where b.id = batch_id and b.farmer_id = auth.uid())
);
drop policy if exists gaia_recalls_insert_batch_owner on public.gaia_product_recalls;
create policy gaia_recalls_insert_batch_owner on public.gaia_product_recalls for insert to authenticated with check (
 initiated_by = auth.uid() and exists (select 1 from public.batches b where b.id = batch_id and b.farmer_id = auth.uid())
);

comment on table public.gaia_supply_chain_events is 'Append-only supply-chain history. SHA-256 is a row integrity fingerprint, not a blockchain or proof of external truth.';
comment on table public.gaia_batch_lineage is 'Parent-child genealogy for split, merged, processed and repacked batches.';
comment on table public.gaia_batch_evidence is 'Evidence metadata and private Storage references; file bytes remain in controlled Storage buckets.';
comment on table public.gaia_consumer_product_units is 'Serialized consumer-facing product units linked to source batches.';
comment on table public.gaia_product_recalls is 'Recall and withdrawal records linked to affected source batches.';
