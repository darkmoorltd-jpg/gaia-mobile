-- GAIA v1.4.3 static database acceptance checks.
-- Safe to execute against production: read-only assertions; no fixture rows are created.
DO $$
DECLARE
  v_body text;
BEGIN
  IF has_function_privilege('anon','public.gaia_farmer_grant_processor_access(uuid,uuid,text,text)','EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: anon can grant processor access';
  END IF;
  IF has_function_privilege('anon','public.gaia_farmer_revoke_processor_access(uuid,uuid,text)','EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: anon can revoke processor access';
  END IF;
  IF NOT has_function_privilege('authenticated','public.gaia_farmer_grant_processor_access(uuid,uuid,text,text)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.gaia_farmer_revoke_processor_access(uuid,uuid,text)','EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: authenticated public access RPC grants are missing';
  END IF;
  SELECT pg_get_functiondef('gaia_private.gaia_farmer_grant_processor_access(uuid,uuid,text,text)'::regprocedure) INTO v_body;
  IF position('v_batch.farmer_id is distinct from v_actor' in v_body)=0 THEN
    RAISE EXCEPTION 'FAIL: grant RPC lacks batch-owner check';
  END IF;
  IF position('verification_status=''verified''' in v_body)=0 OR position('partner_type=''processor''' in v_body)=0 THEN
    RAISE EXCEPTION 'FAIL: grant RPC does not restrict to verified processors';
  END IF;
  SELECT pg_get_functiondef('gaia_private.gaia_farmer_revoke_processor_access(uuid,uuid,text)'::regprocedure) INTO v_body;
  IF position('v_batch.farmer_id is distinct from v_actor' in v_body)=0 OR position('revoked_at=now()' in v_body)=0 THEN
    RAISE EXCEPTION 'FAIL: revoke RPC owner guard or revocation write missing';
  END IF;
  SELECT pg_get_functiondef('gaia_private.gaia_serialize_product_unit(uuid,text,text,text,numeric,text,numeric,text)'::regprocedure) INTO v_body;
  IF position('bp.revoked_at IS NULL' in v_body)=0 OR position('bp.access_role IN (''operator'',''custodian'')' in v_body)=0 THEN
    RAISE EXCEPTION 'FAIL: packaging RPC does not enforce active operator/custodian grant';
  END IF;
  SELECT pg_get_functiondef('gaia_private.gaia_list_packaging_batches()'::regprocedure) INTO v_body;
  IF position('bp.revoked_at IS NULL' in v_body)=0 OR position('bp.partner_id=v_partner_id' in v_body)=0 THEN
    RAISE EXCEPTION 'FAIL: processor queue does not scope to active partner grants';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.gaia_batch_access_audit'::regclass) THEN
    RAISE EXCEPTION 'FAIL: access audit RLS is disabled';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.gaia_batch_access_audit'::regclass AND tgname='gaia_batch_access_audit_immutable' AND NOT tgisinternal) THEN
    RAISE EXCEPTION 'FAIL: immutable access audit trigger missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname='public' AND tablename='gaia_batch_participants' AND indexdef ILIKE '%UNIQUE% (batch_id, partner_id)%') THEN
    RAISE EXCEPTION 'FAIL: unique batch/processor participant constraint missing';
  END IF;
  RAISE NOTICE 'PASS: v1.4.3 static authorization acceptance checks';
END $$;

-- Dynamic lifecycle tests intentionally require real authenticated farmer and
-- processor accounts plus an approved farm-origin batch. Do not manufacture
-- production records to satisfy these tests. Execute in a dedicated staging
-- project with disposable fixtures:
-- 1. owner grant succeeds; unrelated farmer grant/revoke fails.
-- 2. unverified/non-processor partner grant fails.
-- 3. active grant appears in processor packaging queue.
-- 4. successful package creates one unit, one packed event and one audit row.
-- 5. revoke removes batch from queue and subsequent serialization fails.
-- 6. prior product unit, public token and packed event remain unchanged.
-- 7. regrant restores queue access and appends a new audit action.
-- 8. concurrent grant/revoke/serialize transactions preserve a single
--    participant row and never serialize after revocation commits.