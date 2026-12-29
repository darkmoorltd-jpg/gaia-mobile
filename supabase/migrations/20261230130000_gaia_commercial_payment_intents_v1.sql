create table if not exists public.commercial_payment_intents (
 id uuid primary key default gen_random_uuid(),
 reference text not null unique,
 user_id uuid not null references auth.users(id) on delete restrict,
 purpose text not null check (purpose in ('warehouse_booking','input_order')),
 resource_id uuid not null,
 amount_kobo bigint not null check (amount_kobo > 0),
 currency_code text not null check (currency_code = 'NGN'),
 metadata jsonb not null default '{}'::jsonb,
 status text not null default 'pending' check (status in ('pending','paid','failed','expired')),
 paystack_transaction_id text,
 created_at timestamptz not null default now(),
 expires_at timestamptz not null default (now() + interval '30 minutes'),
 paid_at timestamptz,
 constraint commercial_payment_intents_paid_consistency check (
  (status='paid' and paid_at is not null and paystack_transaction_id is not null) or status<>'paid'
 )
);
create index if not exists commercial_payment_intents_resource_idx on public.commercial_payment_intents(purpose,resource_id,created_at desc);
create index if not exists commercial_payment_intents_user_idx on public.commercial_payment_intents(user_id,created_at desc);
alter table public.commercial_payment_intents enable row level security;
revoke all on public.commercial_payment_intents from public,anon,authenticated;
grant select,insert,update on public.commercial_payment_intents to service_role;

create or replace function public.mark_input_order_paid(p_order_id uuid,p_reference text,p_amount numeric)
returns boolean language plpgsql security definer set search_path=public as $function$
declare v_order public.input_orders; v_intent public.commercial_payment_intents; v_provider_user uuid; v_amount_kobo bigint;
begin
 if p_order_id is null or coalesce(trim(p_reference),'')='' or p_amount is null or p_amount<=0 then raise exception 'invalid payment settlement arguments'; end if;
 v_amount_kobo:=round(p_amount*100);
 select * into v_order from public.input_orders where id=p_order_id for update;
 if not found then raise exception 'order not found'; end if;
 if v_order.payment_status='paid' then
  if v_order.payment_reference=p_reference then return false; end if;
  raise exception 'order already paid with a different reference';
 end if;
 if v_order.payment_status<>'pending' then raise exception 'order is not pending'; end if;
 if v_order.payment_reference is distinct from p_reference then raise exception 'payment reference does not match order'; end if;
 if round(v_order.total_ngn*100)<>v_amount_kobo then raise exception 'payment amount mismatch'; end if;
 if coalesce(v_order.currency_code,'NGN')<>'NGN' then raise exception 'unsupported input order currency'; end if;
 select * into v_intent from public.commercial_payment_intents where reference=p_reference and purpose='input_order' and resource_id=p_order_id for update;
 if not found or v_intent.status<>'pending' then raise exception 'valid pending payment intent not found'; end if;
 if v_intent.user_id is distinct from v_order.buyer_id or v_intent.amount_kobo<>v_amount_kobo or v_intent.currency_code<>'NGN' or v_intent.expires_at<now() then raise exception 'payment intent mismatch or expired'; end if;
 update public.input_orders set payment_status='paid',payment_reference=p_reference,paid_at=now(),status='paid',updated_at=now() where id=p_order_id;
 update public.commercial_payment_intents set status='paid',paystack_transaction_id=coalesce(paystack_transaction_id,'verified-webhook'),paid_at=now() where id=v_intent.id;
 select user_id into v_provider_user from public.input_providers where id=v_order.provider_id;
 if v_provider_user is null then select user_id into v_provider_user from public.input_providers where user_id=v_order.provider_id; end if;
 if v_provider_user is not null then
  perform public.send_notification(v_provider_user,'input_order_paid','New paid input order — ₦'||round(v_order.total_ngn)::text,'A farmer has paid. Confirm and ship the order.',jsonb_build_object('kind','input_order','order_id',v_order.id,'route','/provider/orders'),'input_paid_'||v_order.id::text);
 end if;
 return true;
end $function$;

