-- EUDR-1.12 shipment registry, allocation and lifecycle workflow.
create table public.eudr_shipments (
 id uuid primary key default gen_random_uuid(), shipment_ref text not null unique,
 owner_id uuid not null references auth.users(id) on delete restrict,
 exporter_supplier_id uuid not null references public.eudr_suppliers(id) on delete restrict,
 buyer_supplier_id uuid references public.eudr_suppliers(id) on delete restrict,
 container_id uuid references public.containers(id) on delete restrict,
 commodity text not null,destination_country char(2) not null,
 total_quantity_kg numeric(18,3) not null check(total_quantity_kg>0),
 currency char(3),declared_value numeric(18,2) check(declared_value is null or declared_value>=0),
 expected_departure_at timestamptz,actual_departure_at timestamptz,
 status text not null default 'draft' check(status in('draft','packed','sealed','dispatched','in_transit','arrived','delivered','cancelled')),
 notes text,created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create index eudr_shipments_owner_created_idx on public.eudr_shipments(owner_id,created_at desc);
create table public.eudr_shipment_batch_lines (
 id uuid primary key default gen_random_uuid(),shipment_id uuid not null references public.eudr_shipments(id) on delete restrict,
 batch_id uuid not null references public.batches(id) on delete restrict,
 quantity_kg numeric(18,3) not null check(quantity_kg>0),created_at timestamptz not null default now(),unique(shipment_id,batch_id)
);
create index eudr_shipment_lines_batch_idx on public.eudr_shipment_batch_lines(batch_id);
create table public.eudr_shipment_events (
 id uuid primary key default gen_random_uuid(),shipment_id uuid not null references public.eudr_shipments(id) on delete restrict,
 actor_id uuid not null references auth.users(id) on delete restrict,
 event_type text not null check(event_type in('created','packed','sealed','dispatched','in_transit','arrived','delivered','cancelled')),
 occurred_at timestamptz not null,location jsonb not null default '{}'::jsonb,reference_code text,
 evidence_id uuid references public.eudr_evidence_records(id) on delete restrict,
 source_type text not null check(source_type in('operator_recorded','carrier_submitted','buyer_submitted','platform_observed')),
 notes text,metadata jsonb not null default '{}'::jsonb,recorded_at timestamptz not null default now()
);
create index eudr_shipment_events_timeline_idx on public.eudr_shipment_events(shipment_id,occurred_at);
create or replace function public.prevent_eudr_shipment_event_mutation() returns trigger language plpgsql set search_path=pg_catalog,public as $$ begin raise exception 'shipment events are append-only'; end $$;
create trigger eudr_shipment_events_immutable before update or delete on public.eudr_shipment_events for each row execute function public.prevent_eudr_shipment_event_mutation();
alter table public.eudr_shipments enable row level security;
alter table public.eudr_shipment_batch_lines enable row level security;
alter table public.eudr_shipment_events enable row level security;
create policy eudr_shipments_owner_read on public.eudr_shipments for select to authenticated using(owner_id=(select auth.uid()));
create policy eudr_shipment_lines_owner_read on public.eudr_shipment_batch_lines for select to authenticated using(exists(select 1 from public.eudr_shipments s where s.id=shipment_id and s.owner_id=(select auth.uid())));
create policy eudr_shipment_events_owner_read on public.eudr_shipment_events for select to authenticated using(exists(select 1 from public.eudr_shipments s where s.id=shipment_id and s.owner_id=(select auth.uid())));
revoke all on public.eudr_shipments,public.eudr_shipment_batch_lines,public.eudr_shipment_events from anon,authenticated;
grant select on public.eudr_shipments,public.eudr_shipment_batch_lines,public.eudr_shipment_events to authenticated;
grant all on public.eudr_shipments,public.eudr_shipment_batch_lines,public.eudr_shipment_events to service_role;
create or replace function public.eudr_create_shipment_service(p_actor_id uuid,p_shipment_ref text,p_exporter_supplier_id uuid,p_buyer_supplier_id uuid,p_container_id uuid,p_commodity text,p_destination_country text,p_currency text,p_declared_value numeric,p_expected_departure_at timestamptz,p_notes text,p_lines jsonb) returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_id uuid;v_total numeric;v_line record;v_batch_qty numeric;v_allocated numeric;
begin
 if coalesce(current_setting('request.jwt.claim.role',true),'')<>'service_role' and coalesce((current_setting('request.jwt.claims',true)::jsonb->>'role'),'')<>'service_role' then raise exception 'service_role_required';end if;
 if p_shipment_ref is null or length(btrim(p_shipment_ref))<3 or length(p_shipment_ref)>80 or p_commodity is null or length(btrim(p_commodity))<2 or p_destination_country !~ '^[A-Z]{2}$' then raise exception 'invalid_shipment_details';end if;
 if jsonb_typeof(p_lines)<>'array' or jsonb_array_length(p_lines)<1 then raise exception 'shipment_requires_batch_lines';end if;
 if not exists(select 1 from public.eudr_suppliers s where s.id=p_exporter_supplier_id and s.owner_id=p_actor_id and s.supplier_type='exporter') then raise exception 'exporter_supplier_owner_required';end if;
 if p_buyer_supplier_id is not null and not exists(select 1 from public.eudr_suppliers s where s.id=p_buyer_supplier_id and (s.owner_id=p_actor_id or exists(select 1 from public.eudr_supplier_relationships r where r.supplier_id=s.id and r.operator_id=p_actor_id and r.status='active'))) then raise exception 'buyer_relationship_not_authorized';end if;
 if p_container_id is not null and not exists(select 1 from public.containers c where c.id=p_container_id and c.exporter_id=p_actor_id) then raise exception 'container_owner_required';end if;
 if exists(select 1 from jsonb_array_elements(p_lines) x where nullif(x->>'batch_id','') is null or nullif(x->>'quantity_kg','') is null or (x->>'quantity_kg')::numeric<=0) then raise exception 'invalid_shipment_batch_line';end if;
 if exists(select 1 from (select x->>'batch_id' batch_id,count(*) n from jsonb_array_elements(p_lines) x group by x->>'batch_id') d where d.n>1) then raise exception 'duplicate_batch_line';end if;
 perform 1 from public.batches b where b.id in(select (x->>'batch_id')::uuid from jsonb_array_elements(p_lines) x) order by b.id for update;
 for v_line in select (x->>'batch_id')::uuid batch_id,(x->>'quantity_kg')::numeric quantity_kg from jsonb_array_elements(p_lines) x loop
  select coalesce(b.verified_weight_kg,b.quantity_kg) into v_batch_qty from public.batches b where b.id=v_line.batch_id and b.source_farm_id is not null;
  if not found then raise exception 'batch_missing_or_origin_farm_missing';end if;
  if not exists(select 1 from public.batches b join public.farms f on f.id=b.source_farm_id where b.id=v_line.batch_id and (f.user_id=p_actor_id or exists(select 1 from public.eudr_supplier_farm_links l join public.eudr_supplier_relationships r on r.supplier_id=l.supplier_id where l.farm_id=f.id and l.status='active' and r.operator_id=p_actor_id and r.status='active'))) then raise exception 'batch_origin_not_authorized';end if;
  select coalesce(sum(sl.quantity_kg),0) into v_allocated from public.eudr_shipment_batch_lines sl join public.eudr_shipments sh on sh.id=sl.shipment_id where sl.batch_id=v_line.batch_id and sh.status<>'cancelled';
  if v_allocated+v_line.quantity_kg>v_batch_qty then raise exception 'batch_shipment_allocation_exceeds_available_quantity';end if;
 end loop;
 select sum((x->>'quantity_kg')::numeric) into v_total from jsonb_array_elements(p_lines) x;
 insert into public.eudr_shipments(shipment_ref,owner_id,exporter_supplier_id,buyer_supplier_id,container_id,commodity,destination_country,total_quantity_kg,currency,declared_value,expected_departure_at,notes) values(btrim(p_shipment_ref),p_actor_id,p_exporter_supplier_id,p_buyer_supplier_id,p_container_id,btrim(p_commodity),p_destination_country,v_total,nullif(p_currency,''),p_declared_value,p_expected_departure_at,p_notes) returning id into v_id;
 insert into public.eudr_shipment_batch_lines(shipment_id,batch_id,quantity_kg) select v_id,(x->>'batch_id')::uuid,(x->>'quantity_kg')::numeric from jsonb_array_elements(p_lines) x;
 insert into public.eudr_shipment_events(shipment_id,actor_id,event_type,occurred_at,source_type,notes) values(v_id,p_actor_id,'created',now(),'operator_recorded','Shipment created with batch allocation');
 return v_id;
end $$;
create or replace function public.eudr_record_shipment_event_service(p_actor_id uuid,p_shipment_id uuid,p_event_type text,p_occurred_at timestamptz,p_location jsonb,p_reference_code text,p_evidence_id uuid,p_source_type text,p_notes text,p_metadata jsonb) returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_status text;v_id uuid;
begin
 if coalesce(current_setting('request.jwt.claim.role',true),'')<>'service_role' and coalesce((current_setting('request.jwt.claims',true)::jsonb->>'role'),'')<>'service_role' then raise exception 'service_role_required';end if;
 select status into v_status from public.eudr_shipments where id=p_shipment_id and owner_id=p_actor_id for update;
 if not found then raise exception 'shipment_not_found_or_forbidden';end if;
 if p_event_type not in('packed','sealed','dispatched','in_transit','arrived','delivered','cancelled') then raise exception 'invalid_shipment_event';end if;
 if not ((v_status='draft' and p_event_type in('packed','cancelled')) or (v_status='packed' and p_event_type in('sealed','cancelled')) or (v_status='sealed' and p_event_type in('dispatched','cancelled')) or (v_status='dispatched' and p_event_type in('in_transit','arrived')) or (v_status='in_transit' and p_event_type in('arrived','delivered')) or (v_status='arrived' and p_event_type='delivered')) then raise exception 'invalid_shipment_status_transition';end if;
 if p_evidence_id is not null and not exists(select 1 from public.eudr_evidence_records e where e.id=p_evidence_id and exists(select 1 from public.eudr_shipment_batch_lines sl join public.batches b on b.id=sl.batch_id where sl.shipment_id=p_shipment_id and b.source_farm_id=e.farm_id)) then raise exception 'shipment_evidence_origin_mismatch';end if;
 insert into public.eudr_shipment_events(shipment_id,actor_id,event_type,occurred_at,location,reference_code,evidence_id,source_type,notes,metadata) values(p_shipment_id,p_actor_id,p_event_type,p_occurred_at,coalesce(p_location,'{}'),p_reference_code,p_evidence_id,p_source_type,p_notes,coalesce(p_metadata,'{}')) returning id into v_id;
 update public.eudr_shipments set status=p_event_type,actual_departure_at=case when p_event_type='dispatched' then p_occurred_at else actual_departure_at end,updated_at=now() where id=p_shipment_id;
 return v_id;
end $$;
revoke all on function public.eudr_create_shipment_service(uuid,text,uuid,uuid,uuid,text,text,text,numeric,timestamptz,text,jsonb) from public,anon,authenticated;
revoke all on function public.eudr_record_shipment_event_service(uuid,uuid,text,timestamptz,jsonb,text,uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.eudr_create_shipment_service(uuid,text,uuid,uuid,uuid,text,text,text,numeric,timestamptz,text,jsonb) to service_role;
grant execute on function public.eudr_record_shipment_event_service(uuid,uuid,text,timestamptz,jsonb,text,uuid,text,text,jsonb) to service_role;