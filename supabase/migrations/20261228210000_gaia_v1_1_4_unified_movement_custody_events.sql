-- GAIA v1.1.4: bridge movement custody transitions into the immutable batch traceability ledger.
-- Movement and warehouse inventory records remain operational ledgers; this migration
-- appends corresponding, immutable batch events in the same transaction.

begin;

create or replace function public.gaia_record_movement_custody_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor_id uuid;
  v_partner_id uuid;
  v_event_type text;
  v_quantity_kg numeric;
  v_occurred_at timestamptz;
  v_idempotency_key text;
begin
  if old.status is not distinct from new.status then
    return new;
  end if;

  case new.status
    when 'in_transit' then
      v_actor_id := new.driver_id;
      v_event_type := 'dispatched';
      v_quantity_kg := new.quantity_kg;
      v_occurred_at := coalesce(new.dispatched_at, now());
    when 'delivered' then
      v_actor_id := new.driver_id;
      v_event_type := 'delivered';
      v_quantity_kg := greatest(coalesce(new.quantity_kg, 0) - coalesce(new.loss_kg, 0), 0);
      v_occurred_at := coalesce(new.arrived_at, now());
    when 'received' then
      v_actor_id := new.receiver_id;
      v_event_type := 'warehouse_received';
      v_quantity_kg := new.receiver_weight_kg;
      v_occurred_at := coalesce(new.received_at, now());
    else
      -- Assignment and unrelated operational statuses are not custody hand-offs.
      return new;
  end case;

  if new.batch_id is null then
    raise exception 'cannot append custody event: movement has no batch';
  end if;
  if v_actor_id is null then
    raise exception 'cannot append custody event: responsible actor is missing';
  end if;
  if v_quantity_kg is null or v_quantity_kg <= 0 then
    raise exception 'cannot append custody event: custody quantity is invalid';
  end if;

  select wc.supply_chain_partner_id
    into v_partner_id
    from public.warehouse_companies wc
   where wc.id = new.warehouse_company_id;

  v_idempotency_key := 'movement:' || new.id::text || ':' || new.status;

  insert into public.gaia_supply_chain_events (
    batch_id,
    event_type,
    actor_id,
    partner_id,
    occurred_at,
    quantity_kg,
    source_system,
    source_record_id,
    idempotency_key,
    public_visible,
    evidence_summary,
    metadata
  ) values (
    new.batch_id,
    v_event_type,
    v_actor_id,
    v_partner_id,
    v_occurred_at,
    v_quantity_kg,
    'gaia-mobile',
    new.id::text,
    v_idempotency_key,
    false,
    jsonb_build_object(
      'has_delivery_proof', new.pod_url is not null,
      'has_arrival_evidence', new.arrival_evidence_url is not null,
      'has_receiver_signature', new.receiver_signature_url is not null
    ),
    jsonb_build_object(
      'movement_id', new.id,
      'movement_status', new.status,
      'driver_id', new.driver_id,
      'receiver_id', new.receiver_id,
      'warehouse_company_id', new.warehouse_company_id,
      'warehouse_unit_id', new.warehouse_unit_id,
      'dispatched_quantity_kg', new.quantity_kg,
      'driver_reported_loss_kg', coalesce(new.loss_kg, 0),
      'driver_loss_reason', new.loss_reason,
      'warehouse_verified_quantity_kg', new.receiver_weight_kg,
      'warehouse_receipt_id', new.receipt_id,
      'origin_location', new.origin_location,
      'destination_location', new.destination_location,
      'arrival_lat', new.arrival_lat,
      'arrival_lon', new.arrival_lon
    )
  )
  on conflict (actor_id, idempotency_key) do nothing;

  return new;
end;
$function$;

drop trigger if exists gaia_movement_custody_event on public.batch_movements;

create trigger gaia_movement_custody_event
after update of status on public.batch_movements
for each row
when (old.status is distinct from new.status)
execute function public.gaia_record_movement_custody_event();

revoke all on function public.gaia_record_movement_custody_event() from public, anon, authenticated;
grant execute on function public.gaia_record_movement_custody_event() to service_role;

commit;
