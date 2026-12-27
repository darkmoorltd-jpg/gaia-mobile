create or replace function public.marketplace_accept_order(p_order_id text)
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
  if v_order.status <> 'paid' then raise exception 'order cannot be accepted from status %',v_order.status; end if;
  if exists (select 1 from public.marketplace_disputes d where d.order_id::text=v_order.id::text and d.status in ('open','seller_responded','auto_escalated')) then
    raise exception 'order has an active dispute';
  end if;
  update public.marketplace_orders set status='accepted' where id=v_order.id;
  insert into public.marketplace_order_events(order_id,actor_id,event_type,message,metadata)
  values(v_order.id,auth.uid(),'seller_accepted','Seller accepted the order',jsonb_build_object('previous_status','paid','new_status','accepted'));
  return json_build_object('ok',true,'order_id',v_order.id,'status','accepted');
end;
$$;
