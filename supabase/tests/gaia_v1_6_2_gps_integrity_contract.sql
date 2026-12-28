DO $$ DECLARE r text; a text; BEGIN
 IF has_function_privilege('anon','public.gaia_record_driver_location(numeric,numeric,numeric,numeric,numeric,timestamptz,text)','execute') OR has_function_privilege('anon','public.gaia_assess_driver_trajectory(text)','execute') THEN RAISE EXCEPTION 'anon GPS RPC access'; END IF;
 IF NOT has_function_privilege('authenticated','public.gaia_record_driver_location(numeric,numeric,numeric,numeric,numeric,timestamptz,text)','execute') OR NOT has_function_privilege('authenticated','public.gaia_assess_driver_trajectory(text)','execute') THEN RAISE EXCEPTION 'authenticated GPS grants missing'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_indexes WHERE schemaname='public' AND indexname='gaia_driver_trajectory_location_event_unique') THEN RAISE EXCEPTION 'event idempotency index missing'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.gaia_driver_trajectory_events'::regclass AND conname='gaia_driver_trajectory_events_event_type_check' AND pg_get_constraintdef(oid) LIKE '%out_of_order_location%') THEN RAISE EXCEPTION 'out-of-order event type missing'; END IF;
 SELECT pg_get_functiondef('public.gaia_record_driver_location(numeric,numeric,numeric,numeric,numeric,timestamptz,text)'::regprocedure) INTO r;
 SELECT pg_get_functiondef('public.gaia_assess_driver_trajectory(text)'::regprocedure) INTO a;
 IF position('30 seconds' in r)=0 OR position('24 hours' in r)=0 OR position('out_of_order_location' in r)=0 THEN RAISE EXCEPTION 'GPS sequence/recovery guards missing'; END IF;
 IF position('160' in a)=0 OR position('500' in a)=0 OR position('geofence_is_advisory' in a)=0 THEN RAISE EXCEPTION 'trajectory anomaly/geofence contract missing'; END IF;
 RAISE NOTICE 'GAIA Driver v1.6.2 static GPS contract passed; spoof resistance remains unproven.';
END $$;