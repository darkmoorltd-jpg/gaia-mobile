alter table public.marketplace_orders
  add column if not exists checkout_payload_hash text;


-- Backfill hashes for previously completed checkouts so a retry after deployment
-- returns the original result instead of being rejected as an unknown legacy hash.
with checkout_groups as (
  select buyer_id,
         split_part(idempotency_key, ':', 1) as checkout_key,
         min(buyer_name) as delivery_name,
         min(buyer_phone) as delivery_phone,
         min(coalesce(delivery_address, '')) as delivery_address,
         min(delivery_method) as delivery_method,
         jsonb_agg(
           jsonb_build_object('listing_id', listing_id, 'quantity', quantity)
           order by listing_id
         ) as items
    from public.marketplace_orders
   where idempotency_key is not null
   group by buyer_id, split_part(idempotency_key, ':', 1)
),
hashed_groups as (
  select buyer_id, checkout_key,
         encode(digest(convert_to(
           jsonb_build_object(
             'items', items,
             'delivery_name', trim(coalesce(delivery_name, '')),
             'delivery_phone', trim(coalesce(delivery_phone, '')),
             'delivery_address', trim(coalesce(delivery_address, '')),
             'delivery_method', delivery_method
           )::text, 'UTF8'
         ), 'sha256'), 'hex') as payload_hash
    from checkout_groups
)
update public.marketplace_orders o
   set checkout_payload_hash = h.payload_hash
  from hashed_groups h
 where o.buyer_id = h.buyer_id
   and split_part(o.idempotency_key, ':', 1) = h.checkout_key
   and o.checkout_payload_hash is null;

CREATE OR REPLACE FUNCTION public.marketplace_checkout_v2(p_items jsonb, p_delivery_name text, p_delivery_phone text, p_delivery_address text, p_delivery_method text, p_pin text, p_idempotency_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
declare
  v_buyer uuid:=auth.uid();
  v_wallet public.farmer_wallets%rowtype;
  v_listing public.marketplace_listings%rowtype;
  v_item record;
  v_order_id bigint;
  v_escrow_id uuid;
  v_order_ids bigint[]:='{}';
  v_total numeric(18,2):=0;
  v_subtotal numeric(18,2);
  v_delivery_fee numeric(18,2);
  v_line_delivery numeric(18,2):=0;
  v_commission_pct numeric(8,4);
  v_commission numeric(18,2);
  v_seller_net numeric(18,2);
  v_ref text;
  v_tx uuid:=gen_random_uuid();
  v_new_balance numeric(18,2);
  v_expected_pin text;
  v_failures integer;
  v_existing_hash text;
  v_payload_hash text;
  v_existing_total numeric(18,2);
  v_existing_ids bigint[];
  v_seller_count integer:=0;
  v_last_seller uuid:=null;
begin
  if v_buyer is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9_-]{16,100}$' then raise exception 'A valid checkout idempotency key is required'; end if;
  if p_items is null or jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'Cart must be a JSON array' using errcode='22023';
  end if;
  if jsonb_array_length(p_items)=0 or jsonb_array_length(p_items)>50 then
    raise exception 'Cart must contain between 1 and 50 items' using errcode='22023';
  end if;
  if p_delivery_method is null or p_delivery_method not in ('home','pickup') then
    raise exception 'Invalid delivery method' using errcode='22023';
  end if;
  if length(trim(coalesce(p_delivery_name,'')))<2 or length(trim(coalesce(p_delivery_phone,'')))<7
     or (p_delivery_method='home' and length(trim(coalesce(p_delivery_address,'')))<5) then
    raise exception 'Valid delivery name, phone and address are required' using errcode='22023';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_items) as x(listing_id bigint, quantity integer)
     where x.listing_id is null or x.listing_id<=0 or x.quantity is null or x.quantity<=0
  ) then
    raise exception 'Every cart line requires a positive listing ID and quantity' using errcode='22023';
  end if;
  if exists (
    select x.listing_id
      from jsonb_to_recordset(p_items) as x(listing_id bigint, quantity integer)
     group by x.listing_id
    having sum(x.quantity::bigint)>2147483647
  ) then
    raise exception 'Combined product quantity is too large' using errcode='22023';
  end if;

  -- Serialize all attempts for this buyer/key before the idempotency lookup.
  -- The trigger takes the same transaction-scoped advisory lock as a final guard.
  perform pg_advisory_xact_lock(hashtextextended(v_buyer::text || ':' || p_idempotency_key, 0));

  -- Server-side canonical request hash. The client cannot choose or override this value.
  v_payload_hash:=encode(digest(convert_to(
    jsonb_build_object(
      'items',(select coalesce(jsonb_agg(jsonb_build_object('listing_id',q.listing_id,'quantity',q.quantity) order by q.listing_id),'[]'::jsonb)
                from (select listing_id,sum(quantity::bigint) quantity
                        from jsonb_to_recordset(p_items) as x(listing_id bigint,quantity integer)
                       group by listing_id) q),
      'delivery_name',trim(p_delivery_name),
      'delivery_phone',trim(p_delivery_phone),
      'delivery_address',trim(coalesce(p_delivery_address,'')),
      'delivery_method',p_delivery_method
    )::text,'UTF8'),'sha256'),'hex');

  select min(checkout_payload_hash),coalesce(sum(total),0),array_agg(id order by id)
    into v_existing_hash,v_existing_total,v_existing_ids
    from public.marketplace_orders
   where buyer_id=v_buyer and left(idempotency_key,length(p_idempotency_key)+1)=p_idempotency_key||':';
  if coalesce(array_length(v_existing_ids,1),0)>0 then
    if v_existing_hash is distinct from v_payload_hash then
      raise exception 'Checkout idempotency key was already used with a different payload'
        using errcode='22023';
    end if;
    return jsonb_build_object('ok',true,'already_processed',true,
      'reference',(select regexp_replace(order_ref,'-[0-9]+$','') from public.marketplace_orders where id=v_existing_ids[1]),
      'total',v_existing_total,'order_ids',to_jsonb(v_existing_ids));
  end if;

  select * into v_wallet from public.farmer_wallets where user_id=v_buyer for update;
  if not found then return jsonb_build_object('ok',false,'code','WALLET_NOT_FOUND','message','Wallet not found.'); end if;
  if v_wallet.pin_hash is null then return jsonb_build_object('ok',false,'code','PIN_NOT_SET','message','Set your wallet PIN before paying.'); end if;
  if v_wallet.pin_locked_until is not null and v_wallet.pin_locked_until>now() then
    return jsonb_build_object('ok',false,'code','PIN_LOCKED','message','Too many incorrect attempts. Try again later.');
  end if;
  if p_pin is null or p_pin !~ '^[0-9]{4}$' then return jsonb_build_object('ok',false,'code','INVALID_PIN_FORMAT','message','Enter your four-digit wallet PIN.'); end if;
  v_expected_pin:=encode(digest(v_buyer::text||':'||p_pin||':'||'gaia-wallet-pepper-v1','sha256'),'hex');
  if v_wallet.pin_hash<>v_expected_pin then
    v_failures:=coalesce(v_wallet.failed_pin_attempts,0)+1;
    update public.farmer_wallets set failed_pin_attempts=v_failures,
      pin_locked_until=case when v_failures>=3 then now()+interval '30 minutes' else pin_locked_until end,
      updated_at=now() where user_id=v_buyer;
    return jsonb_build_object('ok',false,'code','INVALID_PIN',
      'message',case when v_failures>=3 then 'PIN locked for 30 minutes after three failed attempts.' else 'Incorrect wallet PIN.' end);
  end if;
  update public.farmer_wallets set failed_pin_attempts=0,pin_locked_until=null where user_id=v_buyer;

  select coalesce(delivery_fee,2500),coalesce(commission_pct,5)
    into v_delivery_fee,v_commission_pct from public.marketplace_config where id=1;
  v_delivery_fee:=coalesce(v_delivery_fee,2500);
  v_commission_pct:=coalesce(v_commission_pct,5);
  if v_commission_pct<0 or v_commission_pct>30 then raise exception 'Marketplace commission configuration is invalid'; end if;

  -- Lock inventory in deterministic seller/listing order and validate every cart line.
  for v_item in
    select x.listing_id,sum(x.quantity)::integer quantity
      from jsonb_to_recordset(p_items) as x(listing_id bigint,quantity integer)
      left join public.marketplace_listings l on l.id=x.listing_id
     group by x.listing_id,l.seller_id
     order by l.seller_id nulls first,x.listing_id
  loop
    if v_item.listing_id is null or v_item.quantity is null or v_item.quantity<=0 then raise exception 'Invalid cart item'; end if;
    select * into v_listing from public.marketplace_listings where id=v_item.listing_id for update;
    if not found then raise exception 'A product in your cart no longer exists'; end if;
    if v_listing.seller_id=v_buyer then raise exception 'You cannot purchase your own listing'; end if;
    if v_listing.approval_status<>'approved' or coalesce(v_listing.sold,false) then raise exception 'A product in your cart is unavailable'; end if;
    if v_listing.quantity<v_item.quantity then raise exception 'Insufficient stock for %',v_listing.title; end if;
    if v_listing.price is null or v_listing.price<=0 then raise exception 'A product has an invalid price'; end if;
    v_total:=v_total+round(v_listing.price*v_item.quantity,2);
  end loop;

  select count(distinct l.seller_id) into v_seller_count
    from jsonb_to_recordset(p_items) as x(listing_id bigint,quantity integer)
    join public.marketplace_listings l on l.id=x.listing_id;
  if p_delivery_method='home' then v_total:=v_total+(v_delivery_fee*v_seller_count); end if;

  if coalesce(v_wallet.balance,0)<v_total then
    return jsonb_build_object('ok',false,'code','INSUFFICIENT_BALANCE','message','Insufficient wallet balance.',
      'required',v_total,'available',coalesce(v_wallet.balance,0));
  end if;

  update public.farmer_wallets set balance=coalesce(balance,0)-v_total,
    daily_sent_total=coalesce(daily_sent_total,0)+v_total,updated_at=now()
   where user_id=v_buyer and coalesce(balance,0)>=v_total returning balance into v_new_balance;
  if not found then return jsonb_build_object('ok',false,'code','INSUFFICIENT_BALANCE','message','Insufficient wallet balance.'); end if;

  v_ref:='GAIA-'||to_char(now(),'YYYYMMDD')||'-'||upper(substr(gen_random_uuid()::text,1,8));
  insert into public.wallet_transactions
    (user_id,type,amount,status,reference,description,direction,balance_after,meta,created_at)
  values
    (v_buyer,'debit',v_total,'completed','MKT-'||v_ref,'GAIA Marketplace checkout','out',v_new_balance,
     jsonb_build_object('order_reference',v_ref,'idempotency_key',p_idempotency_key),now());

  v_last_seller:=null;
  for v_item in
    select x.listing_id,sum(x.quantity)::integer quantity
      from jsonb_to_recordset(p_items) as x(listing_id bigint,quantity integer)
      left join public.marketplace_listings l on l.id=x.listing_id
     group by x.listing_id,l.seller_id
     order by l.seller_id nulls first,x.listing_id
  loop
    select * into v_listing from public.marketplace_listings where id=v_item.listing_id;
    if v_last_seller is distinct from v_listing.seller_id then
      v_line_delivery:=case when p_delivery_method='home' then v_delivery_fee else 0 end;
      v_last_seller:=v_listing.seller_id;
    else
      v_line_delivery:=0;
    end if;
    v_subtotal:=round(v_listing.price*v_item.quantity,2);
    v_commission_pct:=coalesce(public.seller_commission_pct(v_listing.seller_id),5);
    if v_commission_pct<0 or v_commission_pct>30 then raise exception 'Seller commission configuration is invalid'; end if;
    v_commission:=round(v_subtotal*v_commission_pct/100,2);
    v_seller_net:=v_subtotal-v_commission;

    insert into public.marketplace_orders
      (order_ref,buyer_id,seller_id,listing_id,listing_title,listing_image,quantity,subtotal,
       delivery_fee,total,status,payment_ref,paid_at,delivery_address,delivery_method,buyer_name,buyer_phone,
       platform_fee,seller_net,platform_commission,paystack_fee,idempotency_key,checkout_payload_hash,created_at)
    values
      (v_ref||'-'||v_listing.id,v_buyer,v_listing.seller_id,v_listing.id,v_listing.title,
       case when coalesce(array_length(v_listing.images,1),0)>0 then v_listing.images[1] else null end,
       v_item.quantity,v_subtotal,v_line_delivery,v_subtotal+v_line_delivery,
       'paid',v_ref,now(),nullif(trim(coalesce(p_delivery_address,'')),''),
       p_delivery_method,trim(p_delivery_name),trim(p_delivery_phone),
       v_commission+v_line_delivery,v_seller_net,v_commission,0,p_idempotency_key||':'||v_listing.id,v_payload_hash,now())
    returning id into v_order_id;

    update public.marketplace_listings set quantity=quantity-v_item.quantity,
      sold=(quantity-v_item.quantity)<=0,updated_at=now() where id=v_listing.id;

    insert into public.marketplace_escrow
      (order_id,buyer_id,seller_id,amount,platform_fee,seller_net,status,commission,held_at)
    values
      (v_order_id,v_buyer,v_listing.seller_id,v_subtotal+v_line_delivery,
       v_commission+v_line_delivery,v_seller_net,'held',v_commission,now())
    returning id into v_escrow_id;

    update public.marketplace_orders set escrow_id=v_escrow_id where id=v_order_id;
    v_order_ids:=array_append(v_order_ids,v_order_id);

    insert into public.commerce_ledger_entries
      (transaction_id,account_type,owner_id,debit,credit,reference_type,reference_id,event_key,metadata)
    values
      (v_tx,'marketplace_escrow',v_buyer,0,v_subtotal+v_line_delivery,
       'marketplace_checkout',v_order_id::text,'mkt-checkout-escrow-'||v_order_id::text,
       jsonb_build_object('seller_id',v_listing.seller_id,'order_ref',v_ref));
  end loop;

  insert into public.commerce_ledger_entries
    (transaction_id,account_type,owner_id,debit,credit,reference_type,reference_id,event_key,metadata)
  values
    (v_tx,'wallet',v_buyer,v_total,0,'marketplace_checkout',v_ref,
     'mkt-checkout-wallet-'||v_ref,jsonb_build_object('balance_after',v_new_balance));

  delete from public.marketplace_carts where buyer_id=v_buyer;
  delete from public.marketplace_cart where user_id=v_buyer;
  return jsonb_build_object('ok',true,'reference',v_ref,'total',v_total,
    'delivery_fee_total',case when p_delivery_method='home' then v_delivery_fee*v_seller_count else 0 end,
    'order_ids',to_jsonb(v_order_ids),'balance_after',v_new_balance);
end;
$function$;

comment on column public.marketplace_orders.checkout_payload_hash is
  'SHA-256 hash of canonical checkout items and delivery fields; prevents idempotency-key reuse with a different request.';
