-- GAIA v1.4.0: expose a minimised consumer trace through an unguessable QR token.
-- Remove direct anonymous/authenticated table reads: the old policy exposed every
-- eligible unit row, including internal batch IDs and retailer/sale metadata.
DROP POLICY IF EXISTS gaia_consumer_units_public_verify
  ON public.gaia_consumer_product_units;

CREATE OR REPLACE FUNCTION public.gaia_public_consumer_trace(p_public_token uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_result jsonb;
BEGIN
  IF p_public_token IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_token');
  END IF;

  SELECT jsonb_build_object(
    'ok', true,
    'product', jsonb_build_object(
      'product_name', u.product_name,
      'sku', u.sku,
      'unit_code', u.unit_code,
      'quantity', u.quantity,
      'unit_of_measure', u.unit_of_measure,
      'status', u.status,
      'packed_at', u.packed_at,
      'sold_at', u.sold_at
    ),
    'source', jsonb_build_object(
      'batch_code', b.batch_code,
      'crop_name', b.crop_name,
      'harvest_date', b.harvest_date,
      'quality_grade', b.quality_grade,
      'farm_boundary_approved', EXISTS (
        SELECT 1
        FROM public.farmer_farms ff
        WHERE ff.id = b.source_farm_id
          AND ff.boundary_status = 'approved'
          AND ff.polygon_area_hectares > 0
      )
    ),
    'events', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'event_type', e.event_type,
          'occurred_at', e.occurred_at,
          'quantity_kg', e.quantity_kg,
          'location', CASE
            WHEN l.id IS NULL THEN NULL
            ELSE jsonb_build_object(
              'name', l.name,
              'state', l.state,
              'lga', l.lga
            )
          END
        )
        ORDER BY e.occurred_at, e.id
      )
      FROM public.gaia_supply_chain_events e
      LEFT JOIN public.gaia_supply_chain_locations l ON l.id = e.location_id
      WHERE e.batch_id = b.id
        AND e.public_visible = true
    ), '[]'::jsonb),
    'notice', 'A QR lookup displays selected traceability records. It is not, by itself, proof of authenticity or regulatory certification.'
  )
  INTO v_result
  FROM public.gaia_consumer_product_units u
  JOIN public.batches b ON b.id = u.batch_id
  WHERE u.public_token = p_public_token
  LIMIT 1;

  RETURN COALESCE(v_result, jsonb_build_object('ok', false, 'error', 'not_found'));
END;
$function$;

REVOKE ALL ON FUNCTION public.gaia_public_consumer_trace(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.gaia_public_consumer_trace(uuid)
  TO anon, authenticated;

COMMENT ON FUNCTION public.gaia_public_consumer_trace(uuid) IS
  'Public consumer QR lookup. Returns only allowlisted product, source and explicitly public supply-chain event fields; never returns farmer identity, private evidence paths, internal IDs or raw metadata.';
