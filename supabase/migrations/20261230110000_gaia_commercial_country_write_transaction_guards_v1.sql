-- GAIA commercial country enforcement on catalogue writes and transaction creation v1
alter table public.warehouse_bookings add column if not exists currency_code text;

create or replace function private.guard_commercial_catalogue_write()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_owner uuid; v_company_country text;
begin
  if tg_table_name='marketplace_listings' then v_owner := new.seller_id;
  elsif tg_table_name='marketplace_stores' then v_owner := new.seller_id;
  elsif tg_table_name='input_providers' then v_owner := new.user_id;
  elsif tg_table_name='warehouse_companies' then v_owner := new.owner_id;
  elsif tg_table_name='input_products' then select user_id into v_owner from public.input_providers where id=new.provider_id;
  elsif tg_table_name='warehouse_units' then
    select owner_id,country_code into v_owner,v_company_country from public.warehouse_companies where id=new.company_id;
    if v_company_country is not null and new.country_code is distinct from v_company_country then raise exception 'WAREHOUSE_UNIT_COUNTRY_MISMATCH' using errcode='23514'; end if;
    if new.country_code is null then new.country_code:=v_company_country; end if;
  end if;
  if new.country_code is null or new.country_code !~ '^[A-Z]{2}$' then raise exception 'COMMERCIAL_COUNTRY_REQUIRED' using errcode='23514'; end if;
  if v_owner is null or not exists(select 1 from public.commercial_jurisdiction_memberships m where m.user_id=v_owner and m.country_code=new.country_code and m.status='approved') then raise exception 'OWNER_COUNTRY_MEMBERSHIP_REQUIRED' using errcode='42501'; end if;
  if tg_table_name='input_products' then
    if new.currency_code is null then raise exception 'PRODUCT_CURRENCY_REQUIRED' using errcode='23514'; end if;
    if new.country_code <> (select country_code from public.input_providers where id=new.provider_id) then raise exception 'PRODUCT_PROVIDER_COUNTRY_MISMATCH' using errcode='23514'; end if;
  end if;
  if tg_table_name='marketplace_listings' and new.currency_code is null then raise exception 'LISTING_CURRENCY_REQUIRED' using errcode='23514'; end if;
  return new;
end;
$$;
drop trigger if exists trg_marketplace_listing_country_guard on public.marketplace_listings;
create trigger trg_marketplace_listing_country_guard before insert or update of seller_id,country_code,currency_code on public.marketplace_listings for each row execute function private.guard_commercial_catalogue_write();
drop trigger if exists trg_marketplace_store_country_guard on public.marketplace_stores;
create trigger trg_marketplace_store_country_guard before insert or update of seller_id,country_code on public.marketplace_stores for each row execute function private.guard_commercial_catalogue_write();
drop trigger if exists trg_input_provider_country_guard on public.input_providers;
create trigger trg_input_provider_country_guard before insert or update of user_id,country_code on public.input_providers for each row execute function private.guard_commercial_catalogue_write();
drop trigger if exists trg_input_product_country_guard on public.input_products;
create trigger trg_input_product_country_guard before insert or update of provider_id,country_code,currency_code on public.input_products for each row execute function private.guard_commercial_catalogue_write();
drop trigger if exists trg_warehouse_company_country_guard on public.warehouse_companies;
create trigger trg_warehouse_company_country_guard before insert or update of owner_id,country_code on public.warehouse_companies for each row execute function private.guard_commercial_catalogue_write();
drop trigger if exists trg_warehouse_unit_country_guard on public.warehouse_units;
create trigger trg_warehouse_unit_country_guard before insert or update of company_id,country_code on public.warehouse_units for each row execute function private.guard_commercial_catalogue_write();

