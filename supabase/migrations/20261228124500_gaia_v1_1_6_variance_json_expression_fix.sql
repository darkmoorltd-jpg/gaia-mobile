-- Keep the optional variance evidence JSON expression null-safe.
begin;
create or replace function public.gaia_receive_warehouse_movement(
  p_movement_id uuid,p_verified_weight_kg numeric,p_signature_evidence_url text,
  p_idempotency_key text,p_variance_reason text default null,p_variance_evidence_url text default null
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
  if p_verified_weight_kg is null or p_verified_weight_kg<=0 or p_verified_weight_kg>100000000 then raise exception 'verified weight must be positive and within supported bounds'; end if;
  if p_signature_evidence_url is null or length(trim(p_signature_evidence_url))<8 then raise exception 'signed receipt evidence is required'; end if;
  if p_idempotency_key is null or length(trim(p_idempotency_key))<16 or length(p_idempotency_key)>160 then raise exception 'a valid idempotency key is required'; end if;

  select * into v_m from public.batch_movements where id=p_movement_id for update;
  if not found then raise exception 'movement not found'; end if;
  if v_m.status='received' and v_m.receipt_id is not null then
    select id into v_receipt_id from public.gaia_warehouse_inventory_ledger where movement_id=v_m.id;
    if v_receipt_id is not null and exists(select 1 from public.gaia_warehouse_inventory_ledger where movement_id=v_m.id and idempotency_key=p_idempotency_key) then return v_receipt_id; end if;
    raise exception 'movement has already been received';
  end if;
  if v_m.status<>'delivered' or v_m.arrived_at is null or v_m.arrival_evidence_url is null then raise exception 'verified arrival is required before receipt'; end if;
  if v_m.assigned_receiver_id is distinct from (select auth.uid()) then raise exception 'receipt user is not the receiver assigned to this cargo' using errcode='42501'; end if;

  v_driver_delivered:=v_m.quantity_kg-coalesce(v_m.loss_kg,0);
  if p_verified_weight_kg is distinct from v_driver_delivered then
    if length(trim(coalesce(p_variance_reason,'')))<10 then raise exception 'weight discrepancy reason must contain at least 10 characters'; end if;
    if nullif(trim(coalesce(p_variance_evidence_url,'')),'') is null then raise exception 'weight discrepancy evidence is required'; end if;
  elsif nullif(trim(coalesce(p_variance_reason,'')),'') is not null or nullif(trim(coalesce(p_variance_evidence_url,'')),'') is not null then
    raise exception 'variance reason and evidence must only be supplied when weights differ';
  end if;

  select * into v_wc from public.warehouse_companies where id=v_m.warehouse_company_id for share;
  select * into v_wu from public.warehouse_units where id=v_m.warehouse_unit_id for update;
  if v_wc.id is null or v_wu.id is null or v_wu.company_id<>v_wc.id then raise exception 'assigned warehouse destination is invalid'; end if;
  if v_wc.verification_status<>'approved' or v_wc.registration_fee_paid_at is null or not exists(
    select 1 from public.gaia_supply_chain_partners sp where sp.id=v_wc.supply_chain_partner_id and sp.user_id=v_wc.owner_id and sp.partner_type='warehouse_operator' and sp.verification_status='verified'
  ) then raise exception 'warehouse verification is no longer valid'; end if;
  if (select auth.uid())<>v_wc.owner_id and not exists(
    select 1 from public.gaia_warehouse_receiver_memberships m where m.warehouse_company_id=v_wc.id and m.user_id=(select auth.uid()) and m.is_active=true
  ) then raise exception 'receiver membership is no longer active' using errcode='42501'; end if;

  insert into public.gaia_warehouse_inventory_balances(warehouse_unit_id,batch_id,quantity_kg) values(v_wu.id,v_m.batch_id,0) on conflict(warehouse_unit_id,batch_id) do nothing;
  select quantity_kg into v_balance from public.gaia_warehouse_inventory_balances where warehouse_unit_id=v_wu.id and batch_id=v_m.batch_id for update;
  v_balance:=v_balance+p_verified_weight_kg;

  insert into public.gaia_warehouse_inventory_ledger(
    movement_id,warehouse_company_id,warehouse_unit_id,batch_id,event_type,quantity_delta_kg,quantity_after_kg,actor_id,idempotency_key,evidence_url,metadata
  ) values(
    v_m.id,v_wc.id,v_wu.id,v_m.batch_id,'receipt',p_verified_weight_kg,v_balance,(select auth.uid()),p_idempotency_key,p_signature_evidence_url,
    jsonb_build_object(
      'driver_reported_weight_kg',v_driver_delivered,
      'warehouse_verified_weight_kg',p_verified_weight_kg,
      'weight_variance_kg',p_verified_weight_kg-v_driver_delivered,
      'arrival_evidence_url',v_m.arrival_evidence_url,
      'variance_reason',nullif(trim(coalesce(p_variance_reason,'')),''),
      'variance_evidence_url',nullif(trim(p_variance_evidence_url),'')
    )
  ) returning id into v_receipt_id;

  update public.gaia_warehouse_inventory_balances set quantity_kg=v_balance,updated_at=now() where warehouse_unit_id=v_wu.id and batch_id=v_m.batch_id;
  update public.batch_movements set status='received',receiver_id=(select auth.uid()),receiver_weight_kg=p_verified_weight_kg,
    receiver_signature_url=p_signature_evidence_url,received_at=now(),receipt_id=v_receipt_id,
    weight_variance_reason=nullif(trim(coalesce(p_variance_reason,'')),''),
    weight_variance_evidence_url=nullif(trim(p_variance_evidence_url),'')
  where id=v_m.id;

  select coalesce(sum(amount_naira),0) into v_exp from public.trip_expenses where movement_id=v_m.id;
  v_payout:=coalesce(v_m.delivery_fee,0)-coalesce(v_m.gaia_commission,0)-v_exp;
  if v_m.driver_id is not null and v_payout>0 and not exists(select 1 from public.payout_transfers where movement_id=v_m.id and status='pending') then
    insert into public.payout_transfers(recipient_type,recipient_id,movement_id,amount_naira,status,initiated_by,created_at)
    values('driver',v_m.driver_id,v_m.id,v_payout,'pending',(select auth.uid()),now());
  end if;
  return v_receipt_id;
end;
$$;
revoke all on function public.gaia_receive_warehouse_movement(uuid,numeric,text,text,text,text) from public,anon;
grant execute on function public.gaia_receive_warehouse_movement(uuid,numeric,text,text,text,text) to authenticated,service_role;
commit;
