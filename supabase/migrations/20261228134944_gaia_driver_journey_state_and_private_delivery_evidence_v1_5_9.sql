-- GAIA Driver v1.5.9 — server-enforced journey gates and private delivery evidence.
UPDATE storage.buckets SET public = false WHERE id IN ('delivery-photos','expense-receipts');
DROP POLICY IF EXISTS "Drivers can upload delivery photos" ON storage.objects;
DROP POLICY IF EXISTS "Public read delivery photos" ON storage.objects;
DROP POLICY IF EXISTS "Allow receipt uploads" ON storage.objects;
DROP POLICY IF EXISTS "Allow public receipt reads" ON storage.objects;
DROP POLICY IF EXISTS gaia_driver_upload_own_delivery_evidence ON storage.objects;
DROP POLICY IF EXISTS gaia_driver_read_delivery_evidence ON storage.objects;
DROP POLICY IF EXISTS gaia_driver_upload_own_expense_evidence ON storage.objects;
DROP POLICY IF EXISTS gaia_driver_read_own_expense_evidence ON storage.objects;
CREATE POLICY gaia_driver_upload_own_delivery_evidence ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id='delivery-photos' AND (storage.foldername(name))[1]=(SELECT auth.uid())::text);
CREATE POLICY gaia_driver_read_delivery_evidence ON storage.objects FOR SELECT TO authenticated
USING (bucket_id='delivery-photos' AND (
  (storage.foldername(name))[1]=(SELECT auth.uid())::text
  OR EXISTS (SELECT 1 FROM public.batch_movements m
    WHERE (m.pod_url=storage.objects.name OR m.arrival_evidence_url=storage.objects.name)
      AND (m.driver_id=(SELECT auth.uid()) OR m.assigned_receiver_id=(SELECT auth.uid()) OR public.is_admin()))
));
CREATE POLICY gaia_driver_upload_own_expense_evidence ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id='expense-receipts' AND (storage.foldername(name))[1]=(SELECT auth.uid())::text);
CREATE POLICY gaia_driver_read_own_expense_evidence ON storage.objects FOR SELECT TO authenticated
USING (bucket_id='expense-receipts' AND ((storage.foldername(name))[1]=(SELECT auth.uid())::text OR public.is_admin()));

CREATE OR REPLACE FUNCTION public.start_trip(p_movement_id uuid)
RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE v_m public.batch_movements%ROWTYPE; v_wc public.warehouse_companies%ROWTYPE; v_wu public.warehouse_units%ROWTYPE;
BEGIN
 IF (SELECT auth.uid()) IS NULL THEN RAISE EXCEPTION 'authentication required' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended((SELECT auth.uid())::text,0));
 SELECT * INTO v_m FROM public.batch_movements WHERE id=p_movement_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'movement not found'; END IF;
 IF v_m.driver_id IS DISTINCT FROM (SELECT auth.uid()) THEN RAISE EXCEPTION 'not the assigned driver' USING ERRCODE='42501'; END IF;
 IF v_m.status<>'assigned' THEN RAISE EXCEPTION 'movement is not awaiting departure'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.driver_shifts s WHERE s.driver_id=(SELECT auth.uid()) AND s.ended_at IS NULL) THEN
   RAISE EXCEPTION 'an active driver shift is required before departure';
 END IF;
 IF NOT public.driver_due_diligence_dispatch_eligible((SELECT auth.uid())) THEN RAISE EXCEPTION 'driver due diligence is no longer valid'; END IF;
 IF v_m.warehouse_company_id IS NULL OR v_m.warehouse_unit_id IS NULL OR v_m.assigned_receiver_id IS NULL THEN
   RAISE EXCEPTION 'warehouse destination must be assigned before departure';
 END IF;
 SELECT * INTO v_wc FROM public.warehouse_companies WHERE id=v_m.warehouse_company_id FOR SHARE;
 SELECT * INTO v_wu FROM public.warehouse_units WHERE id=v_m.warehouse_unit_id FOR SHARE;
 IF v_wc.id IS NULL OR v_wu.id IS NULL OR v_wu.company_id IS DISTINCT FROM v_wc.id THEN RAISE EXCEPTION 'assigned warehouse destination is invalid'; END IF;
 IF v_wc.verification_status<>'verified' OR v_wc.verified_at IS NULL OR v_wu.status IS DISTINCT FROM 'active'
   OR NOT EXISTS (SELECT 1 FROM public.gaia_supply_chain_partners sp WHERE sp.id=v_wc.supply_chain_partner_id
     AND sp.user_id=v_wc.owner_id AND sp.partner_type='warehouse_operator' AND sp.verification_status='verified') THEN
   RAISE EXCEPTION 'warehouse verification or unit activation is no longer valid';
 END IF;
 IF v_m.assigned_receiver_id IS DISTINCT FROM v_wc.owner_id AND NOT EXISTS (
   SELECT 1 FROM public.gaia_warehouse_receiver_memberships rm WHERE rm.warehouse_company_id=v_wc.id
     AND rm.user_id=v_m.assigned_receiver_id AND rm.is_active) THEN
   RAISE EXCEPTION 'assigned warehouse receiver membership is no longer active';
 END IF;
 UPDATE public.batch_movements SET status='in_transit',dispatched_at=now() WHERE id=v_m.id;
 RETURN json_build_object('ok',true,'movement_id',v_m.id,'status','in_transit');
