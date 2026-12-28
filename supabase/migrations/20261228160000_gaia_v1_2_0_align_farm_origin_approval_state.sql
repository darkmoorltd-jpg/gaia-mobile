
-- Align traceability origin eligibility with the existing farm-boundary review lifecycle.
-- The authoritative admin review RPC writes boundary_status='approved', not 'verified'.
CREATE OR REPLACE FUNCTION public.gaia_guard_batch_verified_origin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
declare farm public.farmer_farms%rowtype;
begin
  if new.source_farm_id is null then
    raise exception using errcode='23514', message='Batch creation/update blocked: a reviewed farm-origin link is mandatory';
  end if;
  select * into farm from public.farmer_farms where id=new.source_farm_id;
  if not found then
    raise exception using errcode='23503', message='Batch source farm does not exist';
  end if;
  if farm.boundary_status <> 'approved' or farm.boundary_verified_at is null or farm.boundary_verified_by is null
     or farm.polygon_geojson is null or farm.polygon_area_hectares is null or farm.polygon_area_hectares <= 0 then
    raise exception using errcode='23514', message='Batch source farm must have an approved boundary, reviewer, timestamp and positive mapped area';
  end if;
  if new.farmer_id is distinct from farm.farmer_user_id then
    raise exception using errcode='23514', message='Batch farmer must own the linked source farm';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.gaia_guard_movement_batch_origin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
begin
  if not exists (
    select 1 from public.batches b
    join public.farmer_farms f on f.id=b.source_farm_id
    where b.id=new.batch_id and f.boundary_status='approved'
      and f.boundary_verified_at is not null and f.boundary_verified_by is not null
      and f.polygon_geojson is not null and f.polygon_area_hectares>0
      and b.farmer_id=f.farmer_user_id
  ) then
    raise exception using errcode='23514',message='Movement blocked: batch does not have an approved farm origin';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.gaia_guard_referenced_farm_origin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
begin
  if exists(select 1 from public.batches b where b.source_farm_id=old.id)
     and (new.boundary_status <> 'approved' or new.boundary_verified_at is null
       or new.boundary_verified_by is null or new.polygon_geojson is null
       or new.polygon_area_hectares is null or new.polygon_area_hectares<=0) then
    raise exception using errcode='23514',message='Farm origin cannot be invalidated while traceability batches reference it';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.gaia_admin_shipment_acceptance_preflight(
  p_batch_id uuid DEFAULT NULL,
  p_driver_id uuid DEFAULT NULL,
  p_warehouse_company_id uuid DEFAULT NULL,
  p_warehouse_unit_id uuid DEFAULT NULL,
  p_receiver_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
declare v_checks jsonb; v_blockers text[]; v_ready boolean;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'admin only' using errcode='42501';
  end if;
  v_checks := jsonb_build_object(
    'batch_selected',p_batch_id is not null,
    'batch_exists',exists(select 1 from public.batches b where b.id=p_batch_id),
    'batch_has_approved_origin_link',exists(
      select 1 from public.batches b join public.farmer_farms f on f.id=b.source_farm_id
      where b.id=p_batch_id and f.boundary_status='approved' and f.boundary_verified_at is not null
        and f.boundary_verified_by is not null and f.polygon_geojson is not null
        and f.polygon_area_hectares>0 and b.farmer_id=f.farmer_user_id),
    'driver_selected',p_driver_id is not null,
    'driver_profile_active',exists(select 1 from public.driver_profiles d where d.user_id=p_driver_id and d.status in ('approved','active')),
    'driver_due_diligence_passed',coalesce(public.driver_due_diligence_dispatch_eligible(p_driver_id),false),
    'warehouse_selected',p_warehouse_company_id is not null,
    'warehouse_approved_paid_cac_verified',exists(
      select 1 from public.warehouse_companies w join public.gaia_supply_chain_partners sp
      on sp.id=w.supply_chain_partner_id and sp.partner_type='warehouse_operator' and sp.verification_status='verified'
      where w.id=p_warehouse_company_id and w.verification_status='approved'
      and w.registration_fee_paid_at is not null and coalesce(w.registration_fee_amount,0)>=20000 and w.cac_verified_at is not null),
    'warehouse_unit_active',exists(select 1 from public.warehouse_units u where u.id=p_warehouse_unit_id and u.company_id=p_warehouse_company_id and u.status='active'),
    'receiver_selected',p_receiver_id is not null,
    'receiver_has_active_membership',exists(select 1 from public.gaia_warehouse_receiver_memberships m where m.warehouse_company_id=p_warehouse_company_id and m.user_id=p_receiver_id and m.is_active=true)
  );
  select coalesce(array_agg(k order by k),array[]::text[]) into v_blockers
  from jsonb_each(v_checks) e(k,v) where v='false'::jsonb;
  v_ready := cardinality(v_blockers)=0;
  return jsonb_build_object('ready',v_ready,'status',case when v_ready then 'ready_for_real_shipment' else 'blocked' end,
    'checked_at',now(),'checks',v_checks,'blockers',to_jsonb(v_blockers),
    'warning','A passing preflight is not proof of physical shipment, delivery, or warehouse receipt. Evidence must be captured during the real workflow.');
end $function$;

COMMENT ON FUNCTION public.gaia_guard_batch_verified_origin() IS
'Requires a farm boundary approved by the existing Ministry review workflow before batch creation.';
COMMENT ON FUNCTION public.gaia_admin_shipment_acceptance_preflight(uuid,uuid,uuid,uuid,uuid) IS
'Shipment preflight aligned to farmer_farms.boundary_status=approved; passing is not evidence of physical shipment.';
