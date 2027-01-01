-- EUDR-1.11 supplier and supply-chain traceability.
-- The migration is intentionally append-only for custody and transformation facts.
create table public.eudr_suppliers (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id) on delete restrict,
 supplier_type text not null check(supplier_type in('farmer','cooperative','aggregator','processor','exporter','trader','logistics','buyer','other')),
 legal_name text not null check(length(btrim(legal_name)) between 2 and 240), trading_name text,
 registration_country char(2) not null, registration_number text, tax_identifier text, contact_name text,
 contact_email text, contact_phone text, address jsonb not null default '{}'::jsonb,
 verification_status text not null default 'unverified' check(verification_status in('unverified','pending_review','verified','rejected','suspended')),
 verification_note text, verified_by uuid references auth.users(id), verified_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check(verification_status<>'verified' or (verified_by is not null and verified_at is not null))
);
create index eudr_suppliers_owner_idx on public.eudr_suppliers(owner_id,created_at desc);
create index eudr_suppliers_reg_idx on public.eudr_suppliers(registration_country,registration_number);
create table public.eudr_supplier_relationships (
 id uuid primary key default gen_random_uuid(), operator_id uuid not null references auth.users(id) on delete restrict,
 supplier_id uuid not null references public.eudr_suppliers(id) on delete restrict,
 relationship_type text not null check(relationship_type in('sources_from','aggregates_for','processes_for','exports_for','transports_for','sells_to','buys_from')),
 status text not null default 'pending' check(status in('pending','active','rejected','ended')),
 valid_from date, valid_to date, created_by uuid not null references auth.users(id), created_at timestamptz not null default now(),
 unique(operator_id,supplier_id,relationship_type), check(valid_to is null or valid_from is null or valid_to>=valid_from)
);
create index eudr_supplier_relationships_supplier_idx on public.eudr_supplier_relationships(supplier_id,status);
create index eudr_supplier_relationships_operator_idx on public.eudr_supplier_relationships(operator_id,status);
create table public.eudr_batch_custody_events (
 id uuid primary key default gen_random_uuid(), batch_id uuid not null references public.batches(id) on delete restrict,
 supplier_id uuid not null references public.eudr_suppliers(id) on delete restrict,
 event_type text not null check(event_type in('origin_created','collected','received','weighed','quality_checked','aggregated','processed','stored','dispatched','exported','delivered','corrected')),
 quantity_kg numeric(18,3) check(quantity_kg is null or quantity_kg>0), occurred_at timestamptz not null,
 location jsonb not null default '{}'::jsonb, reference_code text, evidence_id uuid references public.eudr_evidence_records(id) on delete restrict,
 source_type text not null check(source_type in('supplier_submitted','operator_recorded','independently_verified','platform_observed')),
 notes text, recorded_by uuid not null references auth.users(id), recorded_at timestamptz not null default now(), metadata jsonb not null default '{}'::jsonb
);
create index eudr_custody_batch_time_idx on public.eudr_batch_custody_events(batch_id,occurred_at,id);
create index eudr_custody_supplier_idx on public.eudr_batch_custody_events(supplier_id,occurred_at desc);
create table public.eudr_batch_transformations (
 id uuid primary key default gen_random_uuid(), operator_id uuid not null references auth.users(id) on delete restrict,
 transformation_type text not null check(transformation_type in('aggregation','splitting','processing','repacking','grading')),
 facility_supplier_id uuid references public.eudr_suppliers(id) on delete restrict, occurred_at timestamptz not null,
 loss_reason text, notes text, created_by uuid not null references auth.users(id), created_at timestamptz not null default now()
);
create table public.eudr_batch_transformation_lines (
 id uuid primary key default gen_random_uuid(), transformation_id uuid not null references public.eudr_batch_transformations(id) on delete restrict,
 batch_id uuid not null references public.batches(id) on delete restrict, direction text not null check(direction in('input','output')),
 quantity_kg numeric(18,3) not null check(quantity_kg>0), unique(transformation_id,batch_id,direction)
);
create index eudr_transformation_lines_batch_idx on public.eudr_batch_transformation_lines(batch_id,transformation_id);
alter table public.eudr_suppliers enable row level security;
alter table public.eudr_supplier_relationships enable row level security;
alter table public.eudr_batch_custody_events enable row level security;
alter table public.eudr_batch_transformations enable row level security;
alter table public.eudr_batch_transformation_lines enable row level security;
create policy eudr_suppliers_read_scope on public.eudr_suppliers for select to authenticated using(owner_id=(select auth.uid()) or exists(select 1 from public.eudr_supplier_relationships r where r.supplier_id=id and r.operator_id=(select auth.uid())));
create policy eudr_relationships_read_scope on public.eudr_supplier_relationships for select to authenticated using(operator_id=(select auth.uid()) or exists(select 1 from public.eudr_suppliers s where s.id=supplier_id and s.owner_id=(select auth.uid())));
create policy eudr_custody_read_scope on public.eudr_batch_custody_events for select to authenticated using(
 exists(select 1 from public.eudr_suppliers s where s.id=supplier_id and s.owner_id=(select auth.uid()))
 or exists(select 1 from public.eudr_supplier_relationships r where r.supplier_id=eudr_batch_custody_events.supplier_id and r.operator_id=(select auth.uid()) and r.status='active')
 or exists(select 1 from public.batches b join public.farms f on f.id=b.source_farm_id where b.id=eudr_batch_custody_events.batch_id and f.user_id=(select auth.uid()))
);
create policy eudr_transformations_read_scope on public.eudr_batch_transformations for select to authenticated using(operator_id=(select auth.uid()));
create policy eudr_transformation_lines_read_scope on public.eudr_batch_transformation_lines for select to authenticated using(exists(select 1 from public.eudr_batch_transformations t where t.id=transformation_id and t.operator_id=(select auth.uid())));
revoke all on public.eudr_suppliers,public.eudr_supplier_relationships,public.eudr_batch_custody_events,public.eudr_batch_transformations,public.eudr_batch_transformation_lines from anon,authenticated;
grant select on public.eudr_suppliers,public.eudr_supplier_relationships,public.eudr_batch_custody_events,public.eudr_batch_transformations,public.eudr_batch_transformation_lines to authenticated;
grant all on public.eudr_suppliers,public.eudr_supplier_relationships,public.eudr_batch_custody_events,public.eudr_batch_transformations,public.eudr_batch_transformation_lines to service_role;
create function public.eudr_record_custody_event_service(p_batch_id uuid,p_supplier_id uuid,p_event_type text,p_quantity_kg numeric,p_occurred_at timestamptz,p_location jsonb,p_reference_code text,p_evidence_id uuid,p_source_type text,p_notes text,p_recorded_by uuid,p_metadata jsonb)
returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_id uuid; v_farm uuid;
begin
 if coalesce(current_setting('request.jwt.claim.role',true),'')<>'service_role' and coalesce((current_setting('request.jwt.claims',true)::jsonb->>'role'),'')<>'service_role' then raise exception 'service_role required'; end if;
 select source_farm_id into v_farm from public.batches where id=p_batch_id; if not found then raise exception 'batch_not_found'; end if;
 if not exists(select 1 from public.eudr_suppliers s where s.id=p_supplier_id and (s.owner_id=p_recorded_by or exists(select 1 from public.eudr_supplier_relationships r where r.supplier_id=s.id and r.operator_id=p_recorded_by and r.status='active'))) then raise exception 'supplier_access_denied'; end if;
 if p_evidence_id is not null and not exists(select 1 from public.eudr_evidence_records e where e.id=p_evidence_id and e.farm_id=v_farm) then raise exception 'evidence_batch_farm_mismatch'; end if;
 insert into public.eudr_batch_custody_events(batch_id,supplier_id,event_type,quantity_kg,occurred_at,location,reference_code,evidence_id,source_type,notes,recorded_by,metadata)
 values(p_batch_id,p_supplier_id,p_event_type,p_quantity_kg,p_occurred_at,coalesce(p_location,'{}'),p_reference_code,p_evidence_id,p_source_type,p_notes,p_recorded_by,coalesce(p_metadata,'{}')) returning id into v_id; return v_id;
