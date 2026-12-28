-- GAIA v1.4.1: controlled serialization from a verified source batch.
ALTER TABLE public.gaia_consumer_product_units
  ADD COLUMN IF NOT EXISTS net_weight_kg numeric,
  ADD COLUMN IF NOT EXISTS packaged_by_partner_id uuid REFERENCES public.gaia_supply_chain_partners(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS packaging_idempotency_key text;

ALTER TABLE public.gaia_consumer_product_units
  ADD CONSTRAINT gaia_consumer_units_net_weight_positive
  CHECK (net_weight_kg IS NULL OR net_weight_kg > 0);

CREATE UNIQUE INDEX IF NOT EXISTS gaia_consumer_units_packaging_idempotency_uidx
  ON public.gaia_consumer_product_units(packaged_by_partner_id, packaging_idempotency_key)
  WHERE packaging_idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.gaia_packaging_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_unit_id uuid NOT NULL REFERENCES public.gaia_consumer_product_units(id) ON DELETE RESTRICT,
  batch_id uuid NOT NULL REFERENCES public.batches(id) ON DELETE RESTRICT,
  partner_id uuid NOT NULL REFERENCES public.gaia_supply_chain_partners(id) ON DELETE RESTRICT,
  actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  action text NOT NULL CHECK (action IN ('serialized')),
  net_weight_kg numeric NOT NULL CHECK (net_weight_kg > 0),
  idempotency_key text NOT NULL,
  snapshot jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (partner_id, idempotency_key)
);

ALTER TABLE public.gaia_packaging_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gaia_packaging_audit FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.gaia_packaging_audit TO service_role;

CREATE OR REPLACE FUNCTION public.gaia_reject_packaging_audit_mutation()
RETURNS trigger LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'Packaging audit is append-only';
END;
$$;

DROP TRIGGER IF EXISTS gaia_packaging_audit_immutable ON public.gaia_packaging_audit;
CREATE TRIGGER gaia_packaging_audit_immutable
BEFORE UPDATE OR DELETE ON public.gaia_packaging_audit
FOR EACH ROW EXECUTE FUNCTION public.gaia_reject_packaging_audit_mutation();

