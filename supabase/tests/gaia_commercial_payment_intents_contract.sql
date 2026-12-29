-- Commercial payment-intent security contract.
DO $$
DECLARE
  v_rls boolean;
BEGIN
  SELECT c.relrowsecurity INTO v_rls
  FROM pg_class c WHERE c.oid='public.commercial_payment_intents'::regclass;
  IF NOT coalesce(v_rls,false) THEN RAISE EXCEPTION 'payment intents must have RLS enabled'; END IF;

  IF has_table_privilege('anon','public.commercial_payment_intents','SELECT')
     OR has_table_privilege('authenticated','public.commercial_payment_intents','SELECT')
     OR has_table_privilege('authenticated','public.commercial_payment_intents','INSERT')
     OR has_table_privilege('authenticated','public.commercial_payment_intents','UPDATE') THEN
    RAISE EXCEPTION 'client roles must not access commercial payment intents';
  END IF;
  IF NOT has_table_privilege('service_role','public.commercial_payment_intents','INSERT')
     OR NOT has_table_privilege('service_role','public.commercial_payment_intents','SELECT')
     OR NOT has_table_privilege('service_role','public.commercial_payment_intents','UPDATE') THEN
    RAISE EXCEPTION 'service_role requires payment intent CRUD privileges';
  END IF;

  IF has_function_privilege('anon','public.settle_booking(uuid,text,numeric,numeric)','EXECUTE')
     OR has_function_privilege('authenticated','public.settle_booking(uuid,text,numeric,numeric)','EXECUTE')
     OR NOT has_function_privilege('service_role','public.settle_booking(uuid,text,numeric,numeric)','EXECUTE') THEN
    RAISE EXCEPTION 'settle_booking execute grants are not service-role only';
  END IF;
  IF has_function_privilege('anon','public.mark_input_order_paid(uuid,text,numeric)','EXECUTE')
     OR has_function_privilege('authenticated','public.mark_input_order_paid(uuid,text,numeric)','EXECUTE')
     OR NOT has_function_privilege('service_role','public.mark_input_order_paid(uuid,text,numeric)','EXECUTE') THEN
    RAISE EXCEPTION 'mark_input_order_paid execute grants are not service-role only';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes WHERE schemaname='public'
      AND indexname='commercial_payment_intents_one_pending_resource_uidx'
  ) THEN RAISE EXCEPTION 'one-pending-intent-per-resource index missing'; END IF;
END $$;
