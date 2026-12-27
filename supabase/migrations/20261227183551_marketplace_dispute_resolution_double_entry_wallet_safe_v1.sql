create or replace function public.resolve_marketplace_dispute(
  p_dispute_id uuid,
  p_resolution text,
  p_notes text default null
) returns json
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_d public.marketplace_disputes%rowtype;
  v_o public.marketplace_orders%rowtype;
  v_e public.marketplace_escrow%rowtype;
  v_tx uuid := gen_random_uuid();
  v_ref text;
  v_buyer numeric := 0;
  v_seller numeric := 0;
  v_platform numeric := 0;
  v_buyer_balance numeric;
  v_seller_balance numeric;
begin
  if v_uid is null or not public.is_admin() then
    raise exception 'admin only' using errcode='42501';
  end if;
  if p_resolution not in ('refund_buyer','award_seller','split') then
    raise exception 'invalid resolution';
  end if;
  if length(coalesce(p_notes,'')) > 4000 then raise exception 'resolution notes too long'; end if;

  select * into v_d from public.marketplace_disputes where id=p_dispute_id for update;
  if not found then raise exception 'dispute not found'; end if;
  if v_d.kind <> 'marketplace' then
    raise exception 'organic disputes must be resolved through the organic dispute workflow';
  end if;
  if v_d.status not in ('open','seller_responded','auto_escalated') then
    raise exception 'dispute is not open';
  end if;

  select * into v_o from public.marketplace_orders where id=v_d.order_id for update;
  if not found then raise exception 'marketplace order not found'; end if;
  select * into v_e from public.marketplace_escrow where order_id=v_o.id for update;
  if not found then raise exception 'escrow record not found'; end if;
  if v_e.status <> 'held' then raise exception 'escrow is not held; manual reconciliation required'; end if;
  if v_e.amount <= 0 or v_e.seller_net < 0 or v_e.platform_fee < 0
     or round(v_e.seller_net + v_e.platform_fee,2) <> round(v_e.amount,2) then
    raise exception 'escrow accounting invariant failed';
  end if;

  if p_resolution='refund_buyer' then
    v_buyer := v_e.amount;
  elsif p_resolution='award_seller' then
    v_seller := v_e.seller_net;
    v_platform := v_e.platform_fee;
  else
    v_buyer := round(v_e.amount/2,2);
    v_seller := round(v_e.seller_net/2,2);
    v_platform := round(v_e.amount-v_buyer-v_seller,2);
  end if;

  v_ref := 'market-dispute-'||p_dispute_id::text;

  if v_buyer > 0 then
    insert into public.farmer_wallets(user_id,balance,updated_at)
      values(v_o.buyer_id,0,now()) on conflict(user_id) do nothing;
    update public.farmer_wallets set balance=balance+v_buyer,updated_at=now()
      where user_id=v_o.buyer_id returning balance into v_buyer_balance;
    insert into public.wallet_transactions(user_id,amount,type,reference,status,direction,balance_after,description,meta,created_at)
      values(v_o.buyer_id,v_buyer,'credit',v_ref||'-buyer','completed','in',v_buyer_balance,'Marketplace dispute refund',jsonb_build_object('dispute_id',p_dispute_id,'order_id',v_o.id),now());
  end if;

  if v_seller > 0 then
    insert into public.farmer_wallets(user_id,balance,updated_at)
      values(v_o.seller_id,0,now()) on conflict(user_id) do nothing;
    update public.farmer_wallets set balance=balance+v_seller,updated_at=now()
      where user_id=v_o.seller_id returning balance into v_seller_balance;
    insert into public.wallet_transactions(user_id,amount,type,reference,status,direction,balance_after,description,meta,created_at)
      values(v_o.seller_id,v_seller,'credit',v_ref||'-seller','completed','in',v_seller_balance,'Marketplace dispute seller award',jsonb_build_object('dispute_id',p_dispute_id,'order_id',v_o.id),now());
  end if;

  insert into public.commerce_ledger_entries(transaction_id,account_type,owner_id,debit,credit,currency,reference_type,reference_id,event_key,metadata)
  values(v_tx,'escrow',null,v_e.amount,0,'NGN','marketplace_dispute_resolution',p_dispute_id::text,v_ref||':escrow',jsonb_build_object('order_id',v_o.id,'resolution',p_resolution));
  if v_buyer > 0 then
    insert into public.commerce_ledger_entries(transaction_id,account_type,owner_id,debit,credit,currency,reference_type,reference_id,event_key,metadata)
    values(v_tx,'wallet',v_o.buyer_id,0,v_buyer,'NGN','marketplace_dispute_resolution',p_dispute_id::text,v_ref||':buyer',jsonb_build_object('order_id',v_o.id));
  end if;
  if v_seller > 0 then
    insert into public.commerce_ledger_entries(transaction_id,account_type,owner_id,debit,credit,currency,reference_type,reference_id,event_key,metadata)
    values(v_tx,'wallet',v_o.seller_id,0,v_seller,'NGN','marketplace_dispute_resolution',p_dispute_id::text,v_ref||':seller',jsonb_build_object('order_id',v_o.id));
  end if;
  if v_platform > 0 then
    insert into public.commerce_ledger_entries(transaction_id,account_type,owner_id,debit,credit,currency,reference_type,reference_id,event_key,metadata)
    values(v_tx,'platform',null,0,v_platform,'NGN','marketplace_dispute_resolution',p_dispute_id::text,v_ref||':platform',jsonb_build_object('order_id',v_o.id));
  end if;

  update public.marketplace_escrow set status='released',released_at=now(),
    seller_credited=v_seller,commission=v_platform,release_ref=v_ref
    where id=v_e.id;
  update public.marketplace_orders set
    status=case p_resolution when 'refund_buyer' then 'refunded' when 'award_seller' then 'confirmed' else 'resolved_split' end,
    seller_net=v_seller,platform_commission=v_platform,confirmed_at=case when p_resolution='refund_buyer' then confirmed_at else now() end,
    dispute_id=p_dispute_id,reviewed_at=now()
    where id=v_o.id;
  update public.marketplace_disputes set status='resolved',resolution=p_resolution,
    resolution_notes=p_notes,resolved_by=v_uid,resolved_at=now(),updated_at=now()
    where id=p_dispute_id;

  perform public.send_notification(v_o.buyer_id,'dispute_resolved','Marketplace dispute resolved',
    coalesce(p_notes,'Your dispute has been resolved.'),jsonb_build_object('dispute_id',p_dispute_id,'order_id',v_o.id),'market_dispute_resolved_b_'||p_dispute_id::text);
  perform public.send_notification(v_o.seller_id,'dispute_resolved','Marketplace dispute resolved',
    coalesce(p_notes,'The dispute has been resolved.'),jsonb_build_object('dispute_id',p_dispute_id,'order_id',v_o.id),'market_dispute_resolved_s_'||p_dispute_id::text);

  return json_build_object('ok',true,'to_buyer',v_buyer,'to_seller',v_seller,'platform_retained',v_platform,'transaction_id',v_tx);
end;
$$;
revoke all on function public.resolve_marketplace_dispute(uuid,text,text) from public,anon,authenticated;
grant execute on function public.resolve_marketplace_dispute(uuid,text,text) to authenticated;
