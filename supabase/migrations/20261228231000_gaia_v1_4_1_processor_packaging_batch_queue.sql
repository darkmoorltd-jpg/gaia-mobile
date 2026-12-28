CREATE OR REPLACE FUNCTION gaia_private.gaia_list_packaging_batches()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_actor uuid := auth.uid(); v_partner_id uuid; v_rows jsonb;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT id INTO v_partner_id FROM public.gaia_supply_chain_partners
  WHERE user_id=v_actor AND partner_type='processor' AND verification_status='verified'
  ORDER BY verified_at DESC NULLS LAST LIMIT 1;
  IF v_partner_id IS NULL THEN RAISE EXCEPTION 'Verified processor partner profile required'; END IF;
  SELECT COALESCE(jsonb_agg(to_jsonb(q) ORDER BY q.harvest_date DESC,q.batch_code), '[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT b.id AS batch_id,b.batch_code,b.crop_name,b.harvest_date,b.quantity_kg,
      COALESCE((SELECT sum(u.net_weight_kg) FROM public.gaia_consumer_product_units u WHERE u.batch_id=b.id),0) AS packaged_kg,
      b.quantity_kg-COALESCE((SELECT sum(u.net_weight_kg) FROM public.gaia_consumer_product_units u WHERE u.batch_id=b.id),0) AS available_kg
    FROM public.batches b
    JOIN public.farmer_farms f ON f.id=b.source_farm_id
    WHERE b.status='active' AND f.boundary_status='approved'
      AND f.boundary_verified_at IS NOT NULL AND f.boundary_verified_by IS NOT NULL
      AND f.polygon_geojson IS NOT NULL AND f.polygon_area_hectares>0
      AND f.farmer_user_id=b.farmer_id
      AND b.quantity_kg>COALESCE((SELECT sum(u.net_weight_kg) FROM public.gaia_consumer_product_units u WHERE u.batch_id=b.id),0)
  ) q;
  RETURN jsonb_build_object('ok',true,'batches',v_rows);
END; $$;
REVOKE ALL ON FUNCTION gaia_private.gaia_list_packaging_batches() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION gaia_private.gaia_list_packaging_batches() TO authenticated;
CREATE OR REPLACE FUNCTION public.gaia_list_packaging_batches()
RETURNS jsonb LANGUAGE sql SET search_path = ''
AS $$ SELECT gaia_private.gaia_list_packaging_batches(); $$;
REVOKE ALL ON FUNCTION public.gaia_list_packaging_batches() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.gaia_list_packaging_batches() TO authenticated;
