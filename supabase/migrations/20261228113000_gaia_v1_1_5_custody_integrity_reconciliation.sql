-- GAIA v1.1.5: enforce evidence-backed custody transitions and flag weight variance.
-- Historical records are explicitly unverified; no historical custody events are fabricated.

begin;

alter table public.batch_movements
  add column if not exists custody_integrity_status text not null default 'unverified',
  add column if not exists custody_integrity_issues jsonb not null default '[]'::jsonb;

alter table public.batch_movements
  drop constraint if exists batch_movements_custody_integrity_status_check;
alter table public.batch_movements
  add constraint batch_movements_custody_integrity_status_check
  check (custody_integrity_status in
    ('unverified','pending','delivery_verified','receipt_verified','reconciliation_required'));

-- Existing rows predate the evidence gate. Preserve them, but never represent them as verified.
update public.batch_movements
set custody_integrity_status = 'unverified',
    custody_integrity_issues = jsonb_strip_nulls(jsonb_build_array(
      case when batch_id is null then 'missing_batch_id' end,
      case when driver_id is null then 'missing_driver_id' end,
      case when quantity_kg is null or quantity_kg <= 0 then 'invalid_dispatched_quantity' end,
      case when status in ('delivered','received') and nullif(trim(pod_url),'') is null then 'missing_delivery_proof' end,
      case when status = 'received' and receiver_id is null then 'missing_receiver_id' end,
      case when status = 'received' and (receiver_weight_kg is null or receiver_weight_kg <= 0) then 'missing_verified_weight' end,
      case when status = 'received' and receipt_id is null then 'missing_receipt_id' end,
      case when status = 'received' and nullif(trim(receiver_signature_url),'') is null then 'missing_receiver_signature' end
    ))
where status in ('delivered','received');

create table if not exists public.gaia_movement_reconciliations (
  id uuid primary key default gen_random_uuid(),
  movement_id uuid not null references public.batch_movements(id),
  batch_id uuid not null references public.batches(id),
  dispatched_quantity_kg numeric not null check (dispatched_quantity_kg > 0),
  driver_loss_kg numeric not null default 0 check (driver_loss_kg >= 0),
  driver_delivered_quantity_kg numeric not null check (driver_delivered_quantity_kg > 0),
  warehouse_received_quantity_kg numeric not null check (warehouse_received_quantity_kg > 0),
  variance_kg numeric not null,
  status text not null default 'needs_review'
    check (status in ('needs_review','accepted','rejected','resolved')),
  review_reason text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint gaia_movement_reconciliations_one_per_movement unique (movement_id)
);

alter table public.gaia_movement_reconciliations enable row level security;
revoke all on public.gaia_movement_reconciliations from anon, authenticated;
grant select, insert, update on public.gaia_movement_reconciliations to service_role;

create or replace function public.gaia_guard_custody_integrity()
returns trigger
language plpgsql
set search_path = ''
as $function$
declare
  v_inventory_count integer;
  v_inventory_weight numeric;
