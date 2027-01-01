-- Recursive provenance and quantity conservation for transformed batches.
create unique index if not exists eudr_batch_single_output_lineage on public.eudr_batch_transformation_lines(batch_id) where direction='output';
create or replace function public.eudr_batch_has_authorized_origins_service(p_batch_id uuid,p_actor_id uuid) returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_ok boolean;
begin
 if coalesce(current_setting('request.jwt.claim.role',true),'')<>'service_role' and coalesce((current_setting('request.jwt.claims',true)::jsonb->>'role'),'')<>'service_role' then raise exception 'service_role_required';end if;
 with recursive ancestry(batch_id,path) as (select p_batch_id,array[p_batch_id] union all select il.batch_id,a.path||il.batch_id from ancestry a join public.eudr_batch_transformation_lines ol on ol.batch_id=a.batch_id and ol.direction='output' join public.eudr_batch_transformation_lines il on il.transformation_id=ol.transformation_id and il.direction='input' where not il.batch_id=any(a.path)),roots as (select distinct b.source_farm_id farm_id from ancestry a join public.batches b on b.id=a.batch_id where b.source_farm_id is not null and not exists(select 1 from public.eudr_batch_transformation_lines ol where ol.batch_id=b.id and ol.direction='output'))
 select count(*)>0 and bool_and(exists(select 1 from public.farms f where f.id=roots.farm_id and (f.user_id=p_actor_id or exists(select 1 from public.eudr_supplier_farm_links l join public.eudr_supplier_relationships r on r.supplier_id=l.supplier_id where l.farm_id=f.id and l.status='active' and r.operator_id=p_actor_id and r.status='active')))) into v_ok from roots;
 return coalesce(v_ok,false);
end $$;
create or replace function public.eudr_batch_available_quantity_service(p_batch_id uuid) returns numeric language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_available numeric;
begin
 if coalesce(current_setting('request.jwt.claim.role',true),'')<>'service_role' and coalesce((current_setting('request.jwt.claims',true)::jsonb->>'role'),'')<>'service_role' then raise exception 'service_role_required';end if;
 select greatest(0,coalesce(b.verified_weight_kg,b.quantity_kg)-coalesce((select sum(tl.quantity_kg) from public.eudr_batch_transformation_lines tl where tl.batch_id=b.id and tl.direction='input'),0)-coalesce((select sum(sl.quantity_kg) from public.eudr_shipment_batch_lines sl join public.eudr_shipments sh on sh.id=sl.shipment_id where sl.batch_id=b.id and sh.status<>'cancelled'),0)) into v_available from public.batches b where b.id=p_batch_id;
 return v_available;
end $$;
create or replace function public.eudr_create_shipment_service(p_actor_id uuid,p_shipment_ref text,p_exporter_supplier_id uuid,p_buyer_supplier_id uuid,p_container_id uuid,p_commodity text,p_destination_country text,p_currency text,p_declared_value numeric,p_expected_departure_at timestamptz,p_notes text,p_lines jsonb) returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_id uuid;v_total numeric;v_line record;v_available numeric;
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
  if not exists(select 1 from public.batches where id=v_line.batch_id) then raise exception 'batch_not_found';end if;
  if not public.eudr_batch_has_authorized_origins_service(v_line.batch_id,p_actor_id) then raise exception 'batch_origin_not_authorized_or_untraceable';end if;
  v_available:=public.eudr_batch_available_quantity_service(v_line.batch_id);
  if v_line.quantity_kg>v_available then raise exception 'batch_shipment_allocation_exceeds_available_quantity';end if;
 end loop;
 select sum((x->>'quantity_kg')::numeric) into v_total from jsonb_array_elements(p_lines) x;
 insert into public.eudr_shipments(shipment_ref,owner_id,exporter_supplier_id,buyer_supplier_id,container_id,commodity,destination_country,total_quantity_kg,currency,declared_value,expected_departure_at,notes) values(btrim(p_shipment_ref),p_actor_id,p_exporter_supplier_id,p_buyer_supplier_id,p_container_id,btrim(p_commodity),p_destination_country,v_total,nullif(p_currency,''),p_declared_value,p_expected_departure_at,p_notes) returning id into v_id;
 insert into public.eudr_shipment_batch_lines(shipment_id,batch_id,quantity_kg) select v_id,(x->>'batch_id')::uuid,(x->>'quantity_kg')::numeric from jsonb_array_elements(p_lines) x;
 insert into public.eudr_shipment_events(shipment_id,actor_id,event_type,occurred_at,source_type,notes) values(v_id,p_actor_id,'created',now(),'operator_recorded','Shipment created with batch allocation');
 return v_id;
