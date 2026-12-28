-- GAIA v1.4.4: serialize all package/revocation operations through the batch row lock
-- and remove direct client DML paths that bypass RPC validation and append-only audits.

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.gaia_consumer_product_units FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.gaia_batch_participants FROM anon, authenticated;

-- The RPCs are SECURITY DEFINER and remain the only client mutation surface.
-- Their batch-row FOR UPDATE lock serializes packaging, grant and revocation.
-- Keep SELECT grants unchanged; RLS continues to scope reads.

DO $$
BEGIN
  IF has_table_privilege('anon','public.gaia_consumer_product_units','INSERT')
     OR has_table_privilege('authenticated','public.gaia_consumer_product_units','INSERT')
     OR has_table_privilege('anon','public.gaia_consumer_product_units','UPDATE')
     OR has_table_privilege('authenticated','public.gaia_consumer_product_units','UPDATE')
     OR has_table_privilege('anon','public.gaia_consumer_product_units','DELETE')
     OR has_table_privilege('authenticated','public.gaia_consumer_product_units','DELETE') THEN
    RAISE EXCEPTION 'Consumer product unit direct DML remains available';
  END IF;
  IF has_table_privilege('anon','public.gaia_batch_participants','INSERT')
     OR has_table_privilege('authenticated','public.gaia_batch_participants','INSERT')
     OR has_table_privilege('anon','public.gaia_batch_participants','UPDATE')
     OR has_table_privilege('authenticated','public.gaia_batch_participants','UPDATE')
     OR has_table_privilege('anon','public.gaia_batch_participants','DELETE')
     OR has_table_privilege('authenticated','public.gaia_batch_participants','DELETE') THEN
    RAISE EXCEPTION 'Batch participant direct DML remains available';
  END IF;
END $$;