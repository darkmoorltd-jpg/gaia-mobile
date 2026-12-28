-- GAIA v1.4.6 lifecycle authorization acceptance checks.
-- Run against a non-production fixture environment for data-bearing workflow tests.
-- This file intentionally does not create synthetic production product units.

DO $$
DECLARE
  v_count integer;
  v_def text;
BEGIN
  IF has_table_privilege('authenticated','public.gaia_consumer_product_units','UPDATE') THEN
    RAISE EXCEPTION 'FAIL: authenticated role has direct UPDATE on serialized product units';
  END IF;
  IF has_table_privilege('authenticated','public.gaia_consumer_product_units','DELETE') THEN
    RAISE EXCEPTION 'FAIL: authenticated role has direct DELETE on serialized product units';
  END IF;
  IF has_table_privilege('anon','public.gaia_consumer_product_units','UPDATE')
     OR has_table_privilege('anon','public.gaia_consumer_product_units','DELETE') THEN
    RAISE EXCEPTION 'FAIL: anon role has direct mutation privileges on serialized product units';
  END IF;

  IF NOT has_function_privilege('authenticated','public.gaia_processor_release_product_unit(uuid,text,text)','EXECUTE')
     OR has_function_privilege('anon','public.gaia_processor_release_product_unit(uuid,text,text)','EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: processor release RPC grants are incorrect';
  END IF;
  IF NOT has_function_privilege('authenticated','public.gaia_retailer_receive_product_unit(uuid,text,text)','EXECUTE')
     OR has_function_privilege('anon','public.gaia_retailer_receive_product_unit(uuid,text,text)','EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: retailer receipt RPC grants are incorrect';
  END IF;
  IF NOT has_function_privilege('authenticated','public.gaia_retailer_record_product_sale(uuid,text,text)','EXECUTE')
     OR has_function_privilege('anon','public.gaia_retailer_record_product_sale(uuid,text,text)','EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: retailer sale RPC grants are incorrect';
  END IF;
  IF NOT has_function_privilege('authenticated','public.gaia_admin_recall_batch(uuid,text,text,text)','EXECUTE')
     OR has_function_privilege('anon','public.gaia_admin_recall_batch(uuid,text,text,text)','EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: recall RPC grants are incorrect';
  END IF;

  SELECT pg_get_functiondef('public.gaia_guard_consumer_unit_identity()'::regprocedure) INTO v_def;
  IF position('Serialized product units cannot be deleted' in v_def)=0
     OR position('Serialized product identity and origin are immutable' in v_def)=0 THEN
    RAISE EXCEPTION 'FAIL: identity/delete trigger protections are missing';
  END IF;

  SELECT pg_get_functiondef('gaia_private.gaia_admin_recall_batch(uuid,text,text,text)'::regprocedure) INTO v_def;
  IF position('public.is_admin()' in v_def)=0
     OR position('batch_recall_enforced' in v_def)=0 THEN
    RAISE EXCEPTION 'FAIL: recall authorization or lifecycle propagation is missing';
  END IF;

  SELECT count(*) INTO v_count
  FROM pg_trigger t
  WHERE t.tgrelid='public.gaia_consumer_product_units'::regclass
    AND NOT t.tgisinternal
    AND t.tgname IN ('gaia_consumer_unit_identity_guard','gaia_consumer_unit_lifecycle_audit');
  IF v_count < 2 THEN RAISE EXCEPTION 'FAIL: product identity and lifecycle audit triggers missing'; END IF;

  RAISE NOTICE 'PASS: direct authenticated/anon mutation blocked; lifecycle RPC grants and core guards verified';
END $$;

-- Authenticated execution-level negative tests. No rows are required because
-- PostgreSQL rejects the statement at privilege-check time, before row filtering.
BEGIN;
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  BEGIN
    UPDATE public.gaia_consumer_product_units SET product_name='UNAUTHORIZED_MUTATION' WHERE false;
    RAISE EXCEPTION 'FAIL: authenticated identity UPDATE unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS: authenticated identity UPDATE rejected';
  END;
  BEGIN
    DELETE FROM public.gaia_consumer_product_units WHERE false;
    RAISE EXCEPTION 'FAIL: authenticated product DELETE unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS: authenticated product DELETE rejected';
  END;
END $$;
ROLLBACK;

-- Required fixture-backed staging acceptance (not proven by catalog checks):
-- 1. Processor A (verified, active operator/custodian) releases a packed unit.
-- 2. Processor B and a revoked Processor A are rejected.
-- 3. Retailer without farmer grant is rejected; granted retailer receives unit.
-- 4. A different retailer cannot receive or sell that unit.
-- 5. Authorized retailer records sale exactly once; sold_at cannot be rewritten.
-- 6. Ministry admin recalls batch; packed/in_market/retailer_received/sold units
--    become recalled in one transaction and public QR returns recall code.
-- 7. Replay with identical idempotency payload is idempotent; altered payload fails.
-- 8. Identity-field UPDATE and DELETE attempts against a real fixture are rejected.
-- 9. Audit rows are appended once per accepted operation and cannot be updated/deleted.
