-- GAIA v1.4.6 static security/contract acceptance checks.
-- Dynamic lifecycle tests require a staging fixture with a verified farm, batch,
-- processor, retailer, farmer authorization, admin and serialized product unit.
DO $$
DECLARE v_def text;
BEGIN
 IF has_table_privilege('authenticated','public.gaia_consumer_product_units','UPDATE')
    OR has_table_privilege('authenticated','public.gaia_consumer_product_units','DELETE') THEN
   RAISE EXCEPTION 'Authenticated role must not directly update/delete serialized units';
 END IF;
 IF has_table_privilege('anon','public.gaia_consumer_product_units','UPDATE')
    OR has_table_privilege('anon','public.gaia_consumer_product_units','DELETE') THEN
   RAISE EXCEPTION 'Anon role must not directly update/delete serialized units';
 END IF;
 IF NOT has_function_privilege('authenticated','public.gaia_processor_release_product_unit(uuid,text,text)','EXECUTE')
    OR has_function_privilege('anon','public.gaia_processor_release_product_unit(uuid,text,text)','EXECUTE') THEN
   RAISE EXCEPTION 'Processor lifecycle RPC ACL mismatch';
 END IF;
 IF NOT has_function_privilege('authenticated','public.gaia_retailer_receive_product_unit(uuid,text,text)','EXECUTE')
    OR has_function_privilege('anon','public.gaia_retailer_receive_product_unit(uuid,text,text)','EXECUTE') THEN
   RAISE EXCEPTION 'Retailer receipt RPC ACL mismatch';
 END IF;
 IF NOT has_function_privilege('authenticated','public.gaia_retailer_record_product_sale(uuid,text,text)','EXECUTE')
    OR has_function_privilege('anon','public.gaia_retailer_record_product_sale(uuid,text,text)','EXECUTE') THEN
   RAISE EXCEPTION 'Retailer sale RPC ACL mismatch';
 END IF;
 IF NOT has_function_privilege('authenticated','public.gaia_admin_recall_batch(uuid,text,text,text)','EXECUTE')
    OR has_function_privilege('anon','public.gaia_admin_recall_batch(uuid,text,text,text)','EXECUTE') THEN
   RAISE EXCEPTION 'Recall RPC ACL mismatch';
 END IF;
 SELECT pg_get_functiondef('public.gaia_guard_consumer_unit_identity()'::regprocedure) INTO v_def;
 IF position('Serialized product units cannot be deleted' in v_def)=0
    OR position('Serialized product identity and origin are immutable' in v_def)=0
    OR position('sold_at can only be assigned once' in v_def)=0 THEN
   RAISE EXCEPTION 'Product identity/delete/sold timestamp guard is incomplete';
 END IF;
 SELECT pg_get_functiondef('gaia_private.gaia_admin_recall_batch(uuid,text,text,text)'::regprocedure) INTO v_def;
 IF position('has_warehouse_role' in v_def)=0 OR position('public.is_admin()' in v_def)>0 THEN
   RAISE EXCEPTION 'Recall must use the narrower compliance-admin role allowlist';
 END IF;
 IF position('status=''recalled''' in v_def)=0 THEN
   RAISE EXCEPTION 'Recall RPC must propagate recalled status to product units';
 END IF;
 SELECT pg_get_functiondef('gaia_private.gaia_list_product_lifecycle_units()'::regprocedure) INTO v_def;
 IF position('has_warehouse_role' in v_def)=0 OR position('public.is_admin()' in v_def)>0 THEN
   RAISE EXCEPTION 'Admin lifecycle queue must use the narrower role allowlist';
 END IF;

 SELECT pg_get_functiondef('gaia_private.gaia_retailer_record_product_sale(uuid,text,text)'::regprocedure) INTO v_def;
 IF position('bp.revoked_at IS NULL' in v_def)=0 OR position('bp.access_role=''retailer''' in v_def)=0 THEN
   RAISE EXCEPTION 'Retailer sale must re-check active farmer authorization';
 END IF;
 SELECT pg_get_functiondef('public.gaia_guard_consumer_unit_identity()'::regprocedure) INTO v_def;
 IF position('gaia-product-lifecycle-evidence' in v_def)=0 OR position('storage.objects' in v_def)=0 THEN
   RAISE EXCEPTION 'Lifecycle status transition must require a private evidence object';
 END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='gaia_product_recall_immutable' AND NOT tgisinternal) THEN
   RAISE EXCEPTION 'Recall case immutability trigger missing';
 END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='gaia_consumer_unit_lifecycle_audit' AND NOT tgisinternal) THEN
   RAISE EXCEPTION 'Lifecycle audit trigger missing';
 END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.gaia_consumer_product_units'::regclass
   AND conname='gaia_consumer_product_units_status_check') THEN
   RAISE EXCEPTION 'Lifecycle status constraint missing';
 END IF;
END $$;

-- Exercise the authenticated role itself: privilege checks happen even when the
-- target set is empty, so this proves clients cannot issue identity UPDATE/DELETE.
BEGIN;
SET LOCAL ROLE authenticated;
DO $authenticated_attempts$
BEGIN
  BEGIN
    UPDATE public.gaia_consumer_product_units SET product_name='tampered' WHERE false;
    RAISE EXCEPTION 'FAIL: authenticated identity UPDATE was accepted';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
  BEGIN
    DELETE FROM public.gaia_consumer_product_units WHERE false;
    RAISE EXCEPTION 'FAIL: authenticated product deletion was accepted';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END
$authenticated_attempts$;
ROLLBACK;
