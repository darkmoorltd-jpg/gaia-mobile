-- GAIA v1.5.5H — PostGIS privilege hardening feasibility contract
-- Read-only. No ALTER TABLE or REVOKE is attempted.
DO $$
DECLARE v_owner name; v_schema name; v_relocatable boolean; v_version text;
        v_spatial_columns integer; v_public_client_write boolean;
BEGIN
  SELECT r.rolname,n.nspname,e.extrelocatable,e.extversion
    INTO v_owner,v_schema,v_relocatable,v_version
  FROM pg_extension e JOIN pg_roles r ON r.oid=e.extowner
  JOIN pg_namespace n ON n.oid=e.extnamespace WHERE e.extname='postgis';
  IF NOT FOUND THEN RAISE EXCEPTION 'PostGIS extension is not installed'; END IF;
  IF v_owner <> 'supabase_admin' OR v_schema <> 'public' OR v_relocatable THEN
    RAISE EXCEPTION 'PostGIS assumptions changed: owner %, schema %, relocatable %',v_owner,v_schema,v_relocatable;
  END IF;
  SELECT count(*) INTO v_spatial_columns
  FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid
  JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_type t ON t.oid=a.atttypid
  WHERE a.attnum>0 AND NOT a.attisdropped AND t.typname IN ('geometry','geography')
    AND n.nspname NOT IN ('pg_catalog','information_schema');
  IF v_spatial_columns < 1 THEN RAISE EXCEPTION 'Spatial dependency inventory changed; reassess'; END IF;
  SELECT (
    has_table_privilege('anon','public.spatial_ref_sys','INSERT')
    OR has_table_privilege('anon','public.spatial_ref_sys','UPDATE')
    OR has_table_privilege('anon','public.spatial_ref_sys','DELETE')
    OR has_table_privilege('anon','public.spatial_ref_sys','TRUNCATE')
    OR has_table_privilege('authenticated','public.spatial_ref_sys','INSERT')
    OR has_table_privilege('authenticated','public.spatial_ref_sys','UPDATE')
    OR has_table_privilege('authenticated','public.spatial_ref_sys','DELETE')
    OR has_table_privilege('authenticated','public.spatial_ref_sys','TRUNCATE')
  ) INTO v_public_client_write;
  IF NOT v_public_client_write THEN RAISE EXCEPTION 'Observed client write grants changed; refresh contract'; END IF;
  IF has_schema_privilege('anon','gaia_intelligence','USAGE')
     OR has_schema_privilege('authenticated','gaia_intelligence','USAGE')
     OR has_schema_privilege('anon','gaia_aqua','USAGE')
     OR has_schema_privilege('authenticated','gaia_aqua','USAGE')
     OR has_schema_privilege('anon','gaia_knowledge','USAGE')
     OR has_schema_privilege('authenticated','gaia_knowledge','USAGE') THEN
    RAISE EXCEPTION 'Private GAIA schema isolation changed; re-audit';
  END IF;
  RAISE NOTICE 'READ-ONLY FEASIBILITY CONTRACT PASSED: PostGIS %, owner %, schema %, relocatable %, spatial columns %; no changes made',
    v_version,v_owner,v_schema,v_relocatable,v_spatial_columns;
END $$;
