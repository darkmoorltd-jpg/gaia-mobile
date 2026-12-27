-- Do not report a misleading 0% on-time rate when the seller has no completed deliveries.
create or replace function public.marketplace_seller_intelligence()
returns json language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_result json;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  select json_build_object(
    'completed_orders',(select count(*)::int from public.marketplace_orders where seller_id=v_uid and status='confirmed'),
    'accepted_orders',(select count(*)::int from public.marketplace_orders where seller_id=v_uid and status='accepted'),
    'shipped_orders',(select count(*)::int from public.marketplace_orders where seller_id=v_uid and status='shipped'),
    'delivered_orders',(select count(*)::int from public.marketplace_orders where seller_id=v_uid and status='delivered'),
    'released_revenue',coalesce((select sum(seller_net) from public.marketplace_escrow where seller_id=v_uid and status='released'),0),
    'average_rating',coalesce((select round(avg(rating)::numeric,2) from public.marketplace_reviews where seller_id=v_uid),0),
    'verified_review_count',(select count(*)::int from public.marketplace_reviews where seller_id=v_uid),
    'on_time_delivery_rate',(
      select round(100.0 * count(*) filter (where estimated_delivery is null or delivered_at <= estimated_delivery) / nullif(count(*),0),1)
      from public.marketplace_orders where seller_id=v_uid and status in ('delivered','confirmed') and delivered_at is not null
    ),
    'overdue_shipments',coalesce((
      select json_agg(json_build_object('order_id',id,'order_ref',order_ref,'listing_title',listing_title,'estimated_delivery',estimated_delivery,'tracking_number',tracking_number) order by estimated_delivery asc)
      from public.marketplace_orders where seller_id=v_uid and status='shipped' and estimated_delivery is not null and estimated_delivery < now()
    ),'[]'::json),
    'stock_alerts',coalesce((
      select json_agg(json_build_object('listing_id',id,'title',title,'quantity',quantity,'severity',case when quantity=0 then 'out_of_stock' else 'low_stock' end) order by quantity asc,title)
      from public.marketplace_listings where seller_id=v_uid and approval_status='approved' and sold=false and quantity <= 5
    ),'[]'::json)
  ) into v_result;
  return v_result;
end;
$$;
revoke all on function public.marketplace_seller_intelligence() from public, anon;
grant execute on function public.marketplace_seller_intelligence() to authenticated;
