-- Bind supplier identities to specific farms before using them in custody and mass-balance records.
create table public.eudr_supplier_farm_links(id uuid primary key default gen_random_uuid(),supplier_id uuid not null references public.eudr_suppliers(id) on delete restrict,farm_id uuid not null references public.farms(id) on delete restrict,linked_by uuid not null references auth.users(id),status text not null default 'active' check(status in('active','revoked')),created_at timestamptz not null default now(),unique(supplier_id,farm_id));
alter table public.eudr_supplier_farm_links enable row level security;
create policy eudr_supplier_farm_links_read on public.eudr_supplier_farm_links for select to authenticated using(exists(select 1 from public.eudr_suppliers s where s.id=supplier_id and s.owner_id=(select auth.uid())) or exists(select 1 from public.farms f where f.id=farm_id and f.user_id=(select auth.uid())));
revoke all on public.eudr_supplier_farm_links from anon,authenticated; grant select on public.eudr_supplier_farm_links to authenticated; grant all on public.eudr_supplier_farm_links to service_role;
create function public.eudr_link_supplier_farm_service(p_supplier_id uuid,p_farm_id uuid,p_actor_id uuid) returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_id uuid;
begin
 if coalesce(current_setting('request.jwt.claim.role',true),'')<>'service_role' and coalesce((current_setting('request.jwt.claims',true)::jsonb->>'role'),'')<>'service_role' then raise exception 'service_role required'; end if;
 if not exists(select 1 from public.eudr_suppliers s where s.id=p_supplier_id and s.owner_id=p_actor_id) then raise exception 'supplier_owner_required'; end if;
 if not exists(select 1 from public.farms f where f.id=p_farm_id and f.user_id=p_actor_id) then raise exception 'farm_owner_required'; end if;
 insert into public.eudr_supplier_farm_links(supplier_id,farm_id,linked_by) values(p_supplier_id,p_farm_id,p_actor_id) on conflict(supplier_id,farm_id) do update set status='active' returning id into v_id; return v_id;
end $$;
revoke all on function public.eudr_link_supplier_farm_service(uuid,uuid,uuid) from public,anon,authenticated; grant execute on function public.eudr_link_supplier_farm_service(uuid,uuid,uuid) to service_role;
-- Replace RPCs with farm-scoped versions: a supplier link and active operator relationship are required for third-party farms.
create or replace function public.eudr_record_custody_event_service(p_batch_id uuid,p_supplier_id uuid,p_event_type text,p_quantity_kg numeric,p_occurred_at timestamptz,p_location jsonb,p_reference_code text,p_evidence_id uuid,p_source_type text,p_notes text,p_recorded_by uuid,p_metadata jsonb) returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_id uuid; v_farm uuid;
begin
 if coalesce(current_setting('request.jwt.claim.role',true),'')<>'service_role' and coalesce((current_setting('request.jwt.claims',true)::jsonb->>'role'),'')<>'service_role' then raise exception 'service_role required'; end if;
 select source_farm_id into v_farm from public.batches where id=p_batch_id; if not found or v_farm is null then raise exception 'batch_farm_missing'; end if;
 if not(exists(select 1 from public.farms f where f.id=v_farm and f.user_id=p_recorded_by) or exists(select 1 from public.eudr_supplier_farm_links l join public.eudr_supplier_relationships r on r.supplier_id=l.supplier_id where l.farm_id=v_farm and l.supplier_id=p_supplier_id and l.status='active' and r.operator_id=p_recorded_by and r.status='active')) then raise exception 'batch_farm_access_denied'; end if;
 if not exists(select 1 from public.eudr_suppliers s where s.id=p_supplier_id and (s.owner_id=p_recorded_by or exists(select 1 from public.eudr_supplier_relationships r where r.supplier_id=s.id and r.operator_id=p_recorded_by and r.status='active'))) then raise exception 'supplier_access_denied'; end if;
 if p_evidence_id is not null and not exists(select 1 from public.eudr_evidence_records e where e.id=p_evidence_id and e.farm_id=v_farm) then raise exception 'evidence_batch_farm_mismatch'; end if;
 insert into public.eudr_batch_custody_events(batch_id,supplier_id,event_type,quantity_kg,occurred_at,location,reference_code,evidence_id,source_type,notes,recorded_by,metadata) values(p_batch_id,p_supplier_id,p_event_type,p_quantity_kg,p_occurred_at,coalesce(p_location,'{}'),p_reference_code,p_evidence_id,p_source_type,p_notes,p_recorded_by,coalesce(p_metadata,'{}')) returning id into v_id; return v_id;
