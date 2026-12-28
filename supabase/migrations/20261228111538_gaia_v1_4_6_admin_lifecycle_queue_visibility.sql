-- GAIA v1.4.6 Admin Lifecycle Queue Visibility & Ministry Role Alignment
-- Aligns lifecycle administration with the platform's active role registry.
-- Do not use email or mutable user metadata as an authorization source.

CREATE OR REPLACE FUNCTION gaia_private.gaia_list_product_lifecycle_units()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE
  a uuid:=auth.uid();
  p public.gaia_supply_chain_partners%ROWTYPE;
  v_admin boolean:=false;
  rows jsonb;
BEGIN
  IF a IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  v_admin:=public.has_warehouse_role(ARRAY['super_admin','admin','compliance_officer']);
  IF NOT v_admin THEN
    SELECT * INTO p FROM public.gaia_supply_chain_partners
    WHERE user_id=a AND verification_status='verified'
      AND verified_at IS NOT NULL AND partner_type IN('processor','retailer')
    ORDER BY CASE WHEN partner_type='processor' THEN 0 ELSE 1 END,
      verified_at DESC NULLS LAST LIMIT 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'Verified processor or retailer partner profile required'; END IF;
  END IF;
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'product_unit_id',u.id,'batch_id',u.batch_id,'batch_code',b.batch_code,
    'product_name',u.product_name,'unit_code',u.unit_code,'status',u.status,
    'net_weight_kg',u.net_weight_kg,'retailer_name',u.retailer_name,
    'retailer_received_at',u.retailer_received_at,'sold_at',u.sold_at
  ) ORDER BY u.created_at DESC),'[]'::jsonb) INTO rows
  FROM public.gaia_consumer_product_units u
  JOIN public.batches b ON b.id=u.batch_id
  WHERE v_admin OR (
    (p.partner_type='processor' AND u.packaged_by_partner_id=p.id AND EXISTS(
      SELECT 1 FROM public.gaia_batch_participants bp
      WHERE bp.batch_id=u.batch_id AND bp.partner_id=p.id
        AND bp.access_role IN('operator','custodian') AND bp.revoked_at IS NULL
    ))
    OR
    (p.partner_type='retailer' AND EXISTS(
      SELECT 1 FROM public.gaia_batch_participants bp
      WHERE bp.batch_id=u.batch_id AND bp.partner_id=p.id
        AND bp.access_role='retailer' AND bp.revoked_at IS NULL
    ) AND u.status IN('in_market','retailer_received','sold','recalled'))
  );
  RETURN jsonb_build_object('ok',true,
    'partner_type',CASE WHEN v_admin THEN 'admin' ELSE p.partner_type END,
    'units',rows);
END;
$$;

CREATE OR REPLACE FUNCTION gaia_private.gaia_admin_recall_batch(
  p_batch_id uuid,p_reason text,p_evidence_reference text,p_idempotency_key text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE
  a uuid:=auth.uid();
  b public.batches%ROWTYPE;
  r public.gaia_product_recall_cases%ROWTYPE;
  n integer;
  code text;
BEGIN
  IF a IS NULL OR NOT public.has_warehouse_role(ARRAY['super_admin','admin','compliance_officer']) THEN
    RAISE EXCEPTION 'Ministry/compliance administrator authorization required';
  END IF;
  IF length(trim(coalesce(p_reason,'')))<20
    OR length(trim(coalesce(p_evidence_reference,'')))<8
    OR length(trim(coalesce(p_idempotency_key,'')))<16 THEN
    RAISE EXCEPTION 'Recall reason, evidence reference and idempotency key are mandatory';
  END IF;
  SELECT * INTO b FROM public.batches WHERE id=p_batch_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Source batch not found'; END IF;
  SELECT * INTO r FROM public.gaia_product_recall_cases
    WHERE idempotency_key=trim(p_idempotency_key);
  IF FOUND THEN
    IF r.batch_id IS DISTINCT FROM p_batch_id
      OR r.reason IS DISTINCT FROM trim(p_reason)
      OR r.evidence_reference IS DISTINCT FROM trim(p_evidence_reference) THEN
      RAISE EXCEPTION 'Recall idempotency key reused with different payload';
    END IF;
    RETURN jsonb_build_object('ok',true,'idempotent',true,
      'recall_code',r.recall_code,'affected_units',r.affected_units);
  END IF;
  SELECT count(*) INTO n FROM public.gaia_consumer_product_units
    WHERE batch_id=p_batch_id AND status NOT IN('recalled','expired','destroyed');
  IF n=0 THEN RAISE EXCEPTION 'No recall-eligible product units exist for this batch'; END IF;
  code:='GAIA-RCL-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
  INSERT INTO public.gaia_product_recall_cases(
    batch_id,recall_code,idempotency_key,reason,evidence_reference,initiated_by,affected_units
  ) VALUES(
    p_batch_id,code,trim(p_idempotency_key),trim(p_reason),
    trim(p_evidence_reference),a,n
  ) RETURNING * INTO r;
  PERFORM set_config('gaia.lifecycle_action','batch_recall_enforced',true);
  PERFORM set_config('gaia.lifecycle_reason',trim(p_reason),true);
  PERFORM set_config('gaia.lifecycle_evidence',trim(p_evidence_reference),true);
  PERFORM set_config('gaia.lifecycle_actor_partner_id','',true);
  PERFORM set_config('gaia.lifecycle_idempotency_key','',true);
  UPDATE public.gaia_consumer_product_units SET status='recalled'
    WHERE batch_id=p_batch_id AND status NOT IN('recalled','expired','destroyed');
  RETURN jsonb_build_object('ok',true,'idempotent',false,
    'recall_code',r.recall_code,'affected_units',n);
END;
$$;