END;
$function$;

CREATE OR REPLACE FUNCTION public.accept_dispatch_offer(p_offer_id uuid)
RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE v_offer public.dispatch_offers%ROWTYPE; v_mv public.batch_movements%ROWTYPE; v_batch public.batches%ROWTYPE;
BEGIN
 IF (SELECT auth.uid()) IS NULL THEN RAISE EXCEPTION 'authentication required' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended((SELECT auth.uid())::text,0));
 IF NOT EXISTS (SELECT 1 FROM public.driver_shifts s WHERE s.driver_id=(SELECT auth.uid()) AND s.ended_at IS NULL) THEN
   RAISE EXCEPTION 'an active driver shift is required to accept dispatch';
 END IF;
 IF NOT public.driver_due_diligence_dispatch_eligible((SELECT auth.uid())) THEN RAISE EXCEPTION 'driver due diligence is not currently valid'; END IF;
 IF EXISTS (SELECT 1 FROM public.batch_movements bm WHERE bm.driver_id=(SELECT auth.uid())
   AND bm.status IN ('assigned','in_transit')
   AND bm.id<>(SELECT movement_id FROM public.dispatch_offers WHERE id=p_offer_id)) THEN
   RAISE EXCEPTION 'driver already has an active movement';
 END IF;
 SELECT * INTO v_offer FROM public.dispatch_offers WHERE id=p_offer_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'offer not found'; END IF;
 IF v_offer.driver_id IS DISTINCT FROM (SELECT auth.uid()) THEN RAISE EXCEPTION 'not your offer' USING ERRCODE='42501'; END IF;
 IF v_offer.status<>'pending' THEN RAISE EXCEPTION 'offer no longer available'; END IF;
 IF v_offer.expires_at<=now() THEN
   UPDATE public.dispatch_offers SET status='expired',responded_at=now() WHERE id=p_offer_id;
   RAISE EXCEPTION 'offer expired';
 END IF;
 SELECT * INTO v_mv FROM public.batch_movements WHERE id=v_offer.movement_id FOR UPDATE;
 IF NOT FOUND OR v_mv.status NOT IN ('open','pending','offered') THEN RAISE EXCEPTION 'movement no longer available'; END IF;
 IF v_mv.driver_id IS NOT NULL AND v_mv.driver_id<>(SELECT auth.uid()) THEN RAISE EXCEPTION 'movement already assigned'; END IF;
 UPDATE public.batch_movements SET driver_id=(SELECT auth.uid()),status='assigned',dispatched_at=NULL WHERE id=v_mv.id;
 UPDATE public.dispatch_offers SET status='accepted',responded_at=now() WHERE id=p_offer_id;
 UPDATE public.dispatch_offers SET status='rejected',responded_at=now()
   WHERE movement_id=v_mv.id AND id<>p_offer_id AND status='pending';
 SELECT * INTO v_batch FROM public.batches WHERE id=v_mv.batch_id;
 IF v_batch.farmer_id IS NOT NULL THEN
   PERFORM public.send_notification(v_batch.farmer_id,'driver_assigned','Driver assigned to your batch',
     'A driver has accepted the delivery for '||v_batch.batch_code||' ('||v_batch.crop_name||').',
     jsonb_build_object('kind','batch','batch_id',v_batch.id,'movement_id',v_mv.id,'route','/trace-batch?id='||v_batch.batch_code),
     'driver_assigned_'||v_mv.id);
 END IF;
 RETURN json_build_object('ok',true,'movement_id',v_mv.id,'status','assigned');
