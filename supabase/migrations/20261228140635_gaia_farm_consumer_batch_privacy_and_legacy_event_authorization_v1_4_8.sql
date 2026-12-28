-- GAIA v1.4.8 — Farm Origin Privacy, Batch Access Boundaries & Legacy Event Authorization

CREATE OR REPLACE FUNCTION gaia_private.gaia_batch_access_authorized(p_batch_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT (SELECT auth.uid()) IS NOT NULL
    AND (
      EXISTS (
        SELECT 1 FROM public.batches b
        WHERE b.id = p_batch_id AND b.farmer_id = (SELECT auth.uid())
      )
      OR EXISTS (
        SELECT 1 FROM public.batch_movements m
        WHERE m.batch_id = p_batch_id AND m.driver_id = (SELECT auth.uid())
      )
      OR EXISTS (
        SELECT 1
        FROM public.batch_movements m
        JOIN public.warehouse_companies wc ON wc.id = m.warehouse_company_id
        WHERE m.batch_id = p_batch_id AND wc.owner_id = (SELECT auth.uid())
      )
      OR EXISTS (
        SELECT 1
        FROM public.batch_movements m
        JOIN public.gaia_warehouse_receiver_memberships rm
          ON rm.warehouse_company_id = m.warehouse_company_id
        WHERE m.batch_id = p_batch_id
          AND rm.user_id = (SELECT auth.uid())
          AND rm.is_active
      )
      OR public.is_admin()
    );
$function$;

REVOKE ALL ON FUNCTION gaia_private.gaia_batch_access_authorized(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION gaia_private.gaia_batch_access_authorized(uuid) TO authenticated, service_role;

ALTER TABLE public.batches ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.batches FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.batches TO authenticated;

DROP POLICY IF EXISTS read_batches ON public.batches;
DROP POLICY IF EXISTS wh_update_batches ON public.batches;
DROP POLICY IF EXISTS own_batches ON public.batches;
DROP POLICY IF EXISTS insert_batches ON public.batches;

CREATE POLICY gaia_batches_select_authorized
ON public.batches FOR SELECT TO authenticated
USING (gaia_private.gaia_batch_access_authorized(id));

CREATE POLICY gaia_batches_insert_farmer_owned
ON public.batches FOR INSERT TO authenticated
WITH CHECK (farmer_id = (SELECT auth.uid()));

ALTER TABLE public.batch_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.batch_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.batch_events TO authenticated;

DROP POLICY IF EXISTS read_events ON public.batch_events;
DROP POLICY IF EXISTS insert_events ON public.batch_events;

CREATE POLICY gaia_batch_events_select_authorized
ON public.batch_events FOR SELECT TO authenticated
USING (gaia_private.gaia_batch_access_authorized(batch_id));

CREATE POLICY gaia_batch_events_insert_farmer_owned
ON public.batch_events FOR INSERT TO authenticated
WITH CHECK (
  actor_id = (SELECT auth.uid())
  AND EXISTS (
    SELECT 1 FROM public.batches b
    WHERE b.id = batch_events.batch_id
      AND b.farmer_id = (SELECT auth.uid())
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS gaia_batch_events_one_harvest_per_batch
ON public.batch_events(batch_id)
WHERE event_type = 'harvest';

REVOKE ALL ON TABLE public.gaia_supply_chain_events FROM PUBLIC, anon;
GRANT SELECT, INSERT ON TABLE public.gaia_supply_chain_events TO authenticated;
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public.gaia_supply_chain_events FROM authenticated;

REVOKE ALL ON TABLE public.gaia_batch_evidence FROM PUBLIC, anon;
GRANT SELECT, INSERT ON TABLE public.gaia_batch_evidence TO authenticated;
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public.gaia_batch_evidence FROM authenticated;

REVOKE ALL ON TABLE public.gaia_batch_participants FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.gaia_batch_participants TO authenticated;
DROP POLICY IF EXISTS gaia_batch_participants_grant_by_farmer ON public.gaia_batch_participants;
DROP POLICY IF EXISTS gaia_batch_participants_revoke_by_farmer ON public.gaia_batch_participants;

REVOKE ALL ON TABLE public.gaia_consumer_product_units FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS gaia_consumer_units_insert_batch_owner ON public.gaia_consumer_product_units;

DO $$
BEGIN
  IF has_table_privilege('anon','public.batches','SELECT')
     OR has_table_privilege('anon','public.batch_events','SELECT')
     OR has_table_privilege('anon','public.gaia_supply_chain_events','SELECT')
     OR has_table_privilege('anon','public.gaia_batch_evidence','SELECT')
     OR has_table_privilege('anon','public.gaia_batch_participants','SELECT')
     OR has_table_privilege('anon','public.gaia_consumer_product_units','SELECT') THEN
    RAISE EXCEPTION 'Anonymous traceability table access remains';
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
    RAISE EXCEPTION 'Direct client mutation privilege remains on protected traceability records';
  END IF;

  IF NOT has_table_privilege('authenticated','public.batches','SELECT')
     OR NOT has_table_privilege('authenticated','public.batches','INSERT')
     OR NOT has_table_privilege('authenticated','public.batch_events','SELECT')
     OR NOT has_table_privilege('authenticated','public.batch_events','INSERT')
     OR NOT has_function_privilege('authenticated','public.gaia_create_harvest_batch(text,text,numeric,text,numeric,text,text,jsonb,numeric,numeric,jsonb,numeric,date,uuid,text,text)','execute')
     OR has_function_privilege('anon','public.gaia_create_harvest_batch(text,text,numeric,text,numeric,text,text,jsonb,numeric,numeric,jsonb,numeric,date,uuid,text,text)','execute') THEN
    RAISE EXCEPTION 'Authenticated farmer harvest workflow access is not preserved';
  END IF;

  IF NOT has_function_privilege('anon','public.gaia_public_consumer_trace(uuid)','execute')
     OR NOT has_function_privilege('authenticated','public.gaia_public_consumer_trace(uuid)','execute') THEN
    RAISE EXCEPTION 'Public QR trace RPC access was unintentionally removed';
  END IF;
END $$;
