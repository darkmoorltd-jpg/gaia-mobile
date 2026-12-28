-- Ensure custody validation is independent of alphabetical trigger execution order.
begin;

create or replace function public.gaia_guard_custody_integrity()
returns trigger
language plpgsql
set search_path = ''
as $function$
declare
  v_inventory_count integer;
  v_inventory_weight numeric;
begin
  if old.status is not distinct from new.status then return new; end if;

  if new.status = 'delivered' then
    -- Materialize the same arrival evidence as the legacy arrival guard before validation.
    new.arrived_at := coalesce(new.arrived_at, now());
    new.arrival_evidence_url := coalesce(
      nullif(trim(coalesce(new.arrival_evidence_url,'')), ''),
      nullif(trim(coalesce(new.pod_url,'')), '')
    );

    if new.batch_id is null then raise exception 'custody blocked: batch identity is missing'; end if;
    if new.driver_id is null then raise exception 'custody blocked: assigned driver identity is missing'; end if;
    if new.quantity_kg is null or new.quantity_kg <= 0 then raise exception 'custody blocked: dispatched quantity is invalid'; end if;
    if coalesce(new.loss_kg,0) < 0 or coalesce(new.loss_kg,0) >= new.quantity_kg then raise exception 'custody blocked: reported transit loss is invalid'; end if;
    if coalesce(new.loss_kg,0) > 0 and nullif(trim(coalesce(new.loss_reason,'')),'') is null then raise exception 'custody blocked: transit loss reason is required'; end if;
    if nullif(trim(coalesce(new.pod_url,'')),'') is null then raise exception 'custody blocked: proof of delivery is required'; end if;
    if new.arrived_at is null or new.arrival_evidence_url is null then raise exception 'custody blocked: timestamped arrival evidence is required'; end if;
    if new.warehouse_company_id is null or new.warehouse_unit_id is null or new.assigned_receiver_id is null then raise exception 'custody blocked: verified warehouse, unit and receiver assignment are required'; end if;
    new.custody_integrity_status := 'delivery_verified';
    new.custody_integrity_issues := '[]'::jsonb;

  elsif new.status = 'received' then
    if new.batch_id is null or new.driver_id is null then raise exception 'receipt blocked: batch and driver identities are required'; end if;
    if new.receiver_id is null or new.receiver_id is distinct from new.assigned_receiver_id then raise exception 'receipt blocked: receiving actor does not match the assigned receiver'; end if;
    if new.receiver_weight_kg is null or new.receiver_weight_kg <= 0 then raise exception 'receipt blocked: warehouse verified weight must be positive'; end if;
    if new.receipt_id is null then raise exception 'receipt blocked: inventory receipt identifier is required'; end if;
    if nullif(trim(coalesce(new.receiver_signature_url,'')),'') is null then raise exception 'receipt blocked: signed receipt evidence is required'; end if;
    if new.received_at is null then raise exception 'receipt blocked: receipt timestamp is required'; end if;

    select count(*), coalesce(sum(l.quantity_delta_kg),0)
      into v_inventory_count, v_inventory_weight
      from public.gaia_warehouse_inventory_ledger l
     where l.id = new.receipt_id and l.movement_id = new.id
       and l.batch_id = new.batch_id and l.event_type = 'receipt';

    if v_inventory_count <> 1 or v_inventory_weight <> new.receiver_weight_kg then
      raise exception 'receipt blocked: warehouse inventory ledger does not match the verified receipt';
    end if;
    new.custody_integrity_status := 'receipt_verified';
    new.custody_integrity_issues := '[]'::jsonb;
  end if;
  return new;
end;
$function$;

commit;
