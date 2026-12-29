-- Harden input-order payment settlement. Only the verified Paystack webhook
-- (service_role) may transition an order to paid.
CREATE OR REPLACE FUNCTION public.mark_input_order_paid(
  p_order_id uuid,
  p_reference text,
  p_amount numeric
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
declare
  v_order input_orders;
  v_provider_user uuid;
begin
  if p_order_id is null or coalesce(trim(p_reference), '') = '' or p_amount is null or p_amount <= 0 then
    raise exception 'invalid payment settlement arguments';
  end if;

  select * into v_order
  from public.input_orders
  where id = p_order_id
  for update;

  if not found then raise exception 'order not found'; end if;

  if v_order.payment_status = 'paid' then
    if v_order.payment_reference = p_reference then return false; end if;
    raise exception 'order already paid with a different reference';
  end if;

  if v_order.payment_status <> 'pending' then raise exception 'order is not pending'; end if;
  if v_order.payment_reference is distinct from p_reference then raise exception 'payment reference does not match order'; end if;
  if round(v_order.total_ngn * 100) <> round(p_amount * 100) then raise exception 'payment amount mismatch'; end if;
  if coalesce(v_order.currency_code, 'NGN') <> 'NGN' then raise exception 'unsupported input order currency'; end if;

  update public.input_orders
  set payment_status = 'paid', payment_reference = p_reference,
      paid_at = now(), status = 'paid', updated_at = now()
  where id = p_order_id;

  select user_id into v_provider_user from public.input_providers where id = v_order.provider_id;
  if v_provider_user is null then
    select user_id into v_provider_user from public.input_providers where user_id = v_order.provider_id;
  end if;

  if v_provider_user is not null then
    perform public.send_notification(
      v_provider_user, 'input_order_paid',
      'New paid input order — ₦' || round(v_order.total_ngn)::text,
      'A farmer has paid. Confirm and ship the order.',
      jsonb_build_object('kind','input_order','order_id',v_order.id,'route','/provider/orders'),
      'input_paid_' || v_order.id::text
    );
  end if;

  return true;
end
$function$;

REVOKE ALL ON FUNCTION public.mark_input_order_paid(uuid, text, numeric)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_input_order_paid(uuid, text, numeric)
  TO service_role;
