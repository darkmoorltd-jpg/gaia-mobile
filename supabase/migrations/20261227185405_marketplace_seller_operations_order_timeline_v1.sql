-- Seller operations and auditable buyer shipment timeline.
create table if not exists public.marketplace_order_events (
  id uuid primary key default gen_random_uuid(),
  order_id bigint not null references public.marketplace_orders(id) on delete restrict,
  actor_id uuid references auth.users(id) on delete set null,
  event_type text not null check (event_type in (
    'seller_accepted','shipped','delivery_marked','buyer_confirmed','dispute_opened','status_note'
  )),
  visibility text not null default 'parties' check (visibility in ('parties','admin')),
  message text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists marketplace_order_events_order_created_idx
  on public.marketplace_order_events(order_id, created_at desc);
alter table public.marketplace_order_events enable row level security;
drop policy if exists marketplace_order_events_party_read on public.marketplace_order_events;
create policy marketplace_order_events_party_read
  on public.marketplace_order_events for select to authenticated
  using (
    visibility = 'parties' and exists (
      select 1 from public.marketplace_orders o
      where o.id = marketplace_order_events.order_id
        and (o.buyer_id = (select auth.uid()) or o.seller_id = (select auth.uid()))
    )
    or public.is_admin()
  );
revoke all on public.marketplace_order_events from anon, authenticated;
grant select on public.marketplace_order_events to authenticated;
revoke insert, update, delete on public.marketplace_order_events from anon, authenticated;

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
  select * into v_order
    from public.marketplace_orders
    where id = p_order_id::bigint
    for update;
  if not found then raise exception 'order not found'; end if;
  if v_order.seller_id <> auth.uid() then raise exception 'not your order'; end if;
  if v_order.status <> 'paid' then raise exception 'order cannot be accepted from status %', v_order.status; end if;
  if exists (
    select 1 from public.marketplace_disputes d
    where d.order_id::text = v_order.id::text
      and d.status in ('open','seller_responded','auto_escalated')
  ) then raise exception 'order has an active dispute'; end if;

  update public.marketplace_orders
    set status = 'confirmed', confirmed_at = now()
    where id = v_order.id;

  insert into public.marketplace_order_events(order_id,actor_id,event_type,message,metadata)
  values (v_order.id,auth.uid(),'seller_accepted','Seller accepted the order',jsonb_build_object('previous_status','paid','new_status','confirmed'));

  return json_build_object('ok',true,'order_id',v_order.id,'status','confirmed');
end;
$$;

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
  select * into v_order from public.marketplace_orders
    where id = p_order_id::bigint for update;
  if not found then raise exception 'order not found'; end if;
  if v_order.seller_id <> auth.uid() then raise exception 'not your order'; end if;
  -- Paid orders placed before Seller Acceptance launched remain shippable.
  if v_order.status not in ('paid','confirmed') then
    raise exception 'cannot ship: status is %', v_order.status;
  end if;
  if p_estimated_delivery is not null and p_estimated_delivery <= now() then
    raise exception 'estimated delivery must be in the future';
  end if;
  if exists (
    select 1 from public.marketplace_disputes d
    where d.order_id::text = v_order.id::text
      and d.status in ('open','seller_responded','auto_escalated')
  ) then raise exception 'order has an active dispute'; end if;

  update public.marketplace_orders set
    status = 'shipped',
    shipped_at = now(),
    carrier = coalesce(nullif(trim(p_carrier),''), carrier),
    tracking_number = coalesce(nullif(trim(p_tracking_number),''), tracking_number),
    estimated_delivery = coalesce(p_estimated_delivery, estimated_delivery)
  where id = v_order.id;

  insert into public.marketplace_order_events(order_id,actor_id,event_type,message,metadata)
  values (
    v_order.id,auth.uid(),'shipped','Seller marked the order as shipped',
    jsonb_build_object('carrier',nullif(trim(p_carrier),''),'tracking_number',nullif(trim(p_tracking_number),''),'estimated_delivery',p_estimated_delivery)
  );
  return json_build_object('ok',true,'order_id',v_order.id,'status','shipped');
end;
$$;

create or replace function public.marketplace_order_delivered(p_order_id text,p_proof_url text default null)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare v_order public.marketplace_orders;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  if p_order_id !~ '^[0-9]+$' then raise exception 'invalid order id'; end if;
  select * into v_order from public.marketplace_orders
    where id = p_order_id::bigint for update;
  if not found then raise exception 'order not found'; end if;
  if v_order.seller_id <> auth.uid() then raise exception 'not your order'; end if;
  if v_order.status <> 'shipped' then raise exception 'order not shipped'; end if;
  if exists (
    select 1 from public.marketplace_disputes d
    where d.order_id::text = v_order.id::text
      and d.status in ('open','seller_responded','auto_escalated')
  ) then raise exception 'order has an active dispute'; end if;

  update public.marketplace_orders set
    status = 'delivered',
    delivered_at = now(),
    delivery_proof_url = coalesce(nullif(trim(p_proof_url),''),delivery_proof_url)
  where id = v_order.id;

  insert into public.marketplace_order_events(order_id,actor_id,event_type,message,metadata)
  values (v_order.id,auth.uid(),'delivery_marked','Seller marked the order as delivered',jsonb_build_object('proof_url',nullif(trim(p_proof_url),'')));
  return json_build_object('ok',true,'order_id',v_order.id,'status','delivered');
end;
$$;

revoke all on function public.marketplace_accept_order(text) from public, anon, authenticated;
grant execute on function public.marketplace_accept_order(text) to authenticated;
revoke all on function public.marketplace_ship_order(text,text,text,timestamptz) from public, anon, authenticated;
grant execute on function public.marketplace_ship_order(text,text,text,timestamptz) to authenticated;
revoke all on function public.marketplace_order_delivered(text,text) from public, anon, authenticated;
grant execute on function public.marketplace_order_delivered(text,text) to authenticated;

alter publication supabase_realtime add table public.marketplace_order_events;
