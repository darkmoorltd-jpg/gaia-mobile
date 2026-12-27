create or replace function public.tg_order_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_buyer uuid := coalesce((to_jsonb(new)->>'buyer_id')::uuid,(to_jsonb(new)->>'buyer_user_id')::uuid);
  v_status text := to_jsonb(new)->>'status';
begin
  if v_buyer is null then return new; end if;
  if coalesce(old.status,'') = coalesce(v_status,'') then return new; end if;
  if v_status not in ('accepted','confirmed','shipped','delivered','cancelled','refunded') then return new; end if;

  perform public.send_notification(
    v_buyer,
    'order_' || v_status,
    case when v_status='accepted' then 'Seller accepted your order' else 'Order ' || v_status end,
    case when v_status='accepted' then 'The seller has accepted your order and is preparing it for shipment.'
         else 'Your order has been updated to: ' || v_status || '.' end,
    jsonb_build_object('kind','marketplace_order','order_id',new.id,'route','/marketplace-orders'),
    'order_status_' || new.id || '_' || v_status
  );
  return new;
end;
$$;
