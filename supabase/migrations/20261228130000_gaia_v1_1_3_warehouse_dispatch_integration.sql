-- GAIA v1.1.3 — Warehouse Assignment Console & End-to-End Dispatch Integration
-- Production migration applied through Supabase MCP. This file preserves the deployed schema change in source control.

create or replace function public.gaia_assign_movement_to_warehouse(
  p_movement_id uuid,p_warehouse_company_id uuid,p_warehouse_unit_id uuid,p_receiver_id uuid
)
returns void language plpgsql security definer set search_path = ''
as $function$
declare v_m public.batch_movements%rowtype; v_wc public.warehouse_companies%rowtype;
        v_wu public.warehouse_units%rowtype; v_batch public.batches%rowtype;
begin
  if (select auth.uid()) is null then raise exception 'authentication required' using errcode='42501'; end if;
  select * into v_m from public.batch_movements where id=p_movement_id for update;
  if not found then raise exception 'movement not found'; end if;
  select * into v_batch from public.batches where id=v_m.batch_id;
  if not found or (v_batch.farmer_id <> (select auth.uid()) and not public.is_admin()) then
    raise exception 'only the batch owner or platform admin can assign destination' using errcode='42501';
  end if;
  if v_m.status <> 'assigned' or v_m.dispatched_at is not null or v_m.received_at is not null
     or v_m.warehouse_company_id is not null or v_m.warehouse_unit_id is not null
     or v_m.assigned_receiver_id is not null then
    raise exception 'destination can only be assigned once, before trip departure';
  end if;
  select * into v_wc from public.warehouse_companies where id=p_warehouse_company_id for share;
  select * into v_wu from public.warehouse_units where id=p_warehouse_unit_id for share;
  if v_wc.id is null or v_wu.id is null or v_wu.company_id <> v_wc.id then
    raise exception 'warehouse unit does not belong to selected company';
  end if;
  if v_wc.verification_status <> 'verified' or not exists (
    select 1 from public.gaia_supply_chain_partners sp
    where sp.id=v_wc.supply_chain_partner_id and sp.user_id=v_wc.owner_id
      and sp.partner_type='warehouse_operator' and sp.verification_status='verified'
  ) then raise exception 'destination warehouse is not fully verified'; end if;
  if v_wu.status is distinct from 'active' then raise exception 'warehouse unit is not active'; end if;
  if p_receiver_id is distinct from v_wc.owner_id and not exists (
    select 1 from public.gaia_warehouse_receiver_memberships m
    where m.warehouse_company_id=v_wc.id and m.user_id=p_receiver_id and m.is_active=true
  ) then raise exception 'receiver is not authorized for this warehouse' using errcode='42501'; end if;
  update public.batch_movements set warehouse_company_id=v_wc.id,warehouse_unit_id=v_wu.id,
    assigned_receiver_id=p_receiver_id where id=v_m.id;
end;
$function$;

create or replace function public.accept_dispatch_offer(p_offer_id uuid)
returns json language plpgsql security definer set search_path = ''
as $function$
declare v_offer public.dispatch_offers%rowtype; v_mv public.batch_movements%rowtype; v_batch public.batches%rowtype;
begin
  if (select auth.uid()) is null then raise exception 'authentication required' using errcode='42501'; end if;
  select * into v_offer from public.dispatch_offers where id=p_offer_id for update;
  if not found then raise exception 'offer not found'; end if;
  if v_offer.driver_id <> (select auth.uid()) then raise exception 'not your offer' using errcode='42501'; end if;
  if v_offer.status <> 'pending' then raise exception 'offer no longer available'; end if;
  if v_offer.expires_at < now() then
    update public.dispatch_offers set status='expired',responded_at=now() where id=p_offer_id;
    raise exception 'offer expired';
  end if;
  select * into v_mv from public.batch_movements where id=v_offer.movement_id for update;
  if v_mv.status not in ('open','pending','offered') then raise exception 'movement no longer available'; end if;
  if v_mv.driver_id is not null and v_mv.driver_id <> (select auth.uid()) then raise exception 'already assigned'; end if;
  update public.batch_movements set driver_id=(select auth.uid()),status='assigned',dispatched_at=null where id=v_mv.id;
  update public.dispatch_offers set status='accepted',responded_at=now() where id=p_offer_id;
  update public.dispatch_offers set status='rejected',responded_at=now()
    where movement_id=v_mv.id and id<>p_offer_id and status='pending';
  select * into v_batch from public.batches where id=v_mv.batch_id;
  if v_batch.farmer_id is not null then
    perform public.send_notification(v_batch.farmer_id,'driver_assigned','Driver assigned to your batch',
      'A driver has accepted the delivery for '||v_batch.batch_code||' ('||v_batch.crop_name||').',
      jsonb_build_object('kind','batch','batch_id',v_batch.id,'movement_id',v_mv.id,'route','/trace-batch?id='||v_batch.batch_code),
      'driver_assigned_'||v_mv.id);
  end if;
  return json_build_object('ok',true,'movement_id',v_mv.id);
