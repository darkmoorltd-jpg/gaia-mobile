-- Verified-purchase review integrity and seller intelligence.
create unique index if not exists marketplace_reviews_one_per_order
  on public.marketplace_reviews(order_id);

drop policy if exists rev_insert_own on public.marketplace_reviews;
drop policy if exists "reviewer creates own" on public.marketplace_reviews;
drop policy if exists "reviewer writes" on public.marketplace_reviews;

create policy marketplace_reviews_insert_verified_buyer
  on public.marketplace_reviews for insert to authenticated
  with check (reviewer_id = (select auth.uid()));

create or replace function public.enforce_marketplace_verified_review()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_order public.marketplace_orders;
begin
  if auth.uid() is null or new.reviewer_id <> auth.uid() then
    raise exception 'reviewer must be the authenticated user';
  end if;
  select * into v_order from public.marketplace_orders where id = new.order_id for share;
  if not found then raise exception 'verified order not found'; end if;
  if v_order.buyer_id <> auth.uid() then raise exception 'only the buyer can review this order'; end if;
  if v_order.seller_id <> new.seller_id then raise exception 'review seller does not match order seller'; end if;
  if v_order.listing_id is distinct from new.listing_id then raise exception 'review listing does not match order listing'; end if;
  if v_order.status <> 'confirmed' then raise exception 'only buyer-confirmed purchases can be reviewed'; end if;
  return new;
end;
$$;

drop trigger if exists marketplace_reviews_verified_purchase_guard on public.marketplace_reviews;
create trigger marketplace_reviews_verified_purchase_guard
before insert on public.marketplace_reviews
for each row execute function public.enforce_marketplace_verified_review();

create or replace function public.refresh_marketplace_listing_rating()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.listing_id is not null then
    update public.marketplace_listings l
    set rating = coalesce((select round(avg(r.rating)::numeric,2) from public.marketplace_reviews r where r.listing_id = new.listing_id),0),
        reviews_count = (select count(*)::int from public.marketplace_reviews r where r.listing_id = new.listing_id)
    where l.id = new.listing_id;
  end if;
  return new;
end;
$$;

drop trigger if exists marketplace_reviews_update_listing_rating on public.marketplace_reviews;
create trigger marketplace_reviews_update_listing_rating
after insert on public.marketplace_reviews
for each row execute function public.refresh_marketplace_listing_rating();

create index if not exists marketplace_orders_seller_status_created_idx
  on public.marketplace_orders(seller_id,status,created_at desc);
create index if not exists marketplace_orders_seller_eta_idx
  on public.marketplace_orders(seller_id,estimated_delivery) where status = 'shipped';
create index if not exists marketplace_listings_seller_stock_idx
  on public.marketplace_listings(seller_id,quantity) where approval_status = 'approved';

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
    'on_time_delivery_rate',coalesce((
      select round(100.0 * count(*) filter (where estimated_delivery is null or delivered_at <= estimated_delivery) / nullif(count(*),0),1)
      from public.marketplace_orders where seller_id=v_uid and status in ('delivered','confirmed') and delivered_at is not null
    ),0),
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
revoke all on function public.enforce_marketplace_verified_review() from public, anon, authenticated;
revoke all on function public.refresh_marketplace_listing_rating() from public, anon, authenticated;
