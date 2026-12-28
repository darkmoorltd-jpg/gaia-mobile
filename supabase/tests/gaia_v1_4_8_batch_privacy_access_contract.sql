-- GAIA v1.4.8 Farm Origin Privacy & Batch Access Contract
-- Catalog and privilege assertions only; no production fixtures are created.
DO $$
DECLARE v_def text;
BEGIN
 IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.batches'::regclass)
 OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.batch_events'::regclass) THEN
  RAISE EXCEPTION 'Batch and event RLS must remain enabled';
 END IF;

 IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='batches'
   AND policyname IN ('read_batches','wh_update_batches','own_batches'))
 OR EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='batch_events'
   AND policyname='read_events') THEN
  RAISE EXCEPTION 'Legacy broad batch/event policy remains';
 END IF;

 IF has_table_privilege('anon','public.batches','SELECT')
 OR has_table_privilege('anon','public.batch_events','SELECT')
 OR has_table_privilege('anon','public.gaia_supply_chain_events','SELECT')
 OR has_table_privilege('anon','public.gaia_batch_evidence','SELECT')
 OR has_table_privilege('anon','public.gaia_batch_participants','SELECT')
 OR has_table_privilege('anon','public.gaia_consumer_product_units','SELECT') THEN
  RAISE EXCEPTION 'Anonymous direct traceability table read remains';
 END IF;

 IF has_table_privilege('authenticated','public.batches','UPDATE')
 OR has_table_privilege('authenticated','public.batches','DELETE')
 OR has_table_privilege('authenticated','public.batch_events','UPDATE')
 OR has_table_privilege('authenticated','public.batch_events','DELETE')
 OR has_table_privilege('authenticated','public.gaia_supply_chain_events','UPDATE')
 OR has_table_privilege('authenticated','public.gaia_supply_chain_events','DELETE')
 OR has_table_privilege('authenticated','public.gaia_batch_evidence','UPDATE')
 OR has_table_privilege('authenticated','public.gaia_batch_evidence','DELETE')
 OR has_table_privilege('authenticated','public.gaia_batch_participants','INSERT')
 OR has_table_privilege('authenticated','public.gaia_batch_participants','UPDATE')
 OR has_table_privilege('authenticated','public.gaia_batch_participants','DELETE')
 OR has_table_privilege('authenticated','public.gaia_consumer_product_units','INSERT')
 OR has_table_privilege('authenticated','public.gaia_consumer_product_units','UPDATE')
 OR has_table_privilege('authenticated','public.gaia_consumer_product_units','DELETE') THEN
  RAISE EXCEPTION 'Protected traceability table mutation grant remains';
 END IF;

 IF NOT has_table_privilege('authenticated','public.batches','SELECT')
 OR NOT has_table_privilege('authenticated','public.batches','INSERT')
 OR NOT has_table_privilege('authenticated','public.batch_events','SELECT')
 OR NOT has_table_privilege('authenticated','public.batch_events','INSERT') THEN
  RAISE EXCEPTION 'Farmer batch read/create privileges missing';
 END IF;

 IF NOT has_function_privilege('authenticated','gaia_private.gaia_batch_access_authorized(uuid)','execute')
 OR has_function_privilege('anon','gaia_private.gaia_batch_access_authorized(uuid)','execute') THEN
  RAISE EXCEPTION 'Private batch authorization helper grants incorrect';
 END IF;
 SELECT pg_get_functiondef('gaia_private.gaia_batch_access_authorized(uuid)'::regprocedure) INTO v_def;
 IF position('SECURITY DEFINER' IN upper(v_def))=0
 OR position('search_path TO ''''' IN v_def)=0
 OR position('batch_movements' IN v_def)=0
 OR position('gaia_warehouse_receiver_memberships' IN v_def)=0 THEN
  RAISE EXCEPTION 'Batch authorization helper is not safely scoped';
 END IF;

 IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname='public'
   AND indexname='gaia_batch_events_one_harvest_per_batch') THEN
  RAISE EXCEPTION 'One-harvest-event idempotency index missing';
 END IF;

 IF NOT has_function_privilege('authenticated',
   'public.gaia_create_harvest_batch(text,text,numeric,text,numeric,text,text,jsonb,numeric,numeric,jsonb,numeric,date,uuid,text,text)','execute')
 OR has_function_privilege('anon',
   'public.gaia_create_harvest_batch(text,text,numeric,text,numeric,text,text,jsonb,numeric,numeric,jsonb,numeric,date,uuid,text,text)','execute') THEN
  RAISE EXCEPTION 'Harvest creation RPC grants incorrect';
 END IF;

 IF NOT has_function_privilege('anon','public.gaia_public_consumer_trace(uuid)','execute')
 OR NOT has_function_privilege('authenticated','public.gaia_public_consumer_trace(uuid)','execute') THEN
  RAISE EXCEPTION 'Public QR RPC grants incorrect';
 END IF;
 SELECT pg_get_functiondef('public.gaia_public_consumer_trace(uuid)'::regprocedure) INTO v_def;
 IF position('SECURITY DEFINER' IN upper(v_def))=0
 OR position('search_path TO ''''' IN v_def)=0
 OR position('farm_boundary_approved' IN v_def)=0
 OR position('evidence_reference' IN v_def)>0 THEN
  RAISE EXCEPTION 'Public QR trace response or definer contract failed';
 END IF;
END $$;
