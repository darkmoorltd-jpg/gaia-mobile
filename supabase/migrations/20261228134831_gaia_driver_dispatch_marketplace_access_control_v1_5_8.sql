-- GAIA Driver v1.5.8 — dispatch marketplace access control and legacy RPC containment.
-- Client dispatch reads are scoped to the authenticated driver's own offers.
-- Legacy trip/payout mutation paths are retired from client roles.

ALTER TABLE public.dispatch_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payout_transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trip_expenses ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.dispatch_offers FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.dispatch_offers TO authenticated;
DROP POLICY IF EXISTS gaia_driver_read_own_dispatch_offers ON public.dispatch_offers;
CREATE POLICY gaia_driver_read_own_dispatch_offers
  ON public.dispatch_offers FOR SELECT TO authenticated
  USING (driver_id = (SELECT auth.uid()));

-- An offered movement is visible only to the driver who received its offer.
DROP POLICY IF EXISTS gaia_movements_select_participants ON public.batch_movements;
CREATE POLICY gaia_movements_select_participants
  ON public.batch_movements FOR SELECT TO authenticated
  USING (
    driver_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.dispatch_offers o
      WHERE o.movement_id = batch_movements.id
        AND o.driver_id = (SELECT auth.uid())
        AND o.status IN ('pending','accepted')
    )
    OR EXISTS (
      SELECT 1 FROM public.batches b
      WHERE b.id = batch_movements.batch_id
        AND b.farmer_id = (SELECT auth.uid())
    )
    OR (
      warehouse_company_id IS NOT NULL
      AND (
        EXISTS (
          SELECT 1 FROM public.warehouse_companies wc
          WHERE wc.id = batch_movements.warehouse_company_id
            AND wc.owner_id = (SELECT auth.uid())
        )
        OR EXISTS (
          SELECT 1 FROM public.gaia_warehouse_receiver_memberships m
          WHERE m.warehouse_company_id = batch_movements.warehouse_company_id
            AND m.user_id = (SELECT auth.uid()) AND m.is_active
        )
      )
    )
    OR public.is_admin()
  );

-- Payout data is private to the recipient and platform administrators.
REVOKE ALL ON TABLE public.payout_transfers FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.payout_transfers TO authenticated;
DROP POLICY IF EXISTS read_own_payouts ON public.payout_transfers;
CREATE POLICY read_own_payouts ON public.payout_transfers
  FOR SELECT TO authenticated
  USING (recipient_id = (SELECT auth.uid()) OR public.is_admin());

-- Legacy trip rows are no longer a client-writable source of truth.
REVOKE ALL ON TABLE public.trips FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.trips TO authenticated;
DROP POLICY IF EXISTS trip_read ON public.trips;
DROP POLICY IF EXISTS trip_update_driver ON public.trips;
CREATE POLICY trip_read ON public.trips
  FOR SELECT TO authenticated
  USING (driver_id = (SELECT auth.uid()) OR public.is_admin());

-- Drivers may submit and read their own expense claims; no client-side mutation
-- or deletion of an already submitted claim is permitted.
REVOKE ALL ON TABLE public.trip_expenses FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.trip_expenses TO authenticated;
DROP POLICY IF EXISTS "Admins can view all expenses" ON public.trip_expenses;
DROP POLICY IF EXISTS "Drivers can manage own expenses" ON public.trip_expenses;
DROP POLICY IF EXISTS own_expenses ON public.trip_expenses;
CREATE POLICY gaia_driver_read_own_expenses ON public.trip_expenses
  FOR SELECT TO authenticated
  USING (driver_id = (SELECT auth.uid()) OR public.is_admin());
CREATE POLICY gaia_driver_insert_own_expenses ON public.trip_expenses
  FOR INSERT TO authenticated
  WITH CHECK (driver_id = (SELECT auth.uid()));

-- Retire legacy RPCs that accept no authenticated ownership proof or can
-- directly alter payout/trip/location state. Server-side callers retain access.
REVOKE ALL ON FUNCTION public.dispatch_accept(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dispatch_accept(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.trip_start(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trip_start(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.trip_complete(uuid,numeric,numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trip_complete(uuid,numeric,numeric) TO service_role;
REVOKE ALL ON FUNCTION public.process_driver_payout(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_driver_payout(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.log_driver_location(uuid,uuid,numeric,numeric,numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.log_driver_location(uuid,uuid,numeric,numeric,numeric) TO service_role;
REVOKE ALL ON FUNCTION public.dispatch_movement(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dispatch_movement(uuid) TO service_role;

-- Explicitly authenticated read RPCs; anonymous calls are not supported.
REVOKE ALL ON FUNCTION public.driver_my_offers() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_my_offers() TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.driver_wallet_balance() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_wallet_balance() TO authenticated, service_role;

DO $$
BEGIN
  IF has_function_privilege('anon','public.dispatch_accept(uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'anon can still execute legacy dispatch_accept';
  END IF;
  IF has_function_privilege('authenticated','public.dispatch_accept(uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'authenticated can still execute legacy dispatch_accept';
  END IF;
  IF has_function_privilege('anon','public.process_driver_payout(uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'anon can still execute legacy payout mutation';
  END IF;
  IF has_function_privilege('authenticated','public.process_driver_payout(uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'authenticated can still execute legacy payout mutation';
  END IF;
  IF has_table_privilege('anon','public.payout_transfers','SELECT') THEN
    RAISE EXCEPTION 'anon can still read payout transfers';
  END IF;
  IF has_table_privilege('authenticated','public.payout_transfers','INSERT') THEN
    RAISE EXCEPTION 'authenticated can directly insert payout transfers';
  END IF;
  IF has_table_privilege('authenticated','public.dispatch_offers','UPDATE') THEN
    RAISE EXCEPTION 'authenticated can directly mutate dispatch offers';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='dispatch_offers'
      AND policyname='gaia_driver_read_own_dispatch_offers'
      AND roles @> ARRAY['authenticated']::name[]
  ) THEN
    RAISE EXCEPTION 'driver-scoped dispatch offer policy missing';
  END IF;
END $$;