END;
$function$;

CREATE OR REPLACE FUNCTION public.deliver_trip(p_movement_id uuid,p_weight numeric,p_loss_reason text,p_pod_url text)
RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE v_m public.batch_movements%ROWTYPE;
BEGIN
 IF (SELECT auth.uid()) IS NULL THEN RAISE EXCEPTION 'authentication required' USING ERRCODE='42501'; END IF;
 SELECT * INTO v_m FROM public.batch_movements WHERE id=p_movement_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'movement not found'; END IF;
 IF v_m.driver_id IS DISTINCT FROM (SELECT auth.uid()) THEN RAISE EXCEPTION 'not the assigned driver' USING ERRCODE='42501'; END IF;
 IF v_m.status<>'in_transit' THEN RAISE EXCEPTION 'movement is not in transit'; END IF;
 IF v_m.warehouse_company_id IS NULL OR v_m.warehouse_unit_id IS NULL OR v_m.assigned_receiver_id IS NULL THEN RAISE EXCEPTION 'warehouse assignment missing'; END IF;
 IF p_weight IS NULL OR p_weight<=0 OR p_weight>v_m.quantity_kg THEN RAISE EXCEPTION 'delivery weight must be positive and cannot exceed dispatched quantity'; END IF;
 IF p_weight<v_m.quantity_kg AND length(trim(coalesce(p_loss_reason,'')))<10 THEN
   RAISE EXCEPTION 'loss reason must contain at least 10 characters when delivered weight is below dispatched quantity';
 END IF;
 IF p_pod_url IS NULL OR length(trim(p_pod_url))<8
   OR left(p_pod_url,length((SELECT auth.uid())::text||'/'))<>(SELECT auth.uid())::text||'/'
   OR position('..' in p_pod_url)>0 THEN
   RAISE EXCEPTION 'proof-of-delivery must reference an object in the authenticated driver folder';
 END IF;
 IF NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id='delivery-photos' AND o.name=p_pod_url) THEN
   RAISE EXCEPTION 'proof-of-delivery object was not found in private delivery storage';
 END IF;
 UPDATE public.batch_movements SET status='delivered',loss_kg=greatest(v_m.quantity_kg-p_weight,0),
   loss_reason=nullif(trim(coalesce(p_loss_reason,'')),''),pod_url=trim(p_pod_url) WHERE id=v_m.id;
 RETURN json_build_object('ok',true,'movement_id',v_m.id,'status','delivered');
END;
$function$;
REVOKE ALL ON FUNCTION public.accept_dispatch_offer(uuid) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.start_trip(uuid) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.deliver_trip(uuid,numeric,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.accept_dispatch_offer(uuid) TO authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.start_trip(uuid) TO authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.deliver_trip(uuid,numeric,text,text) TO authenticated,service_role;
DO $$
BEGIN
 IF EXISTS (SELECT 1 FROM storage.buckets WHERE id='delivery-photos' AND public) THEN RAISE EXCEPTION 'delivery-photos bucket must be private'; END IF;
 IF EXISTS (SELECT 1 FROM storage.buckets WHERE id='expense-receipts' AND public) THEN RAISE EXCEPTION 'expense-receipts bucket must be private'; END IF;
 IF has_function_privilege('anon','public.accept_dispatch_offer(uuid)','execute')
   OR has_function_privilege('anon','public.start_trip(uuid)','execute')
   OR has_function_privilege('anon','public.deliver_trip(uuid,numeric,text,text)','execute') THEN RAISE EXCEPTION 'anonymous driver RPC access remains'; END IF;
END $$;
