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
 if p_container_id is not null then
  if exists(select 1 from public.container_batches cb where cb.batch_id in(select (x->>'batch_id')::uuid from jsonb_array_elements(p_lines) x) and cb.container_id<>p_container_id) then raise exception 'batch_already_assigned_to_another_container';end if;
  insert into public.container_batches(container_id,batch_id) select p_container_id,(x->>'batch_id')::uuid from jsonb_array_elements(p_lines) x on conflict(container_id,batch_id) do nothing;
 end if;
 insert into public.eudr_shipment_events(shipment_id,actor_id,event_type,occurred_at,source_type,notes) values(v_id,p_actor_id,'created',now(),'operator_recorded','Shipment created with batch allocation');
 return v_id;
end $$;
revoke all on function public.eudr_create_shipment_service(uuid,text,uuid,uuid,uuid,text,text,text,numeric,timestamptz,text,jsonb) from public,anon,authenticated;
grant execute on function public.eudr_create_shipment_service(uuid,text,uuid,uuid,uuid,text,text,text,numeric,timestamptz,text,jsonb) to service_role;