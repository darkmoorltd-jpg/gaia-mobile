CREATE OR REPLACE FUNCTION gaia_private.gaia_list_product_lifecycle_units()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_actor uuid:=auth.uid(); v_partner public.gaia_supply_chain_partners%ROWTYPE; v_is_admin boolean:=false; v_rows jsonb;
BEGIN
 IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
 v_is_admin:=public.is_admin();
 IF NOT v_is_admin THEN
  SELECT * INTO v_partner FROM public.gaia_supply_chain_partners
  WHERE user_id=v_actor AND verification_status='verified' AND verified_at IS NOT NULL AND partner_type IN ('processor','retailer')
  ORDER BY CASE WHEN partner_type='processor' THEN 0 ELSE 1 END,verified_at DESC NULLS LAST LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Verified processor or retailer partner profile required'; END IF;
 END IF;
 SELECT COALESCE(jsonb_agg(jsonb_build_object('product_unit_id',u.id,'batch_id',u.batch_id,'batch_code',b.batch_code,
 'product_name',u.product_name,'unit_code',u.unit_code,'status',u.status,'net_weight_kg',u.net_weight_kg,
 'retailer_name',u.retailer_name,'retailer_received_at',u.retailer_received_at,'sold_at',u.sold_at)
 ORDER BY u.created_at DESC),'[]'::jsonb) INTO v_rows
 FROM public.gaia_consumer_product_units u JOIN public.batches b ON b.id=u.batch_id
 WHERE v_is_admin OR
 ((v_partner.partner_type='processor' AND u.packaged_by_partner_id=v_partner.id AND EXISTS(
   SELECT 1 FROM public.gaia_batch_participants bp WHERE bp.batch_id=u.batch_id AND bp.partner_id=v_partner.id
   AND bp.access_role IN ('operator','custodian') AND bp.revoked_at IS NULL))
 OR (v_partner.partner_type='retailer' AND EXISTS(SELECT 1 FROM public.gaia_batch_participants bp
   WHERE bp.batch_id=u.batch_id AND bp.partner_id=v_partner.id AND bp.access_role='retailer' AND bp.revoked_at IS NULL)
   AND u.status IN ('in_market','retailer_received','sold','recalled')));
 RETURN jsonb_build_object('ok',true,'partner_type',CASE WHEN v_is_admin THEN 'admin' ELSE v_partner.partner_type END,'units',v_rows);
END; $$;
CREATE OR REPLACE FUNCTION public.gaia_list_product_lifecycle_units()
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT gaia_private.gaia_list_product_lifecycle_units() $$;
REVOKE ALL ON FUNCTION gaia_private.gaia_list_product_lifecycle_units() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION gaia_private.gaia_list_product_lifecycle_units() TO authenticated;
REVOKE ALL ON FUNCTION public.gaia_list_product_lifecycle_units() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.gaia_list_product_lifecycle_units() TO authenticated;