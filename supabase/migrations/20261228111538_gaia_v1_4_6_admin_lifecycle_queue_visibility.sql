-- GAIA v1.4.6 Admin Lifecycle Queue Visibility
-- The preceding lifecycle queue migration defines the admin-aware query.
-- This migration is an explicit replay guard so the remote migration history
-- has a corresponding source file and cannot silently regress to partner-only
-- visibility.
DO $$
DECLARE v_definition text;
BEGIN
  SELECT pg_get_functiondef('gaia_private.gaia_list_product_lifecycle_units()'::regprocedure)
    INTO v_definition;
  IF position('public.is_admin()' IN v_definition) = 0
     OR position('v_is_admin OR' IN v_definition) = 0
     OR position('''admin''' IN v_definition) = 0 THEN
    RAISE EXCEPTION 'Admin lifecycle queue visibility is missing from gaia_list_product_lifecycle_units()';
  END IF;
END;
$$;
