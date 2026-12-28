-- Correct the v1.4.5 consumer trace lookup to use the canonical farm area column,
-- and require a timestamp when a product unit enters the sold state.
ALTER TABLE public.gaia_consumer_product_units
  ADD CONSTRAINT gaia_consumer_units_sold_timestamp_check
  CHECK (status <> 'sold' OR sold_at IS NOT NULL);

CREATE OR REPLACE FUNCTION public.gaia_guard_consumer_unit_identity()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Serialized product units cannot be deleted; use a lifecycle status';
  END IF;
  IF ROW(NEW.id,NEW.batch_id,NEW.product_name,NEW.sku,NEW.unit_code,NEW.public_token,
         NEW.quantity,NEW.unit_of_measure,NEW.packed_at,NEW.net_weight_kg,
         NEW.packaged_by_partner_id,NEW.packaging_idempotency_key,NEW.created_at)
     IS DISTINCT FROM
     ROW(OLD.id,OLD.batch_id,OLD.product_name,OLD.sku,OLD.unit_code,OLD.public_token,
         OLD.quantity,OLD.unit_of_measure,OLD.packed_at,OLD.net_weight_kg,
         OLD.packaged_by_partner_id,OLD.packaging_idempotency_key,OLD.created_at) THEN
    RAISE EXCEPTION 'Serialized product identity and origin are immutable';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
    (OLD.status='packed' AND NEW.status IN ('in_market','recalled','expired','destroyed')) OR
    (OLD.status='in_market' AND NEW.status IN ('sold','recalled','expired','destroyed'))
  ) THEN
    RAISE EXCEPTION 'Invalid consumer product lifecycle transition: % -> %',OLD.status,NEW.status;
  END IF;
  IF NEW.sold_at IS DISTINCT FROM OLD.sold_at AND NOT (NEW.status='sold' AND NEW.sold_at IS NOT NULL) THEN
    RAISE EXCEPTION 'sold_at may only be set for a sold product unit';
  END IF;
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION public.gaia_public_consumer_trace(p_public_token uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_result jsonb;
BEGIN
  IF p_public_token IS NULL THEN RETURN jsonb_build_object('ok',false,'error','invalid_token'); END IF;
  SELECT jsonb_build_object(
    'ok',true,
    'product',jsonb_build_object('product_name',u.product_name,'sku',u.sku,'unit_code',u.unit_code,
      'quantity',u.quantity,'unit_of_measure',u.unit_of_measure,'net_weight_kg',u.net_weight_kg,
      'status',u.status,'packed_at',u.packed_at,'sold_at',u.sold_at),
    'source',jsonb_build_object('batch_code',b.batch_code,'crop_name',b.crop_name,
      'harvest_date',b.harvest_date,'quality_grade',b.quality_grade,
      'farm_boundary_approved',EXISTS(
        SELECT 1 FROM public.farmer_farms ff WHERE ff.id=b.source_farm_id
          AND ff.boundary_status='approved' AND ff.polygon_area_hectares>0)),
    'events',COALESCE((
      SELECT jsonb_agg(jsonb_build_object('event_type',e.event_type,'occurred_at',e.occurred_at,
        'quantity_kg',e.quantity_kg,'location',CASE WHEN l.id IS NULL THEN NULL
          ELSE jsonb_build_object('name',l.name,'state',l.state,'lga',l.lga) END)
        ORDER BY e.occurred_at,e.id)
      FROM public.gaia_supply_chain_events e
      LEFT JOIN public.gaia_supply_chain_locations l ON l.id=e.location_id
      WHERE e.batch_id=b.id AND e.public_visible=true
    ),'[]'::jsonb),
    'lifecycle',COALESCE((
      SELECT jsonb_agg(jsonb_build_object('status',a.new_status,'occurred_at',a.changed_at)
        ORDER BY a.changed_at,a.id)
      FROM public.gaia_consumer_unit_lifecycle_audit a WHERE a.product_unit_id=u.id
    ),'[]'::jsonb),
    'notice','A QR lookup displays selected traceability records. It is not, by itself, proof of authenticity or regulatory certification.'
  ) INTO v_result
  FROM public.gaia_consumer_product_units u JOIN public.batches b ON b.id=u.batch_id
  WHERE u.public_token=p_public_token
    AND u.status IN ('packed','in_market','sold','recalled','expired','destroyed') LIMIT 1;
  RETURN COALESCE(v_result,jsonb_build_object('ok',false,'error','not_found'));
END; $$;
REVOKE ALL ON FUNCTION public.gaia_public_consumer_trace(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.gaia_public_consumer_trace(uuid) TO anon,authenticated;
