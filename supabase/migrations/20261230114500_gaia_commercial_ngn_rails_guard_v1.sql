-- Legacy wallet/payment rails are NGN-denominated; block non-NGN transaction execution until multi-currency rails exist.
create or replace function private.guard_commercial_order_country()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_buyer uuid; v_country text; v_currency text; v_seller uuid; v_provider_user uuid;
begin
  if tg_table_name='marketplace_orders' then
    v_buyer:=new.buyer_id;
    select country_code,currency_code,seller_id into v_country,v_currency,v_seller from public.marketplace_listings where id=new.listing_id;
    if v_country is null or v_currency is null then raise exception 'LISTING_COUNTRY_OR_CURRENCY_UNCONFIGURED' using errcode='23514'; end if;
    if v_currency<>'NGN' then raise exception 'MARKETPLACE_CHECKOUT_CURRENCY_NOT_YET_SUPPORTED' using errcode='0A000'; end if;
    if not exists(select 1 from public.commercial_jurisdiction_memberships where user_id=v_buyer and country_code=v_country and status='approved') then raise exception 'BUYER_COUNTRY_MEMBERSHIP_REQUIRED' using errcode='42501'; end if;
    if not exists(select 1 from public.commercial_jurisdiction_memberships where user_id=v_seller and country_code=v_country and status='approved') then raise exception 'SELLER_COUNTRY_MEMBERSHIP_REQUIRED' using errcode='42501'; end if;
    new.country_code:=v_country; new.currency_code:=v_currency;
  elsif tg_table_name='input_orders' then
    v_buyer:=new.buyer_id;
    select p.country_code,p.currency_code,pr.user_id into v_country,v_currency,v_provider_user from public.input_products p join public.input_providers pr on pr.id=p.provider_id where p.id=new.product_id;
    if v_country is null or v_currency is null then raise exception 'INPUT_PRODUCT_COUNTRY_OR_CURRENCY_UNCONFIGURED' using errcode='23514'; end if;
    if v_currency<>'NGN' then raise exception 'INPUT_CHECKOUT_CURRENCY_NOT_YET_SUPPORTED' using errcode='0A000'; end if;
    if not exists(select 1 from public.commercial_jurisdiction_memberships where user_id=v_buyer and country_code=v_country and status='approved') then raise exception 'BUYER_COUNTRY_MEMBERSHIP_REQUIRED' using errcode='42501'; end if;
    if not exists(select 1 from public.commercial_jurisdiction_memberships where user_id=v_provider_user and country_code=v_country and status='approved') then raise exception 'PROVIDER_COUNTRY_MEMBERSHIP_REQUIRED' using errcode='42501'; end if;
    new.country_code:=v_country; new.currency_code:=v_currency;
  elsif tg_table_name='warehouse_bookings' then
    v_buyer:=new.farmer_id;
    select u.country_code,u.currency_code,c.owner_id into v_country,v_currency,v_seller from public.warehouse_units u join public.warehouse_companies c on c.id=u.company_id where u.id=new.unit_id;
    if v_country is null or v_currency is null then raise exception 'WAREHOUSE_COUNTRY_OR_CURRENCY_UNCONFIGURED' using errcode='23514'; end if;
    if v_currency<>'NGN' then raise exception 'WAREHOUSE_BOOKING_CURRENCY_NOT_YET_SUPPORTED' using errcode='0A000'; end if;
    if not exists(select 1 from public.commercial_jurisdiction_memberships where user_id=v_buyer and country_code=v_country and status='approved') then raise exception 'FARMER_COUNTRY_MEMBERSHIP_REQUIRED' using errcode='42501'; end if;
    if not exists(select 1 from public.commercial_jurisdiction_memberships where user_id=v_seller and country_code=v_country and status='approved') then raise exception 'WAREHOUSE_OWNER_COUNTRY_MEMBERSHIP_REQUIRED' using errcode='42501'; end if;
    new.country_code:=v_country; new.currency_code:=v_currency;
  end if;
  return new;
end;
$$;
