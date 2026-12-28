-- GAIA v1.1.2 — warehouse-bound dispatch, verified arrival, atomic receipt and inventory ledger.
-- This migration intentionally keeps receive_trip() locked down. Clients must use the
-- narrowly scoped RPCs below; direct movement updates are removed from authenticated users.

ALTER TABLE public.batch_movements
  ADD COLUMN IF NOT EXISTS warehouse_company_id uuid
    REFERENCES public.warehouse_companies(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS warehouse_unit_id uuid
    REFERENCES public.warehouse_units(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS assigned_receiver_id uuid
    REFERENCES auth.users(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS arrival_evidence_url text,
  ADD COLUMN IF NOT EXISTS arrival_lat numeric,
  ADD COLUMN IF NOT EXISTS arrival_lon numeric,
  ADD COLUMN IF NOT EXISTS receipt_id uuid;

CREATE INDEX IF NOT EXISTS batch_movements_warehouse_incoming_idx
  ON public.batch_movements(warehouse_company_id, warehouse_unit_id, status)
  WHERE warehouse_company_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.gaia_warehouse_inventory_balances (
  warehouse_unit_id uuid NOT NULL REFERENCES public.warehouse_units(id) ON DELETE RESTRICT,
  batch_id uuid NOT NULL REFERENCES public.batches(id) ON DELETE RESTRICT,
  quantity_kg numeric(14,3) NOT NULL DEFAULT 0 CHECK (quantity_kg >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (warehouse_unit_id, batch_id)
);

CREATE TABLE IF NOT EXISTS public.gaia_warehouse_inventory_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  movement_id uuid NOT NULL UNIQUE REFERENCES public.batch_movements(id) ON DELETE RESTRICT,
  warehouse_company_id uuid NOT NULL REFERENCES public.warehouse_companies(id) ON DELETE RESTRICT,
  warehouse_unit_id uuid NOT NULL REFERENCES public.warehouse_units(id) ON DELETE RESTRICT,
  batch_id uuid NOT NULL REFERENCES public.batches(id) ON DELETE RESTRICT,
  event_type text NOT NULL CHECK (event_type IN ('receipt','adjustment','dispatch')),
  quantity_delta_kg numeric(14,3) NOT NULL CHECK (quantity_delta_kg <> 0),
  quantity_after_kg numeric(14,3) NOT NULL CHECK (quantity_after_kg >= 0),
  actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  idempotency_key text NOT NULL UNIQUE,
  evidence_url text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.gaia_warehouse_inventory_balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gaia_warehouse_inventory_ledger ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gaia_warehouse_inventory_balances, public.gaia_warehouse_inventory_ledger FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.gaia_warehouse_inventory_balances, public.gaia_warehouse_inventory_ledger TO authenticated;
GRANT ALL ON public.gaia_warehouse_inventory_balances, public.gaia_warehouse_inventory_ledger TO service_role;

DROP POLICY IF EXISTS gaia_inventory_balance_select ON public.gaia_warehouse_inventory_balances;
CREATE POLICY gaia_inventory_balance_select ON public.gaia_warehouse_inventory_balances
  FOR SELECT TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.warehouse_units wu
      JOIN public.warehouse_companies wc ON wc.id = wu.company_id
      WHERE wu.id = warehouse_unit_id
        AND (wc.owner_id = (SELECT auth.uid())
          OR EXISTS (SELECT 1 FROM public.gaia_warehouse_receiver_memberships m
                     WHERE m.warehouse_company_id = wc.id
                       AND m.user_id = (SELECT auth.uid()) AND m.is_active))
    )
  );

DROP POLICY IF EXISTS gaia_inventory_ledger_select ON public.gaia_warehouse_inventory_ledger;
CREATE POLICY gaia_inventory_ledger_select ON public.gaia_warehouse_inventory_ledger
  FOR SELECT TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.warehouse_companies wc
      WHERE wc.id = warehouse_company_id
        AND (wc.owner_id = (SELECT auth.uid())
          OR EXISTS (SELECT 1 FROM public.gaia_warehouse_receiver_memberships m
                     WHERE m.warehouse_company_id = wc.id
                       AND m.user_id = (SELECT auth.uid()) AND m.is_active))
    )
  );

