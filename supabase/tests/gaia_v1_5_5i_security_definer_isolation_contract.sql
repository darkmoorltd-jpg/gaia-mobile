-- GAIA v1.5.5I — SECURITY DEFINER isolation contract
-- Read-only catalog assertions. No DDL/DML is performed.
DO $$
DECLARE
  s text;
  v_definer_count integer;
  v_missing_path integer;
BEGIN
  FOREACH s IN ARRAY ARRAY[
    'gaia_intelligence','gaia_knowledge','gaia_aqua','gaia_casework',
    'gaia_private','gaia_validation','gaia_vet'
  ] LOOP
    IF to_regnamespace(s) IS NOT NULL THEN
      IF has_schema_privilege('anon',s,'USAGE')
         OR has_schema_privilege('authenticated',s,'USAGE') THEN
        RAISE EXCEPTION 'Client schema USAGE detected on %',s;
      END IF;
    END IF;
  END LOOP;

  SELECT count(*),
         count(*) FILTER (
           WHERE p.proconfig IS NULL
              OR NOT EXISTS (SELECT 1 FROM unnest(p.proconfig) x WHERE x LIKE 'search_path=%')
         )
    INTO v_definer_count,v_missing_path
  FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname LIKE 'gaia_%' AND p.prosecdef;

  IF v_definer_count <> 57 THEN
    RAISE EXCEPTION 'GAIA SECURITY DEFINER inventory changed: expected 57, found %; refresh review',v_definer_count;
  END IF;
  IF v_missing_path <> 0 THEN
    RAISE EXCEPTION '% GAIA SECURITY DEFINER functions have no fixed search_path',v_missing_path;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='gaia_intelligence' AND p.prosecdef
      AND (has_function_privilege('anon',p.oid,'EXECUTE')
        OR has_function_privilege('authenticated',p.oid,'EXECUTE'))
  ) THEN
    RAISE EXCEPTION 'Client EXECUTE grant found on gaia_intelligence SECURITY DEFINER function';
  END IF;

  RAISE NOTICE 'PASS: % GAIA SECURITY DEFINER functions have fixed search_path; client roles have no USAGE on audited GAIA schemas; gaia_intelligence has no client EXECUTE grants',v_definer_count;
END $$;
