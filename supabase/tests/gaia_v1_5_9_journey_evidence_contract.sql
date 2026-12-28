DO $$
DECLARE v_start text; v_accept text; v_deliver text;
BEGIN
 IF EXISTS (SELECT 1 FROM storage.buckets WHERE id IN ('delivery-photos','expense-receipts') AND public) THEN
   RAISE EXCEPTION 'driver evidence buckets must be private';
 END IF;
 IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects'
   AND policyname IN ('Public read delivery photos','Allow public receipt reads')) THEN
   RAISE EXCEPTION 'legacy public evidence read policy remains';
 END IF;
 IF has_function_privilege('anon','public.accept_dispatch_offer(uuid)','execute')
   OR has_function_privilege('anon','public.start_trip(uuid)','execute')
   OR has_function_privilege('anon','public.deliver_trip(uuid,numeric,text,text)','execute') THEN
   RAISE EXCEPTION 'anon can invoke driver journey mutations';
 END IF;
 SELECT pg_get_functiondef('public.start_trip(uuid)'::regprocedure) INTO v_start;
 SELECT pg_get_functiondef('public.accept_dispatch_offer(uuid)'::regprocedure) INTO v_accept;
 SELECT pg_get_functiondef('public.deliver_trip(uuid,numeric,text,text)'::regprocedure) INTO v_deliver;
 IF position('driver_shifts' in v_start)=0 OR position('driver_due_diligence_dispatch_eligible' in v_start)=0
   OR position('warehouse verification' in v_start)=0 THEN RAISE EXCEPTION 'departure revalidation missing'; END IF;
 IF position('pg_advisory_xact_lock' in v_accept)=0 OR position('driver_shifts' in v_accept)=0
   OR position('driver already has an active movement' in v_accept)=0 THEN RAISE EXCEPTION 'dispatch acceptance concurrency/state guards missing'; END IF;
 IF position('storage.objects' in v_deliver)=0 OR position('delivery-photos' in v_deliver)=0
   OR position('authenticated driver folder' in v_deliver)=0 THEN RAISE EXCEPTION 'delivery evidence provenance checks missing'; END IF;
 RAISE NOTICE 'GAIA Driver v1.5.9 static contract passed; no real driver or warehouse transaction was fabricated.';
END $$;