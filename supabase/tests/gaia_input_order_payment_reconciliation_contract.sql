-- Input order payment reconciliation authorization and invariant contract.
DO $$
BEGIN
  IF has_function_privilege('anon', 'public.mark_input_order_paid(uuid,text,numeric)', 'EXECUTE') THEN
    RAISE EXCEPTION 'anon must not execute mark_input_order_paid';
  END IF;
  IF has_function_privilege('authenticated', 'public.mark_input_order_paid(uuid,text,numeric)', 'EXECUTE') THEN
    RAISE EXCEPTION 'authenticated must not execute mark_input_order_paid';
  END IF;
  IF NOT has_function_privilege('service_role', 'public.mark_input_order_paid(uuid,text,numeric)', 'EXECUTE') THEN
    RAISE EXCEPTION 'service_role must execute mark_input_order_paid';
  END IF;
END $$;

-- Settlement function must bind payment reference and exact amount to order.
DO $$
DECLARE v_definition text;
BEGIN
  SELECT pg_get_functiondef('public.mark_input_order_paid(uuid,text,numeric)'::regprocedure)
    INTO v_definition;
  IF position('payment reference does not match order' in v_definition) = 0 THEN
    RAISE EXCEPTION 'settlement must bind reference to order';
  END IF;
  IF position('payment amount mismatch' in v_definition) = 0 THEN
    RAISE EXCEPTION 'settlement must require exact amount';
  END IF;
  IF position('already paid with a different reference' in v_definition) = 0 THEN
    RAISE EXCEPTION 'settlement must reject conflicting duplicate reference';
  END IF;
END $$;
