-- GAIA v1.4.7 Product Lifecycle Acceptance & Migration Reproducibility
-- Safe to run against production: catalog assertions only; creates no fixtures.

DO $$
DECLARE
  v_expected integer;
  v_actual integer;
  v_definition text;
  v_rls boolean;
BEGIN
  -- Remote migration history must have a source file with the same version
  -- prefix in supabase/migrations for each of these entries.
  SELECT count(*) INTO v_actual
  FROM supabase_migrations.schema_migrations
  WHERE (version,name) IN (
    ('20261228111432','gaia_v1_4_6_product_lifecycle_operations_recall_enforcement'),
    ('20261228111511','gaia_v1_4_6_product_lifecycle_queue'),
    ('20261228111530','gaia_v1_4_6_farmer_retailer_access_directory'),
    ('20261228111538','gaia_v1_4_6_admin_lifecycle_queue_visibility'),
    ('20261228111821','gaia_v1_4_6_private_lifecycle_evidence_enforcement'),
    ('20261228111926','gaia_v1_4_6_retailer_revocation_enforced_at_sale'),
    ('20261228112159','gaia_v1_4_6_recall_authority_scope_hardening')
  );
  IF v_actual <> 7 THEN
    RAISE EXCEPTION 'Expected seven v1.4.6 migrations in remote history; found %',v_actual;
  END IF;

  -- Product identity remains immutable to clients; lifecycle is RPC-only.
  IF has_table_privilege('authenticated','public.gaia_consumer_product_units','UPDATE')
     OR has_table_privilege('authenticated','public.gaia_consumer_product_units','DELETE')
     OR has_table_privilege('anon','public.gaia_consumer_product_units','UPDATE')
     OR has_table_privilege('anon','public.gaia_consumer_product_units','DELETE') THEN
    RAISE EXCEPTION 'Direct product unit mutation privilege is present';
  END IF;

  -- All operational RPCs are authenticated-only at the API boundary.
  IF NOT has_function_privilege('authenticated','public.gaia_processor_release_product_unit(uuid,text,text)','EXECUTE')
     OR has_function_privilege('anon','public.gaia_processor_release_product_unit(uuid,text,text)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.gaia_farmer_grant_retailer_access(uuid,uuid,text)','EXECUTE')
     OR has_function_privilege('anon','public.gaia_farmer_grant_retailer_access(uuid,uuid,text)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.gaia_retailer_receive_product_unit(uuid,text,text)','EXECUTE')
     OR has_function_privilege('anon','public.gaia_retailer_receive_product_unit(uuid,text,text)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.gaia_retailer_record_product_sale(uuid,text,text)','EXECUTE')
     OR has_function_privilege('anon','public.gaia_retailer_record_product_sale(uuid,text,text)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.gaia_admin_recall_batch(uuid,text,text,text)','EXECUTE')
     OR has_function_privilege('anon','public.gaia_admin_recall_batch(uuid,text,text,text)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.gaia_list_product_lifecycle_units()','EXECUTE')
     OR has_function_privilege('anon','public.gaia_list_product_lifecycle_units()','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.gaia_list_eligible_retailers()','EXECUTE')
     OR has_function_privilege('anon','public.gaia_list_eligible_retailers()','EXECUTE') THEN
    RAISE EXCEPTION 'Lifecycle RPC grants do not match authenticated-only contract';
  END IF;

  -- Recall records are private, RLS-enabled and immutable.
  SELECT c.relrowsecurity INTO v_rls
  FROM pg_class c WHERE c.oid='public.gaia_product_recall_cases'::regclass;
  IF NOT v_rls
     OR has_table_privilege('anon','public.gaia_product_recall_cases','SELECT')
     OR has_table_privilege('authenticated','public.gaia_product_recall_cases','SELECT') THEN
    RAISE EXCEPTION 'Recall case privacy/RLS contract failed';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='gaia_product_recall_immutable' AND NOT tgisinternal) THEN
    RAISE EXCEPTION 'Recall immutability trigger missing';
  END IF;

  -- Private lifecycle evidence must be enforced at both storage and DB layers.
  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id='gaia-product-lifecycle-evidence' AND public=false) THEN
    RAISE EXCEPTION 'Private lifecycle evidence bucket missing or public';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects'
      AND policyname='gaia_product_lifecycle_evidence_upload' AND cmd='INSERT')
     OR NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects'
      AND policyname='gaia_product_lifecycle_evidence_read' AND cmd='SELECT'
      AND position('has_warehouse_role' IN coalesce(qual,''))>0) THEN
    RAISE EXCEPTION 'Lifecycle evidence storage policies or compliance-role read scope missing';
  END IF;
  SELECT pg_get_functiondef('public.gaia_guard_consumer_unit_identity()'::regprocedure) INTO v_definition;
  IF position('storage.objects' IN v_definition)=0
     OR position('gaia-product-lifecycle-evidence' IN v_definition)=0
     OR position('Serialized product identity and origin are immutable' IN v_definition)=0 THEN
    RAISE EXCEPTION 'Database lifecycle evidence or immutable identity guard missing';
  END IF;

  -- Retailer revocation is checked again at sale time, not just at receipt.
  SELECT pg_get_functiondef('gaia_private.gaia_retailer_record_product_sale(uuid,text,text)'::regprocedure)
    INTO v_definition;
  IF position('bp.access_role=''retailer''' IN v_definition)=0
     OR position('bp.revoked_at IS NULL' IN v_definition)=0 THEN
    RAISE EXCEPTION 'Retailer sale does not enforce current farmer authorization';
  END IF;

  -- Ministry recall must be admin-gated and propagate to all eligible units.
  SELECT pg_get_functiondef('gaia_private.gaia_admin_recall_batch(uuid,text,text,text)'::regprocedure)
    INTO v_definition;
  IF position('public.has_warehouse_role(ARRAY[''super_admin'',''admin'',''compliance_officer''])' IN v_definition)=0
     OR position('status=''recalled''' IN v_definition)=0 THEN
    RAISE EXCEPTION 'Admin recall authorization/propagation missing';
  END IF;

  -- Public QR trace must expose recall state without exposing private evidence paths.
  SELECT pg_get_functiondef('public.gaia_public_consumer_trace(uuid)'::regprocedure)
    INTO v_definition;
  IF position('gaia_product_recall_cases' IN v_definition)=0 THEN
    RAISE EXCEPTION 'Consumer trace does not expose recall case information';
  END IF;
  IF position('evidence_reference' IN v_definition)>0 THEN
    RAISE EXCEPTION 'Consumer trace must not expose private evidence references';
  END IF;
