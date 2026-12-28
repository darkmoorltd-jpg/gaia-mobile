-- A verified processor must also hold a live farmer-granted batch permission.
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
  SELECT COALESCE(jsonb_agg(to_jsonb(q) ORDER BY q.harvest_date DESC,q.batch_code),'[]'::jsonb)
  INTO v_rows FROM (
    SELECT b.id AS batch_id,b.batch_code,b.crop_name,b.harvest_date,b.quantity_kg,
      COALESCE((SELECT sum(u.net_weight_kg) FROM public.gaia_consumer_product_units u WHERE u.batch_id=b.id),0) AS packaged_kg,
      b.quantity_kg-COALESCE((SELECT sum(u.net_weight_kg) FROM public.gaia_consumer_product_units u WHERE u.batch_id=b.id),0) AS available_kg
    FROM public.batches b JOIN public.farmer_farms f ON f.id=b.source_farm_id
    WHERE b.status='active' AND f.boundary_status='approved'
      AND f.boundary_verified_at IS NOT NULL AND f.boundary_verified_by IS NOT NULL
      AND f.polygon_geojson IS NOT NULL AND f.polygon_area_hectares>0
      AND f.farmer_user_id=b.farmer_id
      AND b.quantity_kg>COALESCE((SELECT sum(u.net_weight_kg) FROM public.gaia_consumer_product_units u WHERE u.batch_id=b.id),0)
      AND EXISTS (SELECT 1 FROM public.gaia_batch_participants bp
        WHERE bp.batch_id=b.id AND bp.partner_id=v_partner_id
          AND bp.access_role IN ('operator','custodian') AND bp.revoked_at IS NULL)
  ) q;
  RETURN jsonb_build_object('ok',true,'batches',v_rows);
END; $$;

CREATE OR REPLACE FUNCTION gaia_private.gaia_serialize_product_unit(
  p_batch_id uuid,p_product_name text,p_sku text,p_unit_code text,p_quantity numeric,
  p_unit_of_measure text,p_net_weight_kg numeric,p_idempotency_key text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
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
  SELECT * INTO v_partner FROM public.gaia_supply_chain_partners
  WHERE user_id=v_actor AND partner_type='processor' AND verification_status='verified'
  ORDER BY verified_at DESC NULLS LAST LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'A verified processor partner profile is required to serialize product'; END IF;
  SELECT * INTO v_batch FROM public.batches WHERE id=p_batch_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Source batch not found'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.gaia_batch_participants bp
    WHERE bp.batch_id=p_batch_id AND bp.partner_id=v_partner.id
      AND bp.access_role IN ('operator','custodian') AND bp.revoked_at IS NULL) THEN
    RAISE EXCEPTION 'Processor does not have active operator or custodian permission for this batch';
  END IF;
  IF v_batch.status <> 'active' THEN RAISE EXCEPTION 'Source batch is not active'; END IF;
  IF v_batch.source_farm_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.farmer_farms f WHERE f.id=v_batch.source_farm_id
      AND f.boundary_status='approved' AND f.boundary_verified_at IS NOT NULL
      AND f.boundary_verified_by IS NOT NULL AND f.polygon_geojson IS NOT NULL
      AND f.polygon_area_hectares>0 AND f.farmer_user_id=v_batch.farmer_id
  ) THEN RAISE EXCEPTION 'Source batch does not have a verified farm origin'; END IF;
  SELECT * INTO v_existing FROM public.gaia_consumer_product_units
  WHERE packaged_by_partner_id=v_partner.id AND packaging_idempotency_key=p_idempotency_key;
  IF FOUND THEN
    IF v_existing.batch_id IS DISTINCT FROM p_batch_id
       OR v_existing.unit_code IS DISTINCT FROM trim(p_unit_code)
       OR v_existing.product_name IS DISTINCT FROM trim(p_product_name)
       OR v_existing.sku IS DISTINCT FROM nullif(trim(p_sku),'')
       OR v_existing.quantity IS DISTINCT FROM p_quantity
       OR v_existing.unit_of_measure IS DISTINCT FROM trim(p_unit_of_measure)
       OR v_existing.net_weight_kg IS DISTINCT FROM p_net_weight_kg THEN
      RAISE EXCEPTION 'Idempotency key was already used with a different packaging payload';
    END IF;
    RETURN jsonb_build_object('ok',true,'idempotent',true,'product_unit_id',v_existing.id,
      'unit_code',v_existing.unit_code,'public_token',v_existing.public_token);
  END IF;
  SELECT COALESCE(sum(net_weight_kg),0) INTO v_total
  FROM public.gaia_consumer_product_units WHERE batch_id=p_batch_id;
  IF v_total+p_net_weight_kg>v_batch.quantity_kg THEN
    RAISE EXCEPTION 'Packaging exceeds source batch quantity: available % kg, requested % kg',
      v_batch.quantity_kg-v_total,p_net_weight_kg;
  END IF;
  INSERT INTO public.gaia_consumer_product_units(
    batch_id,product_name,sku,unit_code,quantity,unit_of_measure,packed_at,status,
    net_weight_kg,packaged_by_partner_id,packaging_idempotency_key)
  VALUES (p_batch_id,trim(p_product_name),nullif(trim(p_sku),''),trim(p_unit_code),
    p_quantity,trim(p_unit_of_measure),now(),'packed',p_net_weight_kg,v_partner.id,trim(p_idempotency_key))
  RETURNING id INTO v_unit_id;
  INSERT INTO public.gaia_supply_chain_events(
    batch_id,event_type,actor_id,partner_id,occurred_at,quantity_kg,source_system,
    source_record_id,idempotency_key,public_visible,metadata)
  VALUES (p_batch_id,'packed',v_actor,v_partner.id,now(),p_net_weight_kg,'gaia-mobile',
    v_unit_id::text,'packaging:'||trim(p_idempotency_key),false,
    jsonb_build_object('product_unit_id',v_unit_id,'unit_code',trim(p_unit_code),
      'product_name',trim(p_product_name),'net_weight_kg',p_net_weight_kg));
  INSERT INTO public.gaia_packaging_audit(
    product_unit_id,batch_id,partner_id,actor_id,action,net_weight_kg,idempotency_key,snapshot)
  VALUES (v_unit_id,p_batch_id,v_partner.id,v_actor,'serialized',p_net_weight_kg,trim(p_idempotency_key),
    jsonb_build_object('batch_code',v_batch.batch_code,'unit_code',trim(p_unit_code),
      'product_name',trim(p_product_name),'quantity',p_quantity,
      'unit_of_measure',trim(p_unit_of_measure),'net_weight_kg',p_net_weight_kg));
  RETURN jsonb_build_object('ok',true,'idempotent',false,'product_unit_id',v_unit_id,
    'unit_code',trim(p_unit_code),
    'public_token',(SELECT public_token FROM public.gaia_consumer_product_units WHERE id=v_unit_id));
END; $$;
