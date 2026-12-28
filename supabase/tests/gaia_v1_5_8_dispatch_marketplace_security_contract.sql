-- GAIA Driver v1.5.8 static security contract.
DO $$
BEGIN
  IF has_function_privilege('anon','public.dispatch_accept(uuid)','EXECUTE')
     OR has_function_privilege('authenticated','public.dispatch_accept(uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'legacy dispatch_accept must not be client-callable';
  END IF;
  IF has_function_privilege('anon','public.process_driver_payout(uuid)','EXECUTE')
     OR has_function_privilege('authenticated','public.process_driver_payout(uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'legacy process_driver_payout must not be client-callable';
  END IF;
  IF has_function_privilege('anon','public.log_driver_location(uuid,uuid,numeric,numeric,numeric)','EXECUTE')
     OR has_function_privilege('authenticated','public.log_driver_location(uuid,uuid,numeric,numeric,numeric)','EXECUTE') THEN
    RAISE EXCEPTION 'legacy arbitrary-driver location writer must not be client-callable';
  END IF;
  IF has_table_privilege('anon','public.payout_transfers','SELECT')
     OR has_table_privilege('anon','public.trips','SELECT') THEN
    RAISE EXCEPTION 'anonymous role can read private driver financial/trip data';
  END IF;
  IF has_table_privilege('authenticated','public.payout_transfers','INSERT')
     OR has_table_privilege('authenticated','public.payout_transfers','UPDATE')
     OR has_table_privilege('authenticated','public.payout_transfers','DELETE') THEN
    RAISE EXCEPTION 'client can mutate payout transfer ledger';
  END IF;
  IF has_table_privilege('authenticated','public.dispatch_offers','INSERT')
     OR has_table_privilege('authenticated','public.dispatch_offers','UPDATE')
     OR has_table_privilege('authenticated','public.dispatch_offers','DELETE') THEN
    RAISE EXCEPTION 'client can mutate dispatch offers';
  END IF;
  IF NOT has_function_privilege('authenticated','public.accept_dispatch_offer(uuid)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.start_trip(uuid)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.deliver_trip(uuid,numeric,text,text)','EXECUTE') THEN
    RAISE EXCEPTION 'authenticated driver workflow RPC grant missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='dispatch_offers'
      AND policyname='gaia_driver_read_own_dispatch_offers'
      AND roles @> ARRAY['authenticated']::name[]
      AND cmd='SELECT'
  ) THEN RAISE EXCEPTION 'driver-scoped dispatch policy missing'; END IF;
  RAISE NOTICE 'GAIA Driver v1.5.8 static contract passed; no authenticated user impersonation or live dispatch was performed.';
END $$;
