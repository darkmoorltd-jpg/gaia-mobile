-- Platform commission is derived from the escrow platform_fee field.
CREATE OR REPLACE FUNCTION public.marketplace_ministry_intelligence()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare result jsonb;
begin
 if auth.uid() is null or not public.is_admin() then raise exception 'admin access required' using errcode='42501'; end if;
 select jsonb_build_object(
 'generated_at',now(),
 'summary',jsonb_build_object(
  'orders_total',(select count(*) from public.marketplace_orders),
  'orders_30d',(select count(*) from public.marketplace_orders where created_at>=now()-interval '30 days'),
  'gmv_30d',(select coalesce(sum(total),0) from public.marketplace_orders where created_at>=now()-interval '30 days' and status not in ('pending','cancelled','refunded')),
  'escrow_held',(select coalesce(sum(amount),0) from public.marketplace_escrow where status='held'),
  'escrow_released',(select coalesce(sum(amount),0) from public.marketplace_escrow where status='released'),
  'escrow_refunded',(select coalesce(sum(amount),0) from public.marketplace_escrow where status='refunded'),
  'platform_commission',(select coalesce(sum(platform_fee),0) from public.marketplace_escrow where status='released'),
  'disputes_open',(select count(*) from public.marketplace_disputes where status not in ('resolved','closed')),
  'late_escalations_open',(select count(*) from public.marketplace_order_escalations where status='open'),
  'seller_verification_pending',(select count(*) from public.seller_verifications where status in ('pending','submitted','under_review')),
  'listings_pending',(select count(*) from public.marketplace_listings where approval_status='pending'),
  'active_listings',(select count(*) from public.marketplace_listings where approval_status='approved' and coalesce(quantity,0)>0),
  'seller_count',(select count(*) from public.seller_profiles)),
 'seller_verifications',coalesce((select jsonb_agg(x) from (select status,count(*) as count from public.seller_verifications group by status order by status)x),'[]'::jsonb),
 'top_sellers',coalesce((select jsonb_agg(x) from (
  select o.seller_id,coalesce(sp.full_name,'Marketplace seller') seller_name,
   count(*) filter(where o.status in ('delivered','completed')) delivered_orders,
   count(*) filter(where o.status in ('delivered','completed') and (o.estimated_delivery is null or o.delivered_at<=o.estimated_delivery)) on_time_orders,
   coalesce((select sum(e.amount) from public.marketplace_escrow e where e.seller_id=o.seller_id and e.status='released'),0) released_gmv,
   coalesce((select avg(r.rating) from public.marketplace_reviews r where r.seller_id=o.seller_id),0)::numeric(4,2) average_rating
  from public.marketplace_orders o left join public.seller_profiles sp on sp.user_id=o.seller_id
  group by o.seller_id,sp.full_name
  order by count(*) filter(where o.status in ('delivered','completed')) desc, released_gmv desc limit 8
 )x),'[]'::jsonb),
 'regional_sales',coalesce((select jsonb_agg(x) from (
  select coalesce(sp.state,'Unspecified') region,count(o.id) orders,coalesce(sum(o.total),0) gross_sales
  from public.marketplace_orders o left join public.seller_profiles sp on sp.user_id=o.seller_id
  where o.status not in ('pending','cancelled','refunded') group by coalesce(sp.state,'Unspecified') order by gross_sales desc limit 10
 )x),'[]'::jsonb),
 'category_demand',coalesce((select jsonb_agg(x) from (
  select coalesce(l.category,'Uncategorised') category,count(o.id) order_count,coalesce(sum(o.quantity),0) units_ordered
  from public.marketplace_orders o left join public.marketplace_listings l on l.id=o.listing_id
  where o.status not in ('pending','cancelled','refunded') group by coalesce(l.category,'Uncategorised') order by order_count desc limit 10
 )x),'[]'::jsonb),
 'dispute_queue',coalesce((select jsonb_agg(x) from (
  select d.id,d.order_ref,d.reason,d.status,d.created_at,d.claimed_amount from public.marketplace_disputes d
  where d.status not in ('resolved','closed') order by d.created_at asc limit 10
 )x),'[]'::jsonb),
 'late_queue',coalesce((select jsonb_agg(x) from (
  select e.id,e.order_id,o.order_ref,o.status order_status,e.status,e.threshold_hours,e.escalated_at,o.estimated_delivery
  from public.marketplace_order_escalations e join public.marketplace_orders o on o.id=e.order_id
  where e.status<>'resolved' order by e.escalated_at asc limit 10
 )x),'[]'::jsonb),
 'seller_risk',coalesce((select jsonb_agg(x) from (
  select o.seller_id,coalesce(sp.full_name,'Marketplace seller') seller_name,
   count(distinct o.id) filter(where o.status='refunded') refunded_orders,
   count(distinct d.id) filter(where d.status not in ('resolved','closed')) open_disputes
  from public.marketplace_orders o left join public.seller_profiles sp on sp.user_id=o.seller_id
  left join public.marketplace_disputes d on d.order_id=o.id group by o.seller_id,sp.full_name
  having count(distinct o.id) filter(where o.status='refunded')>=2 or count(distinct d.id) filter(where d.status not in ('resolved','closed'))>=2
  order by open_disputes desc,refunded_orders desc limit 8
 )x),'[]'::jsonb)
 ) into result;
 return result;
end; $function$
;
revoke all on function public.marketplace_ministry_intelligence() from public,anon;
grant execute on function public.marketplace_ministry_intelligence() to authenticated;