CREATE OR REPLACE FUNCTION gaia_private.gaia_serialize_product_unit(
  p_batch_id uuid,
  p_product_name text,
  p_sku text,
  p_unit_code text,
  p_quantity numeric,
  p_unit_of_measure text,
  p_net_weight_kg numeric,
  p_idempotency_key text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_partner public.gaia_supply_chain_partners%ROWTYPE;
  v_batch public.batches%ROWTYPE;
  v_existing public.gaia_consumer_product_units%ROWTYPE;
  v_unit_id uuid;
  v_total numeric;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_batch_id IS NULL OR p_product_name IS NULL OR length(trim(p_product_name)) < 2
     OR p_unit_code IS NULL OR length(trim(p_unit_code)) < 3
     OR p_quantity IS NULL OR p_quantity <= 0
     OR p_unit_of_measure IS NULL OR length(trim(p_unit_of_measure)) < 1
     OR p_net_weight_kg IS NULL OR p_net_weight_kg <= 0
     OR p_idempotency_key IS NULL OR length(trim(p_idempotency_key)) < 16 THEN
    RAISE EXCEPTION 'Invalid packaging payload or idempotency key';
  END IF;

  SELECT * INTO v_partner
  FROM public.gaia_supply_chain_partners
  WHERE user_id = v_actor AND partner_type = 'processor'
    AND verification_status = 'verified'
  ORDER BY verified_at DESC NULLS LAST
  LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'A verified processor partner profile is required to serialize product';
  END IF;

  -- Serialize concurrent packaging attempts against the source batch.
  SELECT * INTO v_batch FROM public.batches WHERE id = p_batch_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Source batch not found'; END IF;
  IF v_batch.status <> 'active' THEN RAISE EXCEPTION 'Source batch is not active'; END IF;
  IF v_batch.source_farm_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.farmer_farms f
    WHERE f.id = v_batch.source_farm_id AND f.boundary_status = 'approved'
      AND f.boundary_verified_at IS NOT NULL AND f.boundary_verified_by IS NOT NULL
      AND f.polygon_geojson IS NOT NULL AND f.polygon_area_hectares > 0
      AND f.farmer_user_id = v_batch.farmer_id
  ) THEN RAISE EXCEPTION 'Source batch does not have a verified farm origin'; END IF;

  SELECT * INTO v_existing
  FROM public.gaia_consumer_product_units
  WHERE packaged_by_partner_id = v_partner.id
    AND packaging_idempotency_key = p_idempotency_key;
  IF FOUND THEN
    IF v_existing.batch_id IS DISTINCT FROM p_batch_id
       OR v_existing.unit_code IS DISTINCT FROM trim(p_unit_code)
       OR v_existing.product_name IS DISTINCT FROM trim(p_product_name)
       OR v_existing.sku IS DISTINCT FROM nullif(trim(p_sku), '')
       OR v_existing.quantity IS DISTINCT FROM p_quantity
       OR v_existing.unit_of_measure IS DISTINCT FROM trim(p_unit_of_measure)
       OR v_existing.net_weight_kg IS DISTINCT FROM p_net_weight_kg THEN
      RAISE EXCEPTION 'Idempotency key was already used with a different packaging payload';
    END IF;
    RETURN jsonb_build_object('ok', true, 'idempotent', true,
      'product_unit_id', v_existing.id, 'unit_code', v_existing.unit_code,
      'public_token', v_existing.public_token);
  END IF;

  SELECT COALESCE(sum(net_weight_kg), 0) INTO v_total
  FROM public.gaia_consumer_product_units WHERE batch_id = p_batch_id;
  IF v_total + p_net_weight_kg > v_batch.quantity_kg THEN
    RAISE EXCEPTION 'Packaging exceeds source batch quantity: available % kg, requested % kg',
      v_batch.quantity_kg - v_total, p_net_weight_kg;
  END IF;

  INSERT INTO public.gaia_consumer_product_units(
    batch_id, product_name, sku, unit_code, quantity, unit_of_measure,
    packed_at, status, net_weight_kg, packaged_by_partner_id, packaging_idempotency_key
  ) VALUES (
    p_batch_id, trim(p_product_name), nullif(trim(p_sku), ''), trim(p_unit_code),
    p_quantity, trim(p_unit_of_measure), now(), 'packed',
    p_net_weight_kg, v_partner.id, trim(p_idempotency_key)
  ) RETURNING id INTO v_unit_id;

  INSERT INTO public.gaia_supply_chain_events(
    batch_id, event_type, actor_id, partner_id, occurred_at, quantity_kg,
    source_system, source_record_id, idempotency_key, public_visible, metadata
  ) VALUES (
    p_batch_id, 'packed', v_actor, v_partner.id, now(), p_net_weight_kg,
    'gaia-mobile', v_unit_id::text, 'packaging:' || trim(p_idempotency_key),
    false, jsonb_build_object('product_unit_id', v_unit_id, 'unit_code', trim(p_unit_code),
      'product_name', trim(p_product_name), 'net_weight_kg', p_net_weight_kg)
  );

  INSERT INTO public.gaia_packaging_audit(
    product_unit_id, batch_id, partner_id, actor_id, action,
    net_weight_kg, idempotency_key, snapshot
  ) VALUES (
    v_unit_id, p_batch_id, v_partner.id, v_actor, 'serialized',
    p_net_weight_kg, trim(p_idempotency_key),
    jsonb_build_object('batch_code', v_batch.batch_code, 'unit_code', trim(p_unit_code),
      'product_name', trim(p_product_name), 'quantity', p_quantity,
      'unit_of_measure', trim(p_unit_of_measure), 'net_weight_kg', p_net_weight_kg)
  );

  RETURN jsonb_build_object('ok', true, 'idempotent', false,
    'product_unit_id', v_unit_id, 'unit_code', trim(p_unit_code),
    'public_token', (SELECT public_token FROM public.gaia_consumer_product_units WHERE id=v_unit_id));
END;
$$;

REVOKE ALL ON FUNCTION gaia_private.gaia_serialize_product_unit(uuid,text,text,text,numeric,text,numeric,text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION gaia_private.gaia_serialize_product_unit(uuid,text,text,text,numeric,text,numeric,text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.gaia_serialize_product_unit(
  p_batch_id uuid,
  p_product_name text,
  p_sku text,
  p_unit_code text,
  p_quantity numeric,
  p_unit_of_measure text,
  p_net_weight_kg numeric,
  p_idempotency_key text
)
RETURNS jsonb LANGUAGE sql
SET search_path = ''
AS $$
  SELECT gaia_private.gaia_serialize_product_unit(
    p_batch_id, p_product_name, p_sku, p_unit_code,
    p_quantity, p_unit_of_measure, p_net_weight_kg, p_idempotency_key
  );
$$;
REVOKE ALL ON FUNCTION public.gaia_serialize_product_unit(uuid,text,text,text,numeric,text,numeric,text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gaia_serialize_product_unit(uuid,text,text,text,numeric,text,numeric,text)
  TO authenticated;

COMMENT ON FUNCTION public.gaia_serialize_product_unit(uuid,text,text,text,numeric,text,numeric,text) IS
  'Serializes one consumer product unit against a verified farm-origin batch. Requires a verified processor partner, locks the source batch, enforces aggregate net-weight conservation and persists immutable packaging evidence.';