-- Remove the permissive policies identified in the live audit. RLS is OR-combined,
-- so retaining any USING(true) policy would defeat the replacement boundary.
DROP POLICY IF EXISTS bm_read ON public.batch_movements;
DROP POLICY IF EXISTS update_movement_receiver ON public.batch_movements;
DROP POLICY IF EXISTS update_movement_driver ON public.batch_movements;
DROP POLICY IF EXISTS read_movements ON public.batch_movements;
DROP POLICY IF EXISTS bm_insert ON public.batch_movements;

CREATE POLICY gaia_movements_select_participants ON public.batch_movements
  FOR SELECT TO authenticated USING (
    driver_id = (SELECT auth.uid())
    OR EXISTS (SELECT 1 FROM public.batches b
               WHERE b.id = batch_movements.batch_id
                 AND b.farmer_id = (SELECT auth.uid()))
    OR (warehouse_company_id IS NOT NULL AND (
      EXISTS (SELECT 1 FROM public.warehouse_companies wc
              WHERE wc.id = batch_movements.warehouse_company_id
                AND wc.owner_id = (SELECT auth.uid()))
      OR EXISTS (SELECT 1 FROM public.gaia_warehouse_receiver_memberships m
                 WHERE m.warehouse_company_id = batch_movements.warehouse_company_id
                   AND m.user_id = (SELECT auth.uid()) AND m.is_active)
    ))
    OR public.is_admin()
  );


-- Existing deliver_trip() remains the driver's delivery endpoint. This guard makes
-- its transition evidence-backed and enforces warehouse assignment before arrival.
CREATE OR REPLACE FUNCTION public.gaia_guard_movement_arrival()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $gaia$
BEGIN
  IF OLD.status IS DISTINCT FROM 'delivered' AND NEW.status = 'delivered' THEN
    IF NEW.driver_id IS DISTINCT FROM (SELECT auth.uid()) THEN
      RAISE EXCEPTION 'only the assigned driver can report delivery'
        USING ERRCODE = '42501';
    END IF;
    IF NEW.warehouse_company_id IS NULL OR NEW.warehouse_unit_id IS NULL
       OR NEW.assigned_receiver_id IS NULL THEN
      RAISE EXCEPTION 'cargo must be assigned to a verified warehouse and receiver before arrival';
    END IF;
    IF NEW.pod_url IS NULL OR length(trim(NEW.pod_url)) < 8 THEN
      RAISE EXCEPTION 'proof-of-delivery evidence is required';
    END IF;
    NEW.arrived_at := COALESCE(NEW.arrived_at, now());
    NEW.arrival_evidence_url := COALESCE(NEW.arrival_evidence_url, NEW.pod_url);
  END IF;
  RETURN NEW;
END;
$gaia$;

DROP TRIGGER IF EXISTS gaia_guard_movement_arrival ON public.batch_movements;
CREATE TRIGGER gaia_guard_movement_arrival
BEFORE UPDATE OF status ON public.batch_movements
FOR EACH ROW EXECUTE FUNCTION public.gaia_guard_movement_arrival();

REVOKE ALL ON FUNCTION public.gaia_guard_movement_arrival() FROM PUBLIC, anon, authenticated;

