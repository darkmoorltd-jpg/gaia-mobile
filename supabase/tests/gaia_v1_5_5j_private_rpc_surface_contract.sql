-- GAIA v1.5.5J — private RPC surface catalog contract
-- Read-only. Does not prove whether PostgREST exposes gaia_private.
DO $$
DECLARE v_count integer; v_disabled boolean;
BEGIN
 IF has_schema_privilege('anon','gaia_private','USAGE') THEN
   RAISE EXCEPTION 'Unexpected anon USAGE on gaia_private';
 END IF;
 IF NOT has_schema_privilege('authenticated','gaia_private','USAGE') THEN
   RAISE EXCEPTION 'Observed authenticated USAGE on gaia_private has changed; reassess API reachability';
 END IF;
 SELECT count(*) INTO v_count
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='gaia_private' AND p.prosecdef
   AND has_function_privilege('authenticated',p.oid,'EXECUTE');
 IF v_count<>23 THEN RAISE EXCEPTION 'Expected 23 authenticated-executable SECURITY DEFINER functions, found %',v_count; END IF;
 SELECT p.prosrc ILIKE '%raise exception%' AND p.prosrc ILIKE '%Direct retailer receipt is disabled%'
 INTO v_disabled
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='gaia_private' AND p.proname='gaia_retailer_receive_product_unit';
 IF coalesce(v_disabled,false)=false THEN
   RAISE EXCEPTION 'Direct retailer receipt function no longer matches disabled implementation';
 END IF;
 RAISE NOTICE 'PASS: gaia_private catalog permissions match reviewed state; % authenticated-executable SECURITY DEFINER functions; API allowlist not evaluated',v_count;
END $$;