END $$;


-- Negative execution tests under the authenticated database role.
-- No JWT subject is installed, so auth.uid() must remain NULL and each
-- authenticated operation must fail closed before reading or mutating rows.
BEGIN;
SET LOCAL ROLE authenticated;
DO $negative$
DECLARE v_message text;
BEGIN
  BEGIN
    UPDATE public.gaia_consumer_product_units SET product_name='UNAUTHORIZED' WHERE false;
    RAISE EXCEPTION 'Direct authenticated UPDATE was not rejected';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    DELETE FROM public.gaia_consumer_product_units WHERE false;
    RAISE EXCEPTION 'Direct authenticated DELETE was not rejected';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.gaia_processor_release_product_unit(NULL,NULL,NULL);
    RAISE EXCEPTION 'Unauthenticated processor release was not rejected';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_message = MESSAGE_TEXT;
    IF v_message <> 'Authentication required' THEN RAISE EXCEPTION 'Unexpected processor rejection: %',v_message; END IF;
  END;
  BEGIN
    PERFORM public.gaia_farmer_grant_retailer_access(NULL,NULL,NULL);
    RAISE EXCEPTION 'Unauthenticated retailer grant was not rejected';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_message = MESSAGE_TEXT;
    IF v_message <> 'Authentication required' THEN RAISE EXCEPTION 'Unexpected farmer grant rejection: %',v_message; END IF;
  END;
  BEGIN
    PERFORM public.gaia_retailer_receive_product_unit(NULL,NULL,NULL);
    RAISE EXCEPTION 'Unauthenticated retailer receipt was not rejected';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_message = MESSAGE_TEXT;
    IF v_message <> 'Authentication required' THEN RAISE EXCEPTION 'Unexpected retailer receipt rejection: %',v_message; END IF;
  END;
  BEGIN
    PERFORM public.gaia_retailer_record_product_sale(NULL,NULL,NULL);
    RAISE EXCEPTION 'Unauthenticated retailer sale was not rejected';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_message = MESSAGE_TEXT;
    IF v_message <> 'Authentication required' THEN RAISE EXCEPTION 'Unexpected retailer sale rejection: %',v_message; END IF;
  END;
  BEGIN
    PERFORM public.gaia_admin_recall_batch(NULL,NULL,NULL,NULL);
    RAISE EXCEPTION 'Unauthenticated recall was not rejected';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_message = MESSAGE_TEXT;
    IF v_message <> 'Ministry/compliance administrator authorization required' THEN
      RAISE EXCEPTION 'Unexpected recall rejection: %',v_message;
    END IF;
  END;
  BEGIN
    PERFORM public.gaia_list_product_lifecycle_units();
    RAISE EXCEPTION 'Unauthenticated lifecycle queue access was not rejected';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_message = MESSAGE_TEXT;
    IF v_message <> 'Authentication required' THEN RAISE EXCEPTION 'Unexpected queue rejection: %',v_message; END IF;
  END;
END $negative$;
ROLLBACK;

-- Fixture-backed staging acceptance remains mandatory:
-- verified farmer-owned batch; verified processor and retailer identities;
-- approved farm origin; serialized unit; authenticated actor sessions;
-- private evidence objects; real authenticated RPC calls; replay and concurrency
-- checks; final public QR lookup after recall. Never seed fake operational facts
-- into production to make this test appear green.
