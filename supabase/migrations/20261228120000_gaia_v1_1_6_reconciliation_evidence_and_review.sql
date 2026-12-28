-- GAIA v1.1.6: persist variance evidence with warehouse receipt and govern review decisions.
begin;

alter table public.batch_movements
  add column if not exists weight_variance_reason text,
  add column if not exists weight_variance_evidence_url text;

alter table public.gaia_movement_reconciliations
  add column if not exists variance_reason text,
  add column if not exists variance_evidence_url text;

create table if not exists public.gaia_movement_reconciliation_audit (
  id uuid primary key default gen_random_uuid(),
  reconciliation_id uuid not null references public.gaia_movement_reconciliations(id),
  movement_id uuid not null references public.batch_movements(id),
  actor_id uuid not null,
  action text not null check (action in ('review_accepted','review_rejected','review_resolved')),
  previous_status text not null,
  new_status text not null,
  reason text not null check (length(trim(reason)) >= 10),
  evidence_url text,
  snapshot jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.gaia_movement_reconciliation_audit enable row level security;
revoke all on public.gaia_movement_reconciliation_audit from public, anon, authenticated;
grant select, insert on public.gaia_movement_reconciliation_audit to service_role;

create or replace function public.gaia_prevent_reconciliation_audit_mutation()
returns trigger language plpgsql set search_path = ''
as $$
begin
  raise exception 'reconciliation audit is append-only';
end;
$$;

revoke all on function public.gaia_prevent_reconciliation_audit_mutation() from public, anon, authenticated;
drop trigger if exists gaia_reconciliation_audit_immutable on public.gaia_movement_reconciliation_audit;
create trigger gaia_reconciliation_audit_immutable
before update or delete on public.gaia_movement_reconciliation_audit
for each row execute function public.gaia_prevent_reconciliation_audit_mutation();

create or replace function public.gaia_record_movement_weight_reconciliation()
returns trigger language plpgsql set search_path = ''
as $$
declare v_driver_delivered numeric;
begin
  if old.status is distinct from 'received' and new.status = 'received' then
    v_driver_delivered := new.quantity_kg - coalesce(new.loss_kg,0);
    if new.receiver_weight_kg is distinct from v_driver_delivered then
      if length(trim(coalesce(new.weight_variance_reason,''))) < 10
         or nullif(trim(coalesce(new.weight_variance_evidence_url,'')),'') is null then
        raise exception 'receipt blocked: a weight discrepancy requires a reason of at least 10 characters and evidence';
      end if;

      insert into public.gaia_movement_reconciliations (
        movement_id,batch_id,dispatched_quantity_kg,driver_loss_kg,
        driver_delivered_quantity_kg,warehouse_received_quantity_kg,variance_kg,
        variance_reason,variance_evidence_url
      ) values (
        new.id,new.batch_id,new.quantity_kg,coalesce(new.loss_kg,0),
        v_driver_delivered,new.receiver_weight_kg,
        new.receiver_weight_kg-v_driver_delivered,
        trim(new.weight_variance_reason),trim(new.weight_variance_evidence_url)
      ) on conflict (movement_id) do nothing;

      update public.batch_movements
         set custody_integrity_status='reconciliation_required',
             custody_integrity_issues=jsonb_build_array('warehouse_driver_weight_variance')
       where id=new.id;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.gaia_record_movement_weight_reconciliation() from public, anon, authenticated;

-- New receipt RPC: discrepancy reason and evidence are collected before inventory posting.
drop function if exists public.gaia_receive_warehouse_movement(uuid,numeric,text,text);
create function public.gaia_receive_warehouse_movement(
  p_movement_id uuid,
  p_verified_weight_kg numeric,
  p_signature_evidence_url text,
  p_idempotency_key text,
  p_variance_reason text default null,
  p_variance_evidence_url text default null
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_m public.batch_movements%rowtype;
  v_wc public.warehouse_companies%rowtype;
  v_wu public.warehouse_units%rowtype;
  v_balance numeric(14,3);
  v_receipt_id uuid;
  v_exp numeric;
  v_payout numeric;
  v_driver_delivered numeric;
begin
  if (select auth.uid()) is null then raise exception 'authentication required' using errcode='42501'; end if;
  if p_verified_weight_kg is null or p_verified_weight_kg <= 0 or p_verified_weight_kg > 100000000 then
    raise exception 'verified weight must be positive and within supported bounds';
  end if;
  if p_signature_evidence_url is null or length(trim(p_signature_evidence_url)) < 8 then
    raise exception 'signed receipt evidence is required';
  end if;
  if p_idempotency_key is null or length(trim(p_idempotency_key)) < 16 or length(p_idempotency_key) > 160 then
    raise exception 'a valid idempotency key is required';
  end if;

  select * into v_m from public.batch_movements where id=p_movement_id for update;
  if not found then raise exception 'movement not found'; end if;

  if v_m.status='received' and v_m.receipt_id is not null then
    select id into v_receipt_id from public.gaia_warehouse_inventory_ledger where movement_id=v_m.id;
    if v_receipt_id is not null and exists (
      select 1 from public.gaia_warehouse_inventory_ledger
      where movement_id=v_m.id and idempotency_key=p_idempotency_key
    ) then return v_receipt_id; end if;
    raise exception 'movement has already been received';
  end if;

  if v_m.status <> 'delivered' or v_m.arrived_at is null or v_m.arrival_evidence_url is null then
    raise exception 'verified arrival is required before receipt';
  end if;
  if v_m.assigned_receiver_id is distinct from (select auth.uid()) then
    raise exception 'receipt user is not the receiver assigned to this cargo' using errcode='42501';
  end if;

  v_driver_delivered := v_m.quantity_kg-coalesce(v_m.loss_kg,0);
  if p_verified_weight_kg is distinct from v_driver_delivered then
    if length(trim(coalesce(p_variance_reason,''))) < 10 then
      raise exception 'weight discrepancy reason must contain at least 10 characters';
    end if;
    if nullif(trim(coalesce(p_variance_evidence_url,'')),'') is null then
      raise exception 'weight discrepancy evidence is required';
    end if;
  elsif nullif(trim(coalesce(p_variance_reason,'')),'') is not null
        or nullif(trim(coalesce(p_variance_evidence_url,'')),'') is not null then
    raise exception 'variance reason and evidence must only be supplied when weights differ';
  end if;

  select * into v_wc from public.warehouse_companies where id=v_m.warehouse_company_id for share;
  select * into v_wu from public.warehouse_units where id=v_m.warehouse_unit_id for update;
  if v_wc.id is null or v_wu.id is null or v_wu.company_id <> v_wc.id then raise exception 'assigned warehouse destination is invalid'; end if;
  if v_wc.verification_status <> 'approved' or v_wc.registration_fee_paid_at is null
     or not exists (
       select 1 from public.gaia_supply_chain_partners sp
       where sp.id=v_wc.supply_chain_partner_id and sp.user_id=v_wc.owner_id
         and sp.partner_type='warehouse_operator' and sp.verification_status='verified'
     ) then raise exception 'warehouse verification is no longer valid'; end if;
  if (select auth.uid()) <> v_wc.owner_id and not exists (
    select 1 from public.gaia_warehouse_receiver_memberships m
    where m.warehouse_company_id=v_wc.id and m.user_id=(select auth.uid()) and m.is_active=true
  ) then raise exception 'receiver membership is no longer active' using errcode='42501'; end if;

  insert into public.gaia_warehouse_inventory_balances(warehouse_unit_id,batch_id,quantity_kg)
  values(v_wu.id,v_m.batch_id,0) on conflict (warehouse_unit_id,batch_id) do nothing;
  select quantity_kg into v_balance from public.gaia_warehouse_inventory_balances
  where warehouse_unit_id=v_wu.id and batch_id=v_m.batch_id for update;
  v_balance := v_balance+p_verified_weight_kg;

  insert into public.gaia_warehouse_inventory_ledger(
    movement_id,warehouse_company_id,warehouse_unit_id,batch_id,event_type,
    quantity_delta_kg,quantity_after_kg,actor_id,idempotency_key,evidence_url,metadata
  ) values (
    v_m.id,v_wc.id,v_wu.id,v_m.batch_id,'receipt',p_verified_weight_kg,v_balance,
    (select auth.uid()),p_idempotency_key,p_signature_evidence_url,
    jsonb_build_object(
      'driver_reported_weight_kg',v_driver_delivered,
      'warehouse_verified_weight_kg',p_verified_weight_kg,
      'weight_variance_kg',p_verified_weight_kg-v_driver_delivered,
      'arrival_evidence_url',v_m.arrival_evidence_url,
      'variance_reason',nullif(trim(coalesce(p_variance_reason,'')),''),
      'variance_evidence_url',nullif(trim(coalesce(p_variance_evidence_url)),'')
    )
  ) returning id into v_receipt_id;

  update public.gaia_warehouse_inventory_balances
     set quantity_kg=v_balance,updated_at=now()
   where warehouse_unit_id=v_wu.id and batch_id=v_m.batch_id;

  update public.batch_movements
     set status='received',receiver_id=(select auth.uid()),
         receiver_weight_kg=p_verified_weight_kg,
         receiver_signature_url=p_signature_evidence_url,received_at=now(),
         receipt_id=v_receipt_id,
         weight_variance_reason=nullif(trim(coalesce(p_variance_reason,'')),''),
         weight_variance_evidence_url=nullif(trim(coalesce(p_variance_evidence_url,'')),'')
   where id=v_m.id;

  select coalesce(sum(amount_naira),0) into v_exp from public.trip_expenses where movement_id=v_m.id;
  v_payout := coalesce(v_m.delivery_fee,0)-coalesce(v_m.gaia_commission,0)-v_exp;
  if v_m.driver_id is not null and v_payout>0 and not exists (
    select 1 from public.payout_transfers where movement_id=v_m.id and status='pending'
  ) then
    insert into public.payout_transfers(recipient_type,recipient_id,movement_id,amount_naira,status,initiated_by,created_at)
    values('driver',v_m.driver_id,v_m.id,v_payout,'pending',(select auth.uid()),now());
  end if;
  return v_receipt_id;
end;
$$;

revoke all on function public.gaia_receive_warehouse_movement(uuid,numeric,text,text,text,text) from public,anon;
grant execute on function public.gaia_receive_warehouse_movement(uuid,numeric,text,text,text,text) to authenticated,service_role;

create or replace function public.gaia_admin_review_movement_reconciliation(
  p_reconciliation_id uuid,p_decision text,p_reason text,p_evidence_url text default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v_case public.gaia_movement_reconciliations%rowtype; v_next text;
begin
  if (select auth.uid()) is null or not public.is_admin() then
    raise exception 'admin only' using errcode='42501';
  end if;
  if p_decision not in ('accepted','rejected','resolved') then raise exception 'invalid reconciliation decision'; end if;
  if length(trim(coalesce(p_reason,''))) < 10 then raise exception 'review reason must contain at least 10 characters'; end if;
  select * into v_case from public.gaia_movement_reconciliations where id=p_reconciliation_id for update;
  if not found then raise exception 'reconciliation case not found'; end if;
  if v_case.status <> 'needs_review' and p_decision <> 'resolved' then
    raise exception 'case has already received a decision';
  end if;
  if p_decision='resolved' and v_case.status not in ('accepted','rejected') then
    raise exception 'only an accepted or rejected case can be resolved';
  end if;
  v_next:=p_decision;

  insert into public.gaia_movement_reconciliation_audit(
    reconciliation_id,movement_id,actor_id,action,previous_status,new_status,reason,evidence_url,snapshot
  ) values (
    v_case.id,v_case.movement_id,(select auth.uid()),'review_'||p_decision,
    v_case.status,v_next,trim(p_reason),nullif(trim(coalesce(p_evidence_url,'')),''),
    jsonb_build_object('variance_kg',v_case.variance_kg,
      'driver_delivered_kg',v_case.driver_delivered_quantity_kg,
      'warehouse_received_kg',v_case.warehouse_received_quantity_kg,
      'original_variance_reason',v_case.variance_reason,
      'original_variance_evidence_url',v_case.variance_evidence_url)
  );

  update public.gaia_movement_reconciliations
     set status=v_next,review_reason=trim(p_reason),reviewed_by=(select auth.uid()),reviewed_at=now()
   where id=v_case.id;
  if v_next='resolved' then
    update public.batch_movements set custody_integrity_status='receipt_verified',
      custody_integrity_issues='[]'::jsonb where id=v_case.movement_id;
  end if;
  return jsonb_build_object('ok',true,'reconciliation_id',v_case.id,'status',v_next);
end;
$$;

revoke all on function public.gaia_admin_review_movement_reconciliation(uuid,text,text,text) from public,anon;
grant execute on function public.gaia_admin_review_movement_reconciliation(uuid,text,text,text) to authenticated,service_role;

commit;
