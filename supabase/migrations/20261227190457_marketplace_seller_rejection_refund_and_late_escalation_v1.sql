-- Atomic seller rejection, buyer refund, and overdue-shipment escalation.
alter table public.marketplace_order_events
  drop constraint if exists marketplace_order_events_event_type_check;
alter table public.marketplace_order_events
  add constraint marketplace_order_events_event_type_check
  check (event_type = any (array[
    'order_placed','seller_accepted','seller_rejected','shipped',
    'delivery_marked','buyer_confirmed','dispute_opened',
    'status_note','late_escalated'
  ]::text[]));

create table if not exists public.marketplace_order_escalations (
  id uuid primary key default gen_random_uuid(),
  order_id bigint not null references public.marketplace_orders(id) on delete restrict,
  escalation_type text not null check (escalation_type in ('late_delivery')),
  status text not null default 'open' check (status in ('open','acknowledged','resolved')),
  threshold_hours integer not null default 24 check (threshold_hours > 0),
  escalated_at timestamptz not null default now(),
  acknowledged_at timestamptz,
  resolved_at timestamptz,
  resolution_note text,
  created_at timestamptz not null default now(),
  unique(order_id, escalation_type)
);
alter table public.marketplace_order_escalations enable row level security;
revoke all on public.marketplace_order_escalations from anon, authenticated;
grant select on public.marketplace_order_escalations to authenticated;
drop policy if exists marketplace_order_escalations_party_admin_read on public.marketplace_order_escalations;
create policy marketplace_order_escalations_party_admin_read
on public.marketplace_order_escalations for select to authenticated
using (
  public.is_admin()
  or exists (select 1 from public.marketplace_orders o
    where o.id = order_id and (o.buyer_id = (select auth.uid()) or o.seller_id = (select auth.uid())))
);

create or replace function public.marketplace_seller_reject_order(p_order_id text,p_reason text default 'Seller unable to fulfil order')
returns json language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_order public.marketplace_orders%rowtype;
  v_escrow public.marketplace_escrow%rowtype;
  v_wallet_balance numeric;
  v_tx uuid := gen_random_uuid();
  v_ref text;
begin
  if v_uid is null then raise exception 'authentication required' using errcode='42501'; end if;
  if p_order_id is null or p_order_id !~ '^[0-9]+$' then raise exception 'invalid order id'; end if;
  if length(coalesce(p_reason,'')) < 5 or length(p_reason) > 500 then
    raise exception 'rejection reason must be between 5 and 500 characters';
  end if;
  select * into v_order from public.marketplace_orders where id=p_order_id::bigint for update;
  if not found then raise exception 'order not found'; end if;
  if v_order.seller_id <> v_uid then raise exception 'not your order' using errcode='42501'; end if;
  v_ref := 'market-seller-reject-' || v_order.id::text;
  if v_order.status='refunded' then
    if exists (select 1 from public.commerce_ledger_entries where event_key=v_ref||':buyer') then
      return json_build_object('ok',true,'already_refunded',true,'order_id',v_order.id);
    end if;
    raise exception 'order is marked refunded but has no matching refund ledger entry; manual reconciliation required';
  end if;
  if v_order.status not in ('paid','accepted') then
    raise exception 'seller rejection is only allowed before shipment; current status %',v_order.status;
  end if;
  if exists (select 1 from public.marketplace_disputes d where d.order_id::text=v_order.id::text
    and d.status in ('open','seller_responded','auto_escalated')) then
    raise exception 'order has an active dispute';
  end if;
  select * into v_escrow from public.marketplace_escrow where order_id=v_order.id for update;
  if not found then raise exception 'escrow record missing; manual reconciliation required'; end if;
  if v_escrow.status <> 'held' then raise exception 'escrow is not held; manual reconciliation required'; end if;
  if v_escrow.buyer_id <> v_order.buyer_id or v_escrow.seller_id <> v_order.seller_id
    or v_escrow.amount <= 0
    or round(v_escrow.seller_net + v_escrow.platform_fee,2) <> round(v_escrow.amount,2) then
    raise exception 'escrow ownership or accounting invariant failed';
  end if;
  if exists (select 1 from public.commerce_ledger_entries where event_key=v_ref||':buyer') then
    raise exception 'refund ledger already exists while order is not refunded; manual reconciliation required';
  end if;

  insert into public.farmer_wallets(user_id,balance,updated_at)
  values(v_order.buyer_id,0,now()) on conflict(user_id) do nothing;
  update public.farmer_wallets set balance=coalesce(balance,0)+v_escrow.amount,updated_at=now()
  where user_id=v_order.buyer_id returning balance into v_wallet_balance;

  insert into public.wallet_transactions(user_id,amount,type,reference,status,direction,balance_after,description,meta,created_at)
  values(v_order.buyer_id,v_escrow.amount,'credit',v_ref,'completed','in',v_wallet_balance,
    'Marketplace seller rejection refund',
    jsonb_build_object('order_id',v_order.id,'seller_id',v_uid,'reason',p_reason),now());

  insert into public.commerce_ledger_entries(transaction_id,account_type,owner_id,debit,credit,currency,reference_type,reference_id,event_key,metadata)
  values
  (v_tx,'escrow',null,v_escrow.amount,0,'NGN','marketplace_seller_rejection',v_order.id::text,
    v_ref||':escrow',jsonb_build_object('reason',p_reason,'buyer_id',v_order.buyer_id,'seller_id',v_uid)),
  (v_tx,'wallet',v_order.buyer_id,0,v_escrow.amount,'NGN','marketplace_seller_rejection',v_order.id::text,
    v_ref||':buyer',jsonb_build_object('reason',p_reason,'seller_id',v_uid));

  update public.marketplace_escrow set status='refunded',refunded_at=now(),refund_reason=p_reason,
    seller_credited=0,commission=0,release_ref=v_ref where id=v_escrow.id;
  update public.marketplace_orders set status='refunded',cancelled_at=now(),cancel_reason=p_reason,
    seller_net=0,platform_commission=0,reviewed_at=now() where id=v_order.id;

  insert into public.marketplace_order_events(order_id,actor_id,event_type,visibility,message,metadata)
  values(v_order.id,v_uid,'seller_rejected','parties',
    'Seller rejected the order. Buyer refund was credited to the GAIA wallet.',
    jsonb_build_object('reason',p_reason,'refund_amount',v_escrow.amount,'transaction_id',v_tx));

  perform public.send_notification(v_order.buyer_id,'marketplace_refund','Order cancelled and refunded',
    'The seller could not fulfil your order. Your wallet has been credited with '||v_escrow.amount::text||' NGN.',
    jsonb_build_object('order_id',v_order.id,'refund_amount',v_escrow.amount,'reason',p_reason),v_ref||':buyer-notification');
  perform public.send_notification(v_uid,'marketplace_order_rejected','Order rejection recorded',
    'The buyer has been refunded from escrow.',jsonb_build_object('order_id',v_order.id,'refund_amount',v_escrow.amount),
    v_ref||':seller-notification');
  return json_build_object('ok',true,'order_id',v_order.id,'status','refunded',
    'refund_amount',v_escrow.amount,'transaction_id',v_tx);
