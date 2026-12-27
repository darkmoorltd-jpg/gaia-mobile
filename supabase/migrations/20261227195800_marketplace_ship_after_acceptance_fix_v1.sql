create or replace function public.marketplace_ship_order(
  p_order_id text,
  p_carrier text,
  p_tracking_number text,
  p_estimated_delivery timestamptz
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare v_order public.marketplace_orders;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  if p_order_id !~ '^[0-9]+$' then raise exception 'invalid order id'; end if;
  select * into v_order from public.marketplace_orders where id=p_order_id::bigint for update;
  if not found then raise exception 'order not found'; end if;
  if v_order.seller_id <> auth.uid() then raise exception 'not your order'; end if;
  -- Keep legacy paid orders shippable while new orders use accepted -> shipped.
  if v_order.status not in ('paid','accepted') then
    raise exception 'cannot ship: status is %',v_order.status;
  end if;
  if p_estimated_delivery is not null and p_estimated_delivery <= now() then
    raise exception 'estimated delivery must be in the future';
  end if;
  if exists (select 1 from public.marketplace_disputes d where d.order_id::text=v_order.id::text and d.status in ('open','seller_responded','auto_escalated')) then
    raise exception 'order has an active dispute';
  end if;
  update public.marketplace_orders set
    status='shipped',
    shipped_at=now(),
    carrier=coalesce(nullif(trim(p_carrier),''),carrier),
    tracking_number=coalesce(nullif(trim(p_tracking_number),''),tracking_number),
    estimated_delivery=coalesce(p_estimated_delivery,estimated_delivery)
  where id=v_order.id;
  insert into public.marketplace_order_events(order_id,actor_id,event_type,message,metadata)
  values(v_order.id,auth.uid(),'shipped','Seller marked the order as shipped',
    jsonb_build_object('carrier',nullif(trim(p_carrier),''),'tracking_number',nullif(trim(p_tracking_number),''),'estimated_delivery',p_estimated_delivery));
  return json_build_object('ok',true,'order_id',v_order.id,'status','shipped');
end;
$$;
revoke all on function public.marketplace_ship_order(text,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.marketplace_ship_order(text,text,text,timestamptz) to authenticated;