end;
$function$;

create or replace function public.gaia_guard_movement_departure()
returns trigger language plpgsql security invoker set search_path = ''
as $function$
begin
  if old.status is distinct from 'in_transit' and new.status='in_transit' then
    if new.driver_id is distinct from (select auth.uid()) then
      raise exception 'only the assigned driver can start this movement' using errcode='42501';
    end if;
    if new.warehouse_company_id is null or new.warehouse_unit_id is null or new.assigned_receiver_id is null then
      raise exception 'verified warehouse, unit and receiver assignment required before departure';
    end if;
    if new.dispatched_at is null then new.dispatched_at:=now(); end if;
  end if;
  return new;
end;
$function$;
drop trigger if exists gaia_movement_departure_guard on public.batch_movements;
create trigger gaia_movement_departure_guard before update of status on public.batch_movements
for each row execute function public.gaia_guard_movement_departure();

create or replace function public.start_trip(p_movement_id uuid)
returns json language plpgsql security definer set search_path = ''
as $function$
declare v_m public.batch_movements%rowtype;
begin
  if (select auth.uid()) is null then raise exception 'authentication required' using errcode='42501'; end if;
  select * into v_m from public.batch_movements where id=p_movement_id for update;
  if not found then raise exception 'movement not found'; end if;
  if v_m.driver_id is distinct from (select auth.uid()) then raise exception 'not the assigned driver' using errcode='42501'; end if;
  if v_m.status <> 'assigned' then raise exception 'movement is not awaiting departure'; end if;
  if v_m.warehouse_company_id is null or v_m.warehouse_unit_id is null or v_m.assigned_receiver_id is null then
    raise exception 'warehouse destination must be assigned before departure';
  end if;
  update public.batch_movements set status='in_transit',dispatched_at=now() where id=v_m.id;
  return json_build_object('ok',true,'movement_id',v_m.id,'status','in_transit');
end;
$function$;

create or replace function public.deliver_trip(p_movement_id uuid,p_weight numeric,p_loss_reason text,p_pod_url text)
returns json language plpgsql security definer set search_path = ''
as $function$
declare v_m public.batch_movements%rowtype;
begin
  if (select auth.uid()) is null then raise exception 'authentication required' using errcode='42501'; end if;
  select * into v_m from public.batch_movements where id=p_movement_id for update;
  if not found then raise exception 'movement not found'; end if;
  if v_m.driver_id is distinct from (select auth.uid()) then raise exception 'not the assigned driver' using errcode='42501'; end if;
  if v_m.status <> 'in_transit' then raise exception 'movement is not in transit'; end if;
  if v_m.warehouse_company_id is null or v_m.warehouse_unit_id is null or v_m.assigned_receiver_id is null then
    raise exception 'warehouse assignment missing';
  end if;
  if p_weight is null or p_weight<=0 or p_weight>v_m.quantity_kg then
    raise exception 'delivery weight must be positive and cannot exceed dispatched quantity';
  end if;
  if p_weight<v_m.quantity_kg and nullif(trim(coalesce(p_loss_reason,'')),'') is null then
    raise exception 'loss reason required when delivered weight is below dispatched quantity';
  end if;
  if nullif(trim(coalesce(p_pod_url,'')),'') is null then raise exception 'proof-of-delivery evidence required'; end if;
  update public.batch_movements set status='delivered',loss_kg=greatest(v_m.quantity_kg-p_weight,0),
    loss_reason=nullif(trim(coalesce(p_loss_reason,'')),''),pod_url=trim(p_pod_url) where id=v_m.id;
  return json_build_object('ok',true,'movement_id',v_m.id,'status','delivered');
end;
$function$;

revoke all on function public.gaia_assign_movement_to_warehouse(uuid,uuid,uuid,uuid) from public,anon;
revoke all on function public.accept_dispatch_offer(uuid) from public,anon;
revoke all on function public.start_trip(uuid) from public,anon;
revoke all on function public.deliver_trip(uuid,numeric,text,text) from public,anon;
revoke all on function public.gaia_guard_movement_departure() from public,anon,authenticated;
grant execute on function public.gaia_assign_movement_to_warehouse(uuid,uuid,uuid,uuid) to authenticated,service_role;
grant execute on function public.accept_dispatch_offer(uuid) to authenticated,service_role;
grant execute on function public.start_trip(uuid) to authenticated,service_role;
grant execute on function public.deliver_trip(uuid,numeric,text,text) to authenticated,service_role;