-- Dispatch assignment: only the batch owner or platform admin may bind cargo.
CREATE OR REPLACE FUNCTION public.gaia_assign_movement_to_warehouse(
  p_movement_id uuid,
  p_warehouse_company_id uuid,
  p_warehouse_unit_id uuid,
  p_receiver_id uuid
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_m public.batch_movements%ROWTYPE;
  v_wc public.warehouse_companies%ROWTYPE;
  v_wu public.warehouse_units%ROWTYPE;
  v_batch public.batches%ROWTYPE;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_m FROM public.batch_movements
   WHERE id = p_movement_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'movement not found'; END IF;
  SELECT * INTO v_batch FROM public.batches WHERE id = v_m.batch_id;
  IF NOT FOUND OR (v_batch.farmer_id <> (SELECT auth.uid()) AND NOT public.is_admin()) THEN
    RAISE EXCEPTION 'only the batch owner or platform admin can assign destination'
      USING ERRCODE = '42501';
  END IF;
  IF v_m.status NOT IN ('assigned','in_transit') OR v_m.received_at IS NOT NULL THEN
    RAISE EXCEPTION 'only an unreceived in-transit movement can be assigned';
  END IF;

  SELECT * INTO v_wc FROM public.warehouse_companies
   WHERE id = p_warehouse_company_id FOR SHARE;
  SELECT * INTO v_wu FROM public.warehouse_units
   WHERE id = p_warehouse_unit_id FOR SHARE;
  IF v_wc.id IS NULL OR v_wu.id IS NULL OR v_wu.company_id <> v_wc.id THEN
    RAISE EXCEPTION 'warehouse unit does not belong to selected company';
  END IF;
  IF v_wc.verification_status <> 'verified'
     OR NOT EXISTS (
       SELECT 1 FROM public.gaia_supply_chain_partners sp
       WHERE sp.id = v_wc.supply_chain_partner_id
         AND sp.user_id = v_wc.owner_id
         AND sp.partner_type = 'warehouse_operator'
         AND sp.verification_status = 'verified'
     ) THEN
    RAISE EXCEPTION 'destination warehouse is not fully verified';
  END IF;
  IF v_wu.status IS DISTINCT FROM 'active' THEN
    RAISE EXCEPTION 'warehouse unit is not active';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.gaia_warehouse_receiver_memberships m
    WHERE m.warehouse_company_id = v_wc.id
      AND m.user_id = p_receiver_id
      AND m.is_active = true
  ) AND p_receiver_id <> v_wc.owner_id THEN
    RAISE EXCEPTION 'receiver is not authorized for this warehouse'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.batch_movements
     SET warehouse_company_id = v_wc.id,
         warehouse_unit_id = v_wu.id,
         assigned_receiver_id = p_receiver_id
   WHERE id = v_m.id;
END;
$$;

