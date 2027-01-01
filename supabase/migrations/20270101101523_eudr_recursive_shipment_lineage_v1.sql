create or replace function public.eudr_get_shipment_lineage_service(p_actor_id uuid,p_shipment_id uuid) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_result jsonb;
begin
 if coalesce(current_setting('request.jwt.claim.role',true),'')<>'service_role' and coalesce((current_setting('request.jwt.claims',true)::jsonb->>'role'),'')<>'service_role' then raise exception 'service_role_required';end if;
 if not exists(select 1 from public.eudr_shipments s where s.id=p_shipment_id and s.owner_id=p_actor_id) then raise exception 'shipment_not_found_or_forbidden';end if;
 with recursive ancestry(batch_id,depth,path) as (
  select sl.batch_id,0,array[sl.batch_id] from public.eudr_shipment_batch_lines sl where sl.shipment_id=p_shipment_id
  union all
  select in_line.batch_id,a.depth+1,a.path||in_line.batch_id
  from ancestry a
  join public.eudr_batch_transformation_lines out_line on out_line.batch_id=a.batch_id and out_line.direction='output'
  join public.eudr_batch_transformation_lines in_line on in_line.transformation_id=out_line.transformation_id and in_line.direction='input'
  where a.depth<20 and not in_line.batch_id=any(a.path)
 ), ids as (select distinct batch_id from ancestry)
 select jsonb_build_object(
  'shipment',(select to_jsonb(s)-'owner_id' from public.eudr_shipments s where s.id=p_shipment_id),
  'shipment_lines',coalesce((select jsonb_agg(jsonb_build_object('batch_id',sl.batch_id,'batch_code',b.batch_code,'quantity_kg',sl.quantity_kg) order by b.batch_code) from public.eudr_shipment_batch_lines sl join public.batches b on b.id=sl.batch_id where sl.shipment_id=p_shipment_id),'[]'::jsonb),
  'origin_batches',coalesce((select jsonb_agg(jsonb_build_object('batch_id',b.id,'batch_code',b.batch_code,'crop_name',b.crop_name,'harvest_date',b.harvest_date,'quantity_kg',b.quantity_kg,'verified_weight_kg',b.verified_weight_kg,'farm_id',f.id,'farm_name',f.name,'state',f.state,'lga',f.lga,'country_code',f.country_code,'boundary',f.boundary,'centroid_lat',f.centroid_lat,'centroid_lng',f.centroid_lng,'gps_traced',f.gps_traced,'farm_last_verified_at',f.last_verified_at,'supplier_links',(select coalesce(jsonb_agg(jsonb_build_object('supplier_id',sp.id,'legal_name',sp.legal_name,'supplier_type',sp.supplier_type)),'[]'::jsonb) from public.eudr_supplier_farm_links l join public.eudr_suppliers sp on sp.id=l.supplier_id where l.farm_id=f.id and l.status='active')) order by b.harvest_date,b.id) from ids join public.batches b on b.id=ids.batch_id left join public.farms f on f.id=b.source_farm_id),'[]'::jsonb),
  'transformations',coalesce((select jsonb_agg(jsonb_build_object('transformation_id',t.id,'type',t.transformation_type,'facility_supplier_id',t.facility_supplier_id,'occurred_at',t.occurred_at,'loss_reason',t.loss_reason,'notes',t.notes,'lines',(select coalesce(jsonb_agg(jsonb_build_object('batch_id',ln.batch_id,'direction',ln.direction,'quantity_kg',ln.quantity_kg)),'[]'::jsonb) from public.eudr_batch_transformation_lines ln where ln.transformation_id=t.id))) from public.eudr_batch_transformations t where exists(select 1 from public.eudr_batch_transformation_lines tl join ids on ids.batch_id=tl.batch_id where tl.transformation_id=t.id)),'[]'::jsonb),
  'batch_custody_events',coalesce((select jsonb_agg(jsonb_build_object('event_id',e.id,'batch_id',e.batch_id,'supplier_id',e.supplier_id,'event_type',e.event_type,'quantity_kg',e.quantity_kg,'occurred_at',e.occurred_at,'location',e.location,'reference_code',e.reference_code,'evidence_id',e.evidence_id,'source_type',e.source_type,'notes',e.notes,'recorded_by',e.recorded_by,'recorded_at',e.recorded_at) order by e.occurred_at) from public.eudr_batch_custody_events e join ids on ids.batch_id=e.batch_id),'[]'::jsonb),
  'shipment_events',coalesce((select jsonb_agg(jsonb_build_object('event_id',e.id,'event_type',e.event_type,'occurred_at',e.occurred_at,'location',e.location,'reference_code',e.reference_code,'evidence_id',e.evidence_id,'source_type',e.source_type,'notes',e.notes) order by e.occurred_at) from public.eudr_shipment_events e where e.shipment_id=p_shipment_id),'[]'::jsonb),
  'lineage_depth_limit',20,'generated_at',now()
 ) into v_result;
 return v_result;
end $$;
revoke all on function public.eudr_get_shipment_lineage_service(uuid,uuid) from public,anon,authenticated;
grant execute on function public.eudr_get_shipment_lineage_service(uuid,uuid) to service_role;