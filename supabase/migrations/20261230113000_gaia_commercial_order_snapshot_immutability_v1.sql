-- Ensure warehouse currency changes pass the country guard and transaction snapshots are immutable.
drop trigger if exists trg_warehouse_company_country_guard on public.warehouse_companies;
create trigger trg_warehouse_company_country_guard before insert or update of owner_id,country_code,currency_code
on public.warehouse_companies for each row execute function private.guard_commercial_catalogue_write();
drop trigger if exists trg_warehouse_unit_country_guard on public.warehouse_units;
create trigger trg_warehouse_unit_country_guard before insert or update of company_id,country_code,currency_code
on public.warehouse_units for each row execute function private.guard_commercial_catalogue_write();

create or replace function private.prevent_commercial_order_snapshot_change()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
  if new.country_code is distinct from old.country_code or new.currency_code is distinct from old.currency_code then
    raise exception 'COMMERCIAL_ORDER_COUNTRY_CURRENCY_SNAPSHOT_IMMUTABLE' using errcode='23514';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_marketplace_order_snapshot_immutable on public.marketplace_orders;
create trigger trg_marketplace_order_snapshot_immutable before update of country_code,currency_code
on public.marketplace_orders for each row execute function private.prevent_commercial_order_snapshot_change();
drop trigger if exists trg_input_order_snapshot_immutable on public.input_orders;
create trigger trg_input_order_snapshot_immutable before update of country_code,currency_code
on public.input_orders for each row execute function private.prevent_commercial_order_snapshot_change();
drop trigger if exists trg_warehouse_booking_snapshot_immutable on public.warehouse_bookings;
create trigger trg_warehouse_booking_snapshot_immutable before update of country_code,currency_code
on public.warehouse_bookings for each row execute function private.prevent_commercial_order_snapshot_change();
revoke all on function private.prevent_commercial_order_snapshot_change() from public,anon,authenticated;
