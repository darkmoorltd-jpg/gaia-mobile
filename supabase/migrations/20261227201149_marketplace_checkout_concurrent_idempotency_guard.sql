-- Prevent a concurrent retry from passing the checkout's initial idempotency lookup
-- and charging the same buyer twice under a different cart-line set.
create or replace function public.guard_marketplace_checkout_idempotency_race()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_key text;
begin
  if new.buyer_id is null or new.idempotency_key is null then
    return new;
  end if;

  v_key := split_part(new.idempotency_key, ':', 1);
  if v_key = '' then
    return new;
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(new.buyer_id::text || ':' || v_key, 0)
  );

  if exists (
    select 1
      from public.marketplace_orders existing
     where existing.buyer_id = new.buyer_id
       and split_part(existing.idempotency_key, ':', 1) = v_key
       and existing.payment_ref is distinct from new.payment_ref
  ) then
    raise exception 'Checkout idempotency key has already been processed'
      using errcode = '23505';
  end if;

  return new;
end;
$$;

revoke all on function public.guard_marketplace_checkout_idempotency_race() from public, anon, authenticated;

drop trigger if exists marketplace_orders_checkout_idempotency_guard on public.marketplace_orders;
create trigger marketplace_orders_checkout_idempotency_guard
before insert on public.marketplace_orders
for each row execute function public.guard_marketplace_checkout_idempotency_race();
