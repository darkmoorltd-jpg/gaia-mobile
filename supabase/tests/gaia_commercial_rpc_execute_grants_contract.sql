-- Commercial RPC execute-grant contract.
DO $$
BEGIN
  IF has_function_privilege('anon', 'public.create_booking_intent(uuid,date,date,numeric,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'anon must not execute create_booking_intent';
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.create_booking_intent(uuid,date,date,numeric,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'authenticated must execute create_booking_intent';
  END IF;
  IF has_function_privilege('anon', 'public.input_create_order(uuid,numeric,text,text,text,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'anon must not execute input_create_order';
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.input_create_order(uuid,numeric,text,text,text,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'authenticated must execute input_create_order';
  END IF;
  IF has_function_privilege('authenticated', 'public.create_warehouse_booking(uuid,date,date,numeric,text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.create_warehouse_booking(uuid,date,date,numeric,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'authenticated must not execute legacy paid warehouse booking RPCs';
  END IF;
END $$;
