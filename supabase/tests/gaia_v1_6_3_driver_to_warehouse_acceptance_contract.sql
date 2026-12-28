DO $$ BEGIN
 IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.driver_locations'::regclass) THEN RAISE EXCEPTION 'driver_locations RLS disabled'; END IF;
 IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.batch_movements'::regclass) THEN RAISE EXCEPTION 'batch_movements RLS disabled'; END IF;
 IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.dispatch_offers'::regclass) THEN RAISE EXCEPTION 'dispatch_offers RLS disabled'; END IF;
 IF has_function_privilege('anon','public.accept_dispatch_offer(uuid)','execute')
   OR has_function_privilege('anon','public.start_trip(uuid)','execute')
   OR has_function_privilege('anon','public.deliver_trip(uuid,numeric,text,text)','execute')
   OR has_function_privilege('anon','public.gaia_receive_warehouse_movement(uuid,numeric,text,text,text,text)','execute') THEN
   RAISE EXCEPTION 'anonymous role can mutate driver-to-warehouse lifecycle';
 END IF;
 IF has_table_privilege('authenticated','public.gaia_warehouse_inventory_ledger','insert')
   OR has_table_privilege('authenticated','public.gaia_warehouse_inventory_ledger','update')
   OR has_table_privilege('authenticated','public.payout_transfers','insert') THEN
   RAISE EXCEPTION 'client can directly mutate inventory or payout ledger';
 END IF;
 IF EXISTS(SELECT 1 FROM storage.buckets WHERE id IN ('delivery-photos','expense-receipts') AND public) THEN
   RAISE EXCEPTION 'driver evidence buckets must remain private';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.batch_movements'::regclass AND tgname='gaia_movement_custody_event' AND NOT tgisinternal)
   OR NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.batch_movements'::regclass AND tgname='gaia_guard_custody_integrity' AND NOT tgisinternal)
   OR NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.batch_movements'::regclass AND tgname='gaia_record_movement_weight_reconciliation' AND NOT tgisinternal) THEN
   RAISE EXCEPTION 'custody or quantity reconciliation triggers missing';
 END IF;
 RAISE NOTICE 'Static lifecycle contract passed. Physical E2E acceptance requires genuine driver, admin and warehouse receiver sessions and a real movement.';
END $$;