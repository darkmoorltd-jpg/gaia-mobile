-- GAIA Driver v1.6.0 — independent warehouse receipt evidence and payout eligibility gate.
CREATE OR REPLACE FUNCTION public.gaia_receive_warehouse_movement(
 p_movement_id uuid,p_verified_weight_kg numeric,p_signature_evidence_url text,
 p_idempotency_key text,p_variance_reason text DEFAULT NULL,p_variance_evidence_url text DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE v_m public.batch_movements%ROWTYPE; v_wc public.warehouse_companies%ROWTYPE; v_wu public.warehouse_units%ROWTYPE;
 v_balance numeric(14,3); v_receipt_id uuid; v_exp numeric; v_payout numeric;
 v_driver_delivered numeric; v_actor uuid := (SELECT auth.uid());
BEGIN
 IF v_actor IS NULL THEN RAISE EXCEPTION 'authentication required' USING ERRCODE='42501'; END IF;
 IF p_verified_weight_kg IS NULL OR p_verified_weight_kg<=0 OR p_verified_weight_kg>100000000 THEN RAISE EXCEPTION 'verified weight must be positive and within supported bounds'; END IF;
 IF p_idempotency_key IS NULL OR length(trim(p_idempotency_key))<16 OR length(p_idempotency_key)>160 THEN RAISE EXCEPTION 'a valid idempotency key is required'; END IF;
 IF p_signature_evidence_url IS NULL OR left(p_signature_evidence_url,length(v_actor::text||'/'||p_movement_id::text||'/'))<>v_actor::text||'/'||p_movement_id::text||'/' OR position('..' in p_signature_evidence_url)>0 THEN RAISE EXCEPTION 'receiver signature must be stored in the authenticated receiver and movement folder'; END IF;
 IF NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='receiver-signatures' AND o.name=p_signature_evidence_url) THEN RAISE EXCEPTION 'receiver signature object does not exist in private storage'; END IF;
 SELECT * INTO v_m FROM public.batch_movements WHERE id=p_movement_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'movement not found'; END IF;
 IF v_m.status='received' AND v_m.receipt_id IS NOT NULL THEN
  SELECT id INTO v_receipt_id FROM public.gaia_warehouse_inventory_ledger WHERE movement_id=v_m.id;
  IF v_receipt_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.gaia_warehouse_inventory_ledger WHERE movement_id=v_m.id AND idempotency_key=p_idempotency_key) THEN RETURN v_receipt_id; END IF;
  RAISE EXCEPTION 'movement has already been received';
 END IF;
 IF v_m.status<>'delivered' OR v_m.arrived_at IS NULL OR v_m.arrival_evidence_url IS NULL THEN RAISE EXCEPTION 'verified arrival is required before receipt'; END IF;
 IF v_m.assigned_receiver_id IS DISTINCT FROM v_actor THEN RAISE EXCEPTION 'receipt user is not the receiver assigned to this cargo' USING ERRCODE='42501'; END IF;
 v_driver_delivered:=v_m.quantity_kg-coalesce(v_m.loss_kg,0);
 IF p_verified_weight_kg IS DISTINCT FROM v_driver_delivered THEN
  IF length(trim(coalesce(p_variance_reason,'')))<10 THEN RAISE EXCEPTION 'weight discrepancy reason must contain at least 10 characters'; END IF;
  IF p_variance_evidence_url IS NULL OR left(p_variance_evidence_url,length(v_actor::text||'/'||p_movement_id::text||'/'))<>v_actor::text||'/'||p_movement_id::text||'/' OR position('..' in p_variance_evidence_url)>0 THEN RAISE EXCEPTION 'variance evidence must be stored in the authenticated receiver and movement folder'; END IF;
  IF NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='receiver-signatures' AND o.name=p_variance_evidence_url) THEN RAISE EXCEPTION 'variance evidence object does not exist in private storage'; END IF;
 ELSIF nullif(trim(coalesce(p_variance_reason,'')),'') IS NOT NULL OR nullif(trim(coalesce(p_variance_evidence_url,'')),'') IS NOT NULL THEN RAISE EXCEPTION 'variance reason and evidence must only be supplied when weights differ';
 END IF;
 SELECT * INTO v_wc FROM public.warehouse_companies WHERE id=v_m.warehouse_company_id FOR SHARE;
 SELECT * INTO v_wu FROM public.warehouse_units WHERE id=v_m.warehouse_unit_id FOR UPDATE;
 IF v_wc.id IS NULL OR v_wu.id IS NULL OR v_wu.company_id<>v_wc.id THEN RAISE EXCEPTION 'assigned warehouse destination is invalid'; END IF;
 IF v_wc.verification_status<>'approved' OR v_wc.registration_fee_paid_at IS NULL OR NOT EXISTS(SELECT 1 FROM public.gaia_supply_chain_partners sp WHERE sp.id=v_wc.supply_chain_partner_id AND sp.user_id=v_wc.owner_id AND sp.partner_type='warehouse_operator' AND sp.verification_status='verified') THEN RAISE EXCEPTION 'warehouse verification is no longer valid'; END IF;
 IF v_actor<>v_wc.owner_id AND NOT EXISTS(SELECT 1 FROM public.gaia_warehouse_receiver_memberships m WHERE m.warehouse_company_id=v_wc.id AND m.user_id=v_actor AND m.is_active=true) THEN RAISE EXCEPTION 'receiver membership is no longer active' USING ERRCODE='42501'; END IF;
 INSERT INTO public.gaia_warehouse_inventory_balances(warehouse_unit_id,batch_id,quantity_kg) VALUES(v_wu.id,v_m.batch_id,0) ON CONFLICT(warehouse_unit_id,batch_id) DO NOTHING;
 SELECT quantity_kg INTO v_balance FROM public.gaia_warehouse_inventory_balances WHERE warehouse_unit_id=v_wu.id AND batch_id=v_m.batch_id FOR UPDATE;
 v_balance:=v_balance+p_verified_weight_kg;
 INSERT INTO public.gaia_warehouse_inventory_ledger(movement_id,warehouse_company_id,warehouse_unit_id,batch_id,event_type,quantity_delta_kg,quantity_after_kg,actor_id,idempotency_key,evidence_url,metadata)
 VALUES(v_m.id,v_wc.id,v_wu.id,v_m.batch_id,'receipt',p_verified_weight_kg,v_balance,v_actor,p_idempotency_key,p_signature_evidence_url,
  jsonb_build_object('driver_reported_weight_kg',v_driver_delivered,'warehouse_verified_weight_kg',p_verified_weight_kg,'weight_variance_kg',p_verified_weight_kg-v_driver_delivered,'arrival_evidence_url',v_m.arrival_evidence_url,'receiver_signature_evidence_url',p_signature_evidence_url,'variance_reason',nullif(trim(coalesce(p_variance_reason,'')),''),'variance_evidence_url',nullif(trim(coalesce(p_variance_evidence_url,'')),''))) RETURNING id INTO v_receipt_id;
 UPDATE public.gaia_warehouse_inventory_balances SET quantity_kg=v_balance,updated_at=now() WHERE warehouse_unit_id=v_wu.id AND batch_id=v_m.batch_id;
 UPDATE public.batch_movements SET status='received',receiver_id=v_actor,receiver_weight_kg=p_verified_weight_kg,receiver_signature_url=p_signature_evidence_url,received_at=now(),receipt_id=v_receipt_id,weight_variance_reason=nullif(trim(coalesce(p_variance_reason,'')),''),weight_variance_evidence_url=nullif(trim(coalesce(p_variance_evidence_url,'')),'') WHERE id=v_m.id;
 SELECT coalesce(sum(amount_naira),0) INTO v_exp FROM public.trip_expenses WHERE movement_id=v_m.id;
 v_payout:=coalesce(v_m.delivery_fee,0)-coalesce(v_m.gaia_commission,0)-v_exp;
 IF p_verified_weight_kg IS DISTINCT FROM v_driver_delivered THEN
  UPDATE public.batch_movements SET payout_status='blocked_reconciliation' WHERE id=v_m.id;
 ELSIF v_m.driver_id IS NOT NULL AND v_payout>0 THEN
  INSERT INTO public.payout_transfers(recipient_type,recipient_id,movement_id,amount_naira,status,initiated_by,created_at) VALUES('driver',v_m.driver_id,v_m.id,v_payout,'pending',v_actor,now()) ON CONFLICT DO NOTHING;
  UPDATE public.batch_movements SET payout_status='pending' WHERE id=v_m.id;
 ELSE
  UPDATE public.batch_movements SET payout_status='not_payable' WHERE id=v_m.id;
 END IF;
 RETURN v_receipt_id;
END;
$function$;
REVOKE ALL ON FUNCTION public.gaia_receive_warehouse_movement(uuid,numeric,text,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.gaia_receive_warehouse_movement(uuid,numeric,text,text,text,text) TO authenticated,service_role;
DO $$ BEGIN
 IF has_function_privilege('anon','public.gaia_receive_warehouse_movement(uuid,numeric,text,text,text,text)','execute') THEN RAISE EXCEPTION 'anon can execute warehouse receipt'; END IF;
 IF NOT has_function_privilege('authenticated','public.gaia_receive_warehouse_movement(uuid,numeric,text,text,text,text)','execute') THEN RAISE EXCEPTION 'authenticated receiver RPC grant missing'; END IF;
END $$;