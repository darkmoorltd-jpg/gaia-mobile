DO $$ DECLARE d text; BEGIN
 IF has_function_privilege('anon','public.gaia_receive_warehouse_movement(uuid,numeric,text,text,text,text)','execute') THEN RAISE EXCEPTION 'anon can receive warehouse movement'; END IF;
 IF NOT has_function_privilege('authenticated','public.gaia_receive_warehouse_movement(uuid,numeric,text,text,text,text)','execute') THEN RAISE EXCEPTION 'authenticated receiver grant missing'; END IF;
 SELECT pg_get_functiondef('public.gaia_receive_warehouse_movement(uuid,numeric,text,text,text,text)'::regprocedure) INTO d;
 IF position('storage.objects' in d)=0 OR position('receiver-signatures' in d)=0 THEN RAISE EXCEPTION 'receipt evidence object validation missing'; END IF;
 IF position('blocked_reconciliation' in d)=0 OR position('p_verified_weight_kg IS DISTINCT FROM v_driver_delivered' in d)=0 THEN RAISE EXCEPTION 'variance payout hold missing'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.batch_movements'::regclass AND tgname='gaia_record_movement_weight_reconciliation' AND NOT tgisinternal) THEN RAISE EXCEPTION 'quantity reconciliation trigger missing'; END IF;
 RAISE NOTICE 'GAIA Driver v1.6.0 static contract passed; no physical receipt or payout was created.';
END $$;