begin
  if old.status is not distinct from new.status then
    return new;
  end if;

  if new.status = 'delivered' then
    if new.batch_id is null then raise exception 'custody blocked: batch identity is missing'; end if;
    if new.driver_id is null then raise exception 'custody blocked: assigned driver identity is missing'; end if;
    if new.quantity_kg is null or new.quantity_kg <= 0 then raise exception 'custody blocked: dispatched quantity is invalid'; end if;
    if coalesce(new.loss_kg,0) < 0 or coalesce(new.loss_kg,0) >= new.quantity_kg then
      raise exception 'custody blocked: reported transit loss is invalid';
    end if;
    if coalesce(new.loss_kg,0) > 0 and nullif(trim(coalesce(new.loss_reason,'')),'') is null then
      raise exception 'custody blocked: transit loss reason is required';
    end if;
    if nullif(trim(coalesce(new.pod_url,'')),'') is null then raise exception 'custody blocked: proof of delivery is required'; end if;
    if new.arrived_at is null or nullif(trim(coalesce(new.arrival_evidence_url,'')),'') is null then
      raise exception 'custody blocked: timestamped arrival evidence is required';
    end if;
    if new.warehouse_company_id is null or new.warehouse_unit_id is null or new.assigned_receiver_id is null then
      raise exception 'custody blocked: verified warehouse, unit and receiver assignment are required';
    end if;
    new.custody_integrity_status := 'delivery_verified';
    new.custody_integrity_issues := '[]'::jsonb;

  elsif new.status = 'received' then
    if new.batch_id is null or new.driver_id is null then raise exception 'receipt blocked: batch and driver identities are required'; end if;
    if new.receiver_id is null or new.receiver_id is distinct from new.assigned_receiver_id then
      raise exception 'receipt blocked: receiving actor does not match the assigned receiver';
    end if;
    if new.receiver_weight_kg is null or new.receiver_weight_kg <= 0 then
      raise exception 'receipt blocked: warehouse verified weight must be positive';
    end if;
    if new.receipt_id is null then raise exception 'receipt blocked: inventory receipt identifier is required'; end if;
    if nullif(trim(coalesce(new.receiver_signature_url,'')),'') is null then
      raise exception 'receipt blocked: signed receipt evidence is required';
    end if;
    if new.received_at is null then raise exception 'receipt blocked: receipt timestamp is required'; end if;

    select count(*), coalesce(sum(l.quantity_delta_kg),0)
      into v_inventory_count, v_inventory_weight
      from public.gaia_warehouse_inventory_ledger l
     where l.id = new.receipt_id
       and l.movement_id = new.id
       and l.batch_id = new.batch_id
       and l.event_type = 'receipt';

    if v_inventory_count <> 1 or v_inventory_weight <> new.receiver_weight_kg then
      raise exception 'receipt blocked: warehouse inventory ledger does not match the verified receipt';
    end if;

    new.custody_integrity_status := 'receipt_verified';
    new.custody_integrity_issues := '[]'::jsonb;
  end if;

  return new;
end;
$function$;

drop trigger if exists gaia_guard_custody_integrity on public.batch_movements;
create trigger gaia_guard_custody_integrity
before update of status on public.batch_movements
for each row
when (old.status is distinct from new.status)
execute function public.gaia_guard_custody_integrity();

create or replace function public.gaia_record_movement_weight_reconciliation()
returns trigger
language plpgsql
set search_path = ''
as $function$
declare
  v_driver_delivered numeric;
begin
  if old.status is distinct from 'received' and new.status = 'received' then
    v_driver_delivered := new.quantity_kg - coalesce(new.loss_kg,0);

    if new.receiver_weight_kg is distinct from v_driver_delivered then
      insert into public.gaia_movement_reconciliations (
        movement_id, batch_id, dispatched_quantity_kg, driver_loss_kg,
        driver_delivered_quantity_kg, warehouse_received_quantity_kg, variance_kg
      ) values (
        new.id, new.batch_id, new.quantity_kg, coalesce(new.loss_kg,0),
        v_driver_delivered, new.receiver_weight_kg,
        new.receiver_weight_kg - v_driver_delivered
      )
      on conflict (movement_id) do nothing;

      update public.batch_movements
         set custody_integrity_status = 'reconciliation_required',
             custody_integrity_issues = jsonb_build_array('warehouse_driver_weight_variance')
       where id = new.id;
    end if;
  end if;
  return new;
end;
$function$;

revoke all on function public.gaia_guard_custody_integrity() from public, anon, authenticated;
revoke all on function public.gaia_record_movement_weight_reconciliation() from public, anon, authenticated;

drop trigger if exists gaia_record_movement_weight_reconciliation on public.batch_movements;
create trigger gaia_record_movement_weight_reconciliation
after update of status on public.batch_movements
for each row
when (old.status is distinct from new.status)
execute function public.gaia_record_movement_weight_reconciliation();

commit;