create or replace function private.guard_commercial_order_country()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_buyer uuid:=coalesce(new.buyer_id,new.farmer_id); v_country text; v_currency text; v_seller uuid; v_provider_user uuid;
begin
  if tg_table_name='marketplace_orders' then
    select country_code,currency_code,seller_id into v_country,v_currency,v_seller from public.marketplace_listings where id=new.listing_id;
    if v_country is null or v_currency is null then raise exception 'LISTING_COUNTRY_OR_CURRENCY_UNCONFIGURED' using errcode='23514'; end if;
    if not exists(select 1 from public.commercial_jurisdiction_memberships where user_id=v_buyer and country_code=v_country and status='approved') then raise exception 'BUYER_COUNTRY_MEMBERSHIP_REQUIRED' using errcode='42501'; end if;
    if not exists(select 1 from public.commercial_jurisdiction_memberships where user_id=v_seller and country_code=v_country and status='approved') then raise exception 'SELLER_COUNTRY_MEMBERSHIP_REQUIRED' using errcode='42501'; end if;
    new.country_code:=v_country; new.currency_code:=v_currency;
  elsif tg_table_name='input_orders' then
    select p.country_code,p.currency_code,pr.user_id into v_country,v_currency,v_provider_user from public.input_products p join public.input_providers pr on pr.id=p.provider_id where p.id=new.product_id;
    if v_country is null or v_currency is null then raise exception 'INPUT_PRODUCT_COUNTRY_OR_CURRENCY_UNCONFIGURED' using errcode='23514'; end if;
    if v_currency<>'NGN' then raise exception 'INPUT_CHECKOUT_CURRENCY_NOT_YET_SUPPORTED' using errcode='0A000'; end if;
    if not exists(select 1 from public.commercial_jurisdiction_memberships where user_id=v_buyer and country_code=v_country and status='approved') then raise exception 'BUYER_COUNTRY_MEMBERSHIP_REQUIRED' using errcode='42501'; end if;
    if not exists(select 1 from public.commercial_jurisdiction_memberships where user_id=v_provider_user and country_code=v_country and status='approved') then raise exception 'PROVIDER_COUNTRY_MEMBERSHIP_REQUIRED' using errcode='42501'; end if;
    new.country_code:=v_country; new.currency_code:=v_currency;
  elsif tg_table_name='warehouse_bookings' then
    select u.country_code,u.currency_code,c.owner_id into v_country,v_currency,v_seller from public.warehouse_units u join public.warehouse_companies c on c.id=u.company_id where u.id=new.unit_id;
    if v_country is null then raise exception 'WAREHOUSE_COUNTRY_UNCONFIGURED' using errcode='23514'; end if;
    if not exists(select 1 from public.commercial_jurisdiction_memberships where user_id=v_buyer and country_code=v_country and status='approved') then raise exception 'FARMER_COUNTRY_MEMBERSHIP_REQUIRED' using errcode='42501'; end if;
    if not exists(select 1 from public.commercial_jurisdiction_memberships where user_id=v_seller and country_code=v_country and status='approved') then raise exception 'WAREHOUSE_OWNER_COUNTRY_MEMBERSHIP_REQUIRED' using errcode='42501'; end if;
    new.country_code:=v_country; new.currency_code:=coalesce(new.currency_code,'NGN');
  end if;
  return new;
end;
$$;
drop trigger if exists trg_marketplace_order_country_guard on public.marketplace_orders;
create trigger trg_marketplace_order_country_guard before insert on public.marketplace_orders for each row execute function private.guard_commercial_order_country();
drop trigger if exists trg_input_order_country_guard on public.input_orders;
create trigger trg_input_order_country_guard before insert on public.input_orders for each row execute function private.guard_commercial_order_country();
drop trigger if exists trg_warehouse_booking_country_guard on public.warehouse_bookings;
create trigger trg_warehouse_booking_country_guard before insert on public.warehouse_bookings for each row execute function private.guard_commercial_order_country();
revoke all on function private.guard_commercial_catalogue_write() from public,anon,authenticated;
revoke all on function private.guard_commercial_order_country() from public,anon,authenticated;