end $$;
revoke all on function public.eudr_record_custody_event_service(uuid,uuid,text,numeric,timestamptz,jsonb,text,uuid,text,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.eudr_record_custody_event_service(uuid,uuid,text,numeric,timestamptz,jsonb,text,uuid,text,text,uuid,jsonb) to service_role;
create function public.eudr_record_batch_transformation_service(p_operator_id uuid,p_type text,p_facility_supplier_id uuid,p_occurred_at timestamptz,p_loss_reason text,p_notes text,p_lines jsonb)
returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_id uuid; v_input numeric; v_output numeric; v_count int;
begin
 if coalesce(current_setting('request.jwt.claim.role',true),'')<>'service_role' and coalesce((current_setting('request.jwt.claims',true)::jsonb->>'role'),'')<>'service_role' then raise exception 'service_role required'; end if;
 if jsonb_typeof(p_lines)<>'array' or jsonb_array_length(p_lines)<2 then raise exception 'invalid_lines'; end if;
 if p_facility_supplier_id is not null and not exists(select 1 from public.eudr_suppliers s where s.id=p_facility_supplier_id and (s.owner_id=p_operator_id or exists(select 1 from public.eudr_supplier_relationships r where r.supplier_id=s.id and r.operator_id=p_operator_id and r.status='active'))) then raise exception 'facility_access_denied'; end if;
 select count(*),coalesce(sum((x->>'quantity_kg')::numeric) filter(where x->>'direction'='input'),0),coalesce(sum((x->>'quantity_kg')::numeric) filter(where x->>'direction'='output'),0) into v_count,v_input,v_output from jsonb_array_elements(p_lines) x;
 if v_count<2 or v_input<=0 or v_output<=0 then raise exception 'input_and_output_required'; end if;
 if v_output>v_input then raise exception 'mass_balance_output_exceeds_input'; end if;
 if v_output<v_input and nullif(btrim(p_loss_reason),'') is null then raise exception 'loss_reason_required'; end if;
 if exists(select 1 from jsonb_array_elements(p_lines) x where x->>'direction' not in('input','output') or (x->>'quantity_kg')::numeric<=0 or not exists(select 1 from public.batches b where b.id=(x->>'batch_id')::uuid)) then raise exception 'invalid_batch_line'; end if;
 insert into public.eudr_batch_transformations(operator_id,transformation_type,facility_supplier_id,occurred_at,loss_reason,notes,created_by) values(p_operator_id,p_type,p_facility_supplier_id,p_occurred_at,p_loss_reason,p_notes,p_operator_id) returning id into v_id;
 insert into public.eudr_batch_transformation_lines(transformation_id,batch_id,direction,quantity_kg) select v_id,(x->>'batch_id')::uuid,x->>'direction',(x->>'quantity_kg')::numeric from jsonb_array_elements(p_lines) x; return v_id;
end $$;
revoke all on function public.eudr_record_batch_transformation_service(uuid,text,uuid,timestamptz,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.eudr_record_batch_transformation_service(uuid,text,uuid,timestamptz,text,text,jsonb) to service_role;
create function public.eudr_block_supply_chain_mutation() returns trigger language plpgsql set search_path=pg_catalog as $$ begin raise exception 'EUDR supply-chain records are append-only'; end $$;
create trigger eudr_custody_immutable before update or delete on public.eudr_batch_custody_events for each row execute function public.eudr_block_supply_chain_mutation();
create trigger eudr_transformation_immutable before update or delete on public.eudr_batch_transformations for each row execute function public.eudr_block_supply_chain_mutation();
create trigger eudr_transformation_lines_immutable before update or delete on public.eudr_batch_transformation_lines for each row execute function public.eudr_block_supply_chain_mutation();