create or replace function public.settle_booking(p_booking_id uuid,p_paystack_ref text,p_gross_amount numeric,p_paystack_fee numeric)
returns json language plpgsql security definer set search_path=public as $function$
declare v_booking public.warehouse_bookings; v_intent public.commercial_payment_intents; v_commission numeric; v_net numeric; v_owner uuid; v_company_name text; v_amount_kobo bigint;
begin
 if p_booking_id is null or coalesce(trim(p_paystack_ref),'')='' or p_gross_amount is null or p_gross_amount<=0 or p_paystack_fee is null or p_paystack_fee<0 or p_paystack_fee>p_gross_amount then raise exception 'invalid booking settlement arguments'; end if;
 v_amount_kobo:=round(p_gross_amount*100);
 select * into v_booking from public.warehouse_bookings where id=p_booking_id for update;
 if not found then raise exception 'booking not found'; end if;
 if v_booking.payment_status='paid' then
  if v_booking.payment_ref=p_paystack_ref then return json_build_object('ok',false,'reason','already settled'); end if;
  raise exception 'booking already paid with a different reference';
 end if;
 if coalesce(v_booking.payment_status,'pending')<>'pending' then raise exception 'booking is not payable'; end if;
 if round(v_booking.total_cost*100)<>v_amount_kobo then raise exception 'booking amount mismatch'; end if;
 if coalesce(v_booking.currency_code,'NGN')<>'NGN' then raise exception 'unsupported booking currency'; end if;
 select * into v_intent from public.commercial_payment_intents where reference=p_paystack_ref and purpose='warehouse_booking' and resource_id=p_booking_id for update;
 if not found or v_intent.status<>'pending' then raise exception 'valid pending payment intent not found'; end if;
 if v_intent.user_id is distinct from v_booking.farmer_id or v_intent.amount_kobo<>v_amount_kobo or v_intent.currency_code<>'NGN' or v_intent.expires_at<now() then raise exception 'payment intent mismatch or expired'; end if;
 v_commission:=round(p_gross_amount*0.08,2); v_net:=p_gross_amount-v_commission-p_paystack_fee;
 if v_net<0 then raise exception 'invalid settlement net amount'; end if;
 update public.warehouse_bookings set payment_status='paid',platform_commission=v_commission,paystack_fee=p_paystack_fee,company_payout=v_net,commission_rate=0.08,payment_ref=p_paystack_ref,paid_at=now() where id=p_booking_id;
 update public.commercial_payment_intents set status='paid',paystack_transaction_id=coalesce(paystack_transaction_id,'verified-webhook'),paid_at=now() where id=v_intent.id;
 select wc.owner_id,wc.company_name into v_owner,v_company_name from public.warehouse_companies wc join public.warehouse_units wu on wu.company_id=wc.id where wu.id=v_booking.unit_id;
 insert into public.ledger_entries(transaction_id,account_id,debit,credit,currency,reference_type,reference_id,description,created_at)
 values(p_paystack_ref,v_owner,0,v_net,'NGN','booking_settlement',p_booking_id,'Booking payout net of 8% commission',now()) on conflict(reference_type,reference_id,account_id) do nothing;
 perform public.send_notification(v_booking.farmer_id,'booking_paid','Booking payment received','Your booking with '||coalesce(v_company_name,'the warehouse')||' is now paid. Awaiting confirmation.',jsonb_build_object('kind','warehouse_booking','booking_id',p_booking_id,'route','/warehouse-bookings'),'booking_paid_'||p_booking_id);
 perform public.send_notification(v_owner,'booking_new_paid','New paid booking — ₦'||round(v_net)::text||' payout','A farmer has paid for storage at '||coalesce(v_company_name,'your warehouse')||'. Accept or reject within 24h.',jsonb_build_object('kind','warehouse_booking','booking_id',p_booking_id,'route','/warehouse-dashboard'),'booking_new_paid_'||p_booking_id);
 return json_build_object('ok',true,'commission',v_commission,'net',v_net);
end $function$;

revoke all on function public.mark_input_order_paid(uuid,text,numeric) from public,anon,authenticated;
grant execute on function public.mark_input_order_paid(uuid,text,numeric) to service_role;
revoke all on function public.settle_booking(uuid,text,numeric,numeric) from public,anon,authenticated;
grant execute on function public.settle_booking(uuid,text,numeric,numeric) to service_role;