end $$;
create or replace function public.eudr_record_batch_transformation_service(p_operator_id uuid,p_type text,p_facility_supplier_id uuid,p_occurred_at timestamptz,p_loss_reason text,p_notes text,p_lines jsonb) returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_id uuid;v_input numeric;v_output numeric;v_line record;v_available numeric;v_capacity numeric;
begin
 if coalesce(current_setting('request.jwt.claim.role',true),'')<>'service_role' and coalesce((current_setting('request.jwt.claims',true)::jsonb->>'role'),'')<>'service_role' then raise exception 'service_role_required';end if;
 if jsonb_typeof(p_lines)<>'array' or jsonb_array_length(p_lines)<2 then raise exception 'invalid_lines';end if;
 if p_facility_supplier_id is not null and not exists(select 1 from public.eudr_suppliers s where s.id=p_facility_supplier_id and (s.owner_id=p_operator_id or exists(select 1 from public.eudr_supplier_relationships r where r.supplier_id=s.id and r.operator_id=p_operator_id and r.status='active'))) then raise exception 'facility_access_denied';end if;
 if exists(select 1 from jsonb_array_elements(p_lines) x where coalesce(x->>'direction','') not in('input','output') or nullif(x->>'batch_id','') is null or nullif(x->>'quantity_kg','') is null or (x->>'quantity_kg')::numeric<=0) then raise exception 'invalid_batch_line';end if;
 if exists(select 1 from (select x->>'batch_id' batch_id,count(*) n from jsonb_array_elements(p_lines) x group by x->>'batch_id') d where d.n>1) then raise exception 'duplicate_batch_line';end if;
 perform 1 from public.batches b where b.id in(select (x->>'batch_id')::uuid from jsonb_array_elements(p_lines) x) order by b.id for update;
 select coalesce(sum((x->>'quantity_kg')::numeric) filter(where x->>'direction'='input'),0),coalesce(sum((x->>'quantity_kg')::numeric) filter(where x->>'direction'='output'),0) into v_input,v_output from jsonb_array_elements(p_lines) x;
 if v_input<=0 or v_output<=0 then raise exception 'input_and_output_required';end if;
 if v_output>v_input then raise exception 'mass_balance_output_exceeds_input';end if;
 if v_output<v_input and nullif(btrim(p_loss_reason),'') is null then raise exception 'loss_reason_required';end if;
 for v_line in select (x->>'batch_id')::uuid batch_id,x->>'direction' direction,(x->>'quantity_kg')::numeric quantity_kg from jsonb_array_elements(p_lines) x loop
  select coalesce(verified_weight_kg,quantity_kg) into v_capacity from public.batches where id=v_line.batch_id;
  if not found then raise exception 'transformation_batch_not_found';end if;
  if v_line.direction='input' then
   if not public.eudr_batch_has_authorized_origins_service(v_line.batch_id,p_operator_id) then raise exception 'input_batch_origin_not_authorized_or_untraceable';end if;
   v_available:=public.eudr_batch_available_quantity_service(v_line.batch_id);
   if v_line.quantity_kg>v_available then raise exception 'transformation_input_exceeds_available_quantity';end if;
  else
   if exists(select 1 from public.eudr_batch_transformation_lines where batch_id=v_line.batch_id) or exists(select 1 from public.eudr_shipment_batch_lines sl join public.eudr_shipments sh on sh.id=sl.shipment_id where sl.batch_id=v_line.batch_id and sh.status<>'cancelled') then raise exception 'output_batch_already_in_use';end if;
   if v_line.quantity_kg>v_capacity then raise exception 'output_exceeds_batch_recorded_capacity';end if;
  end if;
 end loop;
 insert into public.eudr_batch_transformations(operator_id,transformation_type,facility_supplier_id,occurred_at,loss_reason,notes,created_by) values(p_operator_id,p_type,p_facility_supplier_id,p_occurred_at,p_loss_reason,p_notes,p_operator_id) returning id into v_id;
 insert into public.eudr_batch_transformation_lines(transformation_id,batch_id,direction,quantity_kg) select v_id,(x->>'batch_id')::uuid,x->>'direction',(x->>'quantity_kg')::numeric from jsonb_array_elements(p_lines) x;
 return v_id;
end $$;
revoke all on function public.eudr_batch_has_authorized_origins_service(uuid,uuid) from public,anon,authenticated;
revoke all on function public.eudr_batch_available_quantity_service(uuid) from public,anon,authenticated;
grant execute on function public.eudr_batch_has_authorized_origins_service(uuid,uuid) to service_role;
grant execute on function public.eudr_batch_available_quantity_service(uuid) to service_role;
revoke all on function public.eudr_record_batch_transformation_service(uuid,text,uuid,timestamptz,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.eudr_record_batch_transformation_service(uuid,text,uuid,timestamptz,text,text,jsonb) to service_role;