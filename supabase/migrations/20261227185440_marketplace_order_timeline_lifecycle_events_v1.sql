alter table public.marketplace_order_events
  drop constraint if exists marketplace_order_events_event_type_check;
alter table public.marketplace_order_events
  add constraint marketplace_order_events_event_type_check
  check (event_type in ('order_placed','seller_accepted','shipped','delivery_marked','buyer_confirmed','dispute_opened','status_note'));

create or replace function public.marketplace_log_order_placed()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.marketplace_order_events(order_id,actor_id,event_type,message,metadata)
  values(new.id,new.buyer_id,'order_placed','Order placed and payment secured in escrow',jsonb_build_object('order_ref',new.order_ref,'total',new.total));
  return new;
end;
$$;

create or replace function public.marketplace_log_buyer_confirmation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.status = 'delivered' and new.status = 'confirmed' then
    insert into public.marketplace_order_events(order_id,actor_id,event_type,message,metadata)
    values(new.id,auth.uid(),'buyer_confirmed','Buyer confirmed delivery and escrow release',jsonb_build_object('confirmed_at',coalesce(new.confirmed_at,now())));
  end if;
  return new;
end;
$$;

drop trigger if exists trg_marketplace_order_event_placed on public.marketplace_orders;
create trigger trg_marketplace_order_event_placed
after insert on public.marketplace_orders
for each row execute function public.marketplace_log_order_placed();

drop trigger if exists trg_marketplace_order_event_buyer_confirmation on public.marketplace_orders;
create trigger trg_marketplace_order_event_buyer_confirmation
after update of status on public.marketplace_orders
for each row when (old.status is distinct from new.status)
execute function public.marketplace_log_buyer_confirmation();

revoke all on function public.marketplace_log_order_placed() from public, anon, authenticated;
revoke all on function public.marketplace_log_buyer_confirmation() from public, anon, authenticated;