-- Driver arrival is an evidence-backed state transition, not a client-side status edit.
CREATE OR REPLACE FUNCTION public.gaia_record_warehouse_arrival(
  p_movement_id uuid,
  p_arrival_evidence_url text,
  p_lat numeric DEFAULT NULL,
  p_lon numeric DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_m public.batch_movements%ROWTYPE;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_arrival_evidence_url IS NULL OR length(trim(p_arrival_evidence_url)) < 8 THEN
    RAISE EXCEPTION 'arrival evidence is required';
  END IF;
  IF (p_lat IS NOT NULL AND (p_lat < -90 OR p_lat > 90))
     OR (p_lon IS NOT NULL AND (p_lon < -180 OR p_lon > 180)) THEN
    RAISE EXCEPTION 'invalid arrival coordinates';
  END IF;

  SELECT * INTO v_m FROM public.batch_movements
   WHERE id = p_movement_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'movement not found'; END IF;
  IF v_m.driver_id <> (SELECT auth.uid()) THEN
    RAISE EXCEPTION 'only the assigned driver can record arrival'
      USING ERRCODE = '42501';
  END IF;
  IF v_m.status <> 'in_transit' OR v_m.warehouse_company_id IS NULL
     OR v_m.warehouse_unit_id IS NULL OR v_m.assigned_receiver_id IS NULL THEN
    RAISE EXCEPTION 'movement is not assigned to a verified warehouse';
  END IF;

  UPDATE public.batch_movements
     SET status = 'delivered',
         arrived_at = now(),
         arrival_evidence_url = p_arrival_evidence_url,
         arrival_lat = p_lat,
         arrival_lon = p_lon
   WHERE id = v_m.id;
END;
$$;

-- Atomic receipt: movement lock + exact warehouse/receiver validation + stock ledger
-- and balance upsert all commit or all roll back together.
CREATE OR REPLACE FUNCTION public.gaia_receive_warehouse_movement(
  p_movement_id uuid,
  p_verified_weight_kg numeric,
  p_signature_evidence_url text,
  p_idempotency_key text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $receipt$
DECLARE
  v_m public.batch_movements%ROWTYPE;
  v_wc public.warehouse_companies%ROWTYPE;
  v_wu public.warehouse_units%ROWTYPE;
  v_balance numeric(14,3);
  v_receipt_id uuid;
  v_exp numeric;
  v_payout numeric;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_verified_weight_kg IS NULL OR p_verified_weight_kg <= 0
     OR p_verified_weight_kg > 100000000 THEN
    RAISE EXCEPTION 'verified weight must be positive and within supported bounds';
  END IF;
  IF p_signature_evidence_url IS NULL OR length(trim(p_signature_evidence_url)) < 8 THEN
    RAISE EXCEPTION 'signed receipt evidence is required';
  END IF;
  IF p_idempotency_key IS NULL OR length(trim(p_idempotency_key)) < 16
     OR length(p_idempotency_key) > 160 THEN
    RAISE EXCEPTION 'a valid idempotency key is required';
  END IF;

  SELECT * INTO v_m FROM public.batch_movements
   WHERE id = p_movement_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'movement not found'; END IF;

  IF v_m.status = 'received' AND v_m.receipt_id IS NOT NULL THEN
    SELECT id INTO v_receipt_id FROM public.gaia_warehouse_inventory_ledger
     WHERE movement_id = v_m.id;
    IF v_receipt_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.gaia_warehouse_inventory_ledger
       WHERE movement_id = v_m.id AND idempotency_key = p_idempotency_key
    ) THEN RETURN v_receipt_id; END IF;
    RAISE EXCEPTION 'movement has already been received';
  END IF;

  IF v_m.status <> 'delivered' OR v_m.arrived_at IS NULL
     OR v_m.arrival_evidence_url IS NULL THEN
    RAISE EXCEPTION 'verified arrival is required before receipt';
  END IF;
  IF v_m.assigned_receiver_id IS DISTINCT FROM (SELECT auth.uid()) THEN
    RAISE EXCEPTION 'receipt user is not the receiver assigned to this cargo'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_wc FROM public.warehouse_companies
   WHERE id = v_m.warehouse_company_id FOR SHARE;
  SELECT * INTO v_wu FROM public.warehouse_units
   WHERE id = v_m.warehouse_unit_id FOR UPDATE;
  IF v_wc.id IS NULL OR v_wu.id IS NULL OR v_wu.company_id <> v_wc.id THEN
    RAISE EXCEPTION 'assigned warehouse destination is invalid';
  END IF;
  IF v_wc.verification_status <> 'verified'
     OR NOT EXISTS (
       SELECT 1 FROM public.gaia_supply_chain_partners sp
       WHERE sp.id = v_wc.supply_chain_partner_id
         AND sp.user_id = v_wc.owner_id
         AND sp.partner_type = 'warehouse_operator'
         AND sp.verification_status = 'verified'
     ) THEN
    RAISE EXCEPTION 'warehouse verification is no longer valid';
  END IF;
  IF (SELECT auth.uid()) <> v_wc.owner_id AND NOT EXISTS (
    SELECT 1 FROM public.gaia_warehouse_receiver_memberships m
     WHERE m.warehouse_company_id = v_wc.id
       AND m.user_id = (SELECT auth.uid())
       AND m.is_active = true
  ) THEN
    RAISE EXCEPTION 'receiver membership is no longer active'
      USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.gaia_warehouse_inventory_balances
    (warehouse_unit_id, batch_id, quantity_kg)
  VALUES (v_wu.id, v_m.batch_id, 0)
  ON CONFLICT (warehouse_unit_id, batch_id) DO NOTHING;

  SELECT quantity_kg INTO v_balance
    FROM public.gaia_warehouse_inventory_balances
   WHERE warehouse_unit_id = v_wu.id AND batch_id = v_m.batch_id
   FOR UPDATE;
  v_balance := v_balance + p_verified_weight_kg;

  INSERT INTO public.gaia_warehouse_inventory_ledger
    (movement_id, warehouse_company_id, warehouse_unit_id, batch_id,
     event_type, quantity_delta_kg, quantity_after_kg, actor_id,
     idempotency_key, evidence_url, metadata)
  VALUES
    (v_m.id, v_wc.id, v_wu.id, v_m.batch_id, 'receipt',
     p_verified_weight_kg, v_balance, (SELECT auth.uid()),
     p_idempotency_key, p_signature_evidence_url,
     jsonb_build_object(
       'driver_reported_weight_kg', v_m.quantity_kg,
       'verified_weight_kg', p_verified_weight_kg,
       'weight_variance_kg', p_verified_weight_kg - COALESCE(v_m.quantity_kg, 0),
       'arrival_evidence_url', v_m.arrival_evidence_url
     ))
  RETURNING id INTO v_receipt_id;

  UPDATE public.gaia_warehouse_inventory_balances
     SET quantity_kg = v_balance, updated_at = now()
   WHERE warehouse_unit_id = v_wu.id AND batch_id = v_m.batch_id;

  UPDATE public.batch_movements
     SET status = 'received',
         receiver_id = (SELECT auth.uid()),
         receiver_weight_kg = p_verified_weight_kg,
         receiver_signature_url = p_signature_evidence_url,
         received_at = now(),
         receipt_id = v_receipt_id
   WHERE id = v_m.id;

  -- Queue driver payout in the same transaction as receipt and stock posting.
  SELECT COALESCE(sum(amount_naira), 0) INTO v_exp
    FROM public.trip_expenses WHERE movement_id = v_m.id;
  v_payout := COALESCE(v_m.delivery_fee, 0)
              - COALESCE(v_m.gaia_commission, 0) - v_exp;
  IF v_m.driver_id IS NOT NULL AND v_payout > 0
     AND NOT EXISTS (
       SELECT 1 FROM public.payout_transfers
        WHERE movement_id = v_m.id AND status = 'pending'
     ) THEN
    INSERT INTO public.payout_transfers
      (recipient_type, recipient_id, movement_id, amount_naira, status, initiated_by, created_at)
    VALUES
      ('driver', v_m.driver_id, v_m.id, v_payout, 'pending', (SELECT auth.uid()), now());
  END IF;

  RETURN v_receipt_id;
END;
$;

REVOKE ALL ON FUNCTION public.gaia_assign_movement_to_warehouse(uuid,uuid,uuid,uuid)
  FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.gaia_record_warehouse_arrival(uuid,text,numeric,numeric)
  FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.gaia_receive_warehouse_movement(uuid,numeric,text,text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gaia_assign_movement_to_warehouse(uuid,uuid,uuid,uuid)
  TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gaia_record_warehouse_arrival(uuid,text,numeric,numeric)
  TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gaia_receive_warehouse_movement(uuid,numeric,text,text)
  TO authenticated, service_role;

-- Authenticated clients cannot mutate movement rows directly. All state transitions
-- are mediated by the narrowly scoped RPCs above.
REVOKE ALL ON public.batch_movements FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.batch_movements FROM authenticated;
GRANT SELECT ON public.batch_movements TO authenticated;
GRANT ALL ON public.batch_movements TO service_role;

COMMENT ON TABLE public.gaia_warehouse_inventory_ledger IS
  'Append-only warehouse stock movements. Receipt rows are inserted in the same transaction as the movement receipt and balance update.';
COMMENT ON TABLE public.gaia_warehouse_inventory_balances IS
  'Materialized per-warehouse-unit, per-batch on-hand quantity. Reconcile against the inventory ledger.';
COMMENT ON FUNCTION public.gaia_receive_warehouse_movement(uuid,numeric,text,text) IS
  'Atomic warehouse receipt. Requires evidence-backed arrival, assigned receiver identity, current warehouse verification and active membership; duplicate receipts cannot credit stock twice.';