end;
$$;
revoke all on function public.marketplace_seller_reject_order(text,text) from public, anon;
grant execute on function public.marketplace_seller_reject_order(text,text) to authenticated;

create or replace function public.escalate_marketplace_overdue_shipments()
returns integer language plpgsql security definer set search_path = ''
as $$
declare v_order record; v_count integer := 0;
begin
  if not coalesce((select rolsuper or rolbypassrls from pg_roles where rolname=current_user),false)
    and current_user <> 'service_role' then
    raise exception 'service role required' using errcode='42501';
  end if;
  for v_order in
    select o.id,o.order_ref,o.buyer_id,o.seller_id,o.listing_title,o.estimated_delivery
    from public.marketplace_orders o
    where o.status='shipped' and o.estimated_delivery is not null
      and o.estimated_delivery < now() - interval '24 hours'
      and not exists (select 1 from public.marketplace_disputes d where d.order_id::text=o.id::text
        and d.status in ('open','seller_responded','auto_escalated'))
    order by o.estimated_delivery asc for update skip locked
  loop
    insert into public.marketplace_order_escalations(order_id,escalation_type,threshold_hours)
    values(v_order.id,'late_delivery',24) on conflict(order_id,escalation_type) do nothing;
    if found then
      insert into public.marketplace_order_events(order_id,actor_id,event_type,visibility,message,metadata)
      values(v_order.id,null,'late_escalated','admin',
        'Shipment exceeded its estimated delivery date by more than 24 hours.',
        jsonb_build_object('estimated_delivery',v_order.estimated_delivery,'threshold_hours',24));
      insert into public.admin_alerts(kind,ref_id,title,body,created_at)
      values('marketplace_late_delivery',v_order.id::text,'Marketplace shipment overdue',
        'Order #'||v_order.order_ref||' ('||coalesce(v_order.listing_title,'listing')||
        ') is more than 24 hours overdue. Review seller performance and buyer impact.',now());
      perform public.send_notification(v_order.seller_id,'marketplace_late_shipment','Shipment escalation',
        'This shipment is more than 24 hours past its estimated delivery date.',
        jsonb_build_object('order_id',v_order.id,'order_ref',v_order.order_ref),'marketplace-late-seller-'||v_order.id::text);
      perform public.send_notification(v_order.buyer_id,'marketplace_late_shipment','Your shipment is delayed',
        'Your shipment is overdue. You can contact the seller or raise a dispute.',
        jsonb_build_object('order_id',v_order.id,'order_ref',v_order.order_ref),'marketplace-late-buyer-'||v_order.id::text);
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end;
$$;
revoke all on function public.escalate_marketplace_overdue_shipments() from public, anon, authenticated;
grant execute on function public.escalate_marketplace_overdue_shipments() to service_role;