end $$;
create or replace function public.eudr_record_batch_transformation_service(p_operator_id uuid,p_type text,p_facility_supplier_id uuid,p_occurred_at timestamptz,p_loss_reason text,p_notes text,p_lines jsonb) returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_id uuid; v_input numeric; v_output numeric; v_count int;
begin
 if coalesce(current_setting('request.jwt.claim.role',true),'')<>'service_role' and coalesce((current_setting('request.jwt.claims',true)::jsonb->>'role'),'')<>'service_role' then raise exception 'service_role required'; end if;
 if jsonb_typeof(p_lines)<>'array' or jsonb_array_length(p_lines)<2 then raise exception 'invalid_lines'; end if;
 if p_facility_supplier_id is not null and not exists(select 1 from public.eudr_suppliers s where s.id=p_facility_supplier_id and (s.owner_id=p_operator_id or exists(select 1 from public.eudr_supplier_relationships r where r.supplier_id=s.id and r.operator_id=p_operator_id and r.status='active'))) then raise exception 'facility_access_denied'; end if;
 select count(*),coalesce(sum((x->>'quantity_kg')::numeric) filter(where x->>'direction'='input'),0),coalesce(sum((x->>'quantity_kg')::numeric) filter(where x->>'direction'='output'),0) into v_count,v_input,v_output from jsonb_array_elements(p_lines) x;
 if v_count<2 or v_input<=0 or v_output<=0 then raise exception 'input_and_output_required'; end if;
 if v_output>v_input then raise exception 'mass_balance_output_exceeds_input'; end if;
 if v_output<v_input and nullif(btrim(p_loss_reason),'') is null then raise exception 'loss_reason_required'; end if;
 if exists(select 1 from jsonb_array_elements(p_lines) x where x->>'direction' not in('input','output') or (x->>'quantity_kg')::numeric<=0 or not exists(select 1 from public.batches b join public.farms f on f.id=b.source_farm_id where b.id=(x->>'batch_id')::uuid and (f.user_id=p_operator_id or exists(select 1 from public.eudr_supplier_farm_links l join public.eudr_supplier_relationships r on r.supplier_id=l.supplier_id where l.farm_id=f.id and l.status='active' and r.operator_id=p_operator_id and r.status='active')))) then raise exception 'invalid_or_unauthorized_batch_line'; end if;
 if exists(select 1 from jsonb_array_elements(p_lines) x where x->>'direction'='input' and exists(select 1 from jsonb_array_elements(p_lines) y where y->>'direction'='output' and y->>'batch_id'=x->>'batch_id')) then raise exception 'batch_cannot_be_input_and_output'; end if;
 insert into public.eudr_batch_transformations(operator_id,transformation_type,facility_supplier_id,occurred_at,loss_reason,notes,created_by) values(p_operator_id,p_type,p_facility_supplier_id,p_occurred_at,p_loss_reason,p_notes,p_operator_id) returning id into v_id;
 insert into public.eudr_batch_transformation_lines(transformation_id,batch_id,direction,quantity_kg) select v_id,(x->>'batch_id')::uuid,x->>'direction',(x->>'quantity_kg')::numeric from jsonb_array_elements(p_lines) x; return v_id;
end $$;