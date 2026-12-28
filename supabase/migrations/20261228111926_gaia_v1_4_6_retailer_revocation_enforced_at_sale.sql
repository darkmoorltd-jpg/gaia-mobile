CREATE OR REPLACE FUNCTION gaia_private.gaia_retailer_record_product_sale(p_product_unit_id uuid,p_evidence_reference text,p_idempotency_key text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a uuid:=auth.uid(); p public.gaia_supply_chain_partners%ROWTYPE; u public.gaia_consumer_product_units%ROWTYPE; old public.gaia_consumer_unit_lifecycle_audit%ROWTYPE;
BEGIN
 IF a IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
 IF length(trim(coalesce(p_evidence_reference,'')))<8 OR length(trim(coalesce(p_idempotency_key,'')))<16 THEN RAISE EXCEPTION 'Sale evidence and idempotency key are required'; END IF;
 SELECT * INTO p FROM public.gaia_supply_chain_partners WHERE user_id=a AND partner_type='retailer' AND verification_status='verified' AND verified_at IS NOT NULL ORDER BY verified_at DESC NULLS LAST LIMIT 1;
 IF NOT FOUND THEN RAISE EXCEPTION 'Verified retailer partner profile required'; END IF;
 SELECT * INTO u FROM public.gaia_consumer_product_units WHERE id=p_product_unit_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Product unit not found'; END IF;
 SELECT * INTO old FROM public.gaia_consumer_unit_lifecycle_audit WHERE product_unit_id=p_product_unit_id AND idempotency_key=p_idempotency_key;
 IF FOUND THEN
  IF old.action<>'retailer_recorded_sale' OR old.actor_id IS DISTINCT FROM a OR old.evidence_reference IS DISTINCT FROM trim(p_evidence_reference) THEN RAISE EXCEPTION 'Lifecycle idempotency key reused with a different operation'; END IF;
  RETURN jsonb_build_object('ok',true,'idempotent',true,'product_unit_id',p_product_unit_id,'status',u.status);
 END IF;
 IF u.retailer_partner_id IS DISTINCT FROM p.id THEN RAISE EXCEPTION 'Only the receiving retailer can record this sale'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.gaia_batch_participants bp WHERE bp.batch_id=u.batch_id AND bp.partner_id=p.id AND bp.access_role='retailer' AND bp.revoked_at IS NULL) THEN RAISE EXCEPTION 'Active farmer-authorized retailer access is required at sale time'; END IF;
 IF u.status<>'retailer_received' THEN RAISE EXCEPTION 'Product must be received by this retailer before sale'; END IF;
 PERFORM set_config('gaia.lifecycle_action','retailer_recorded_sale',true);
 PERFORM set_config('gaia.lifecycle_reason','Retailer sale recorded',true);
 PERFORM set_config('gaia.lifecycle_evidence',trim(p_evidence_reference),true);
 PERFORM set_config('gaia.lifecycle_actor_partner_id',p.id::text,true);
 PERFORM set_config('gaia.lifecycle_idempotency_key',trim(p_idempotency_key),true);
 UPDATE public.gaia_consumer_product_units SET status='sold',sold_at=now() WHERE id=p_product_unit_id;
 RETURN jsonb_build_object('ok',true,'idempotent',false,'product_unit_id',p_product_unit_id,'status','sold');
END; $$;