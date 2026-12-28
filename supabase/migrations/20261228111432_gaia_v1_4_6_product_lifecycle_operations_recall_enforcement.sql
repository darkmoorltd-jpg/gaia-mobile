-- GAIA v1.4.6 Product Lifecycle Operations & Recall Enforcement
ALTER TABLE public.gaia_consumer_product_units
 ADD COLUMN IF NOT EXISTS retailer_partner_id uuid REFERENCES public.gaia_supply_chain_partners(id) ON DELETE RESTRICT,
 ADD COLUMN IF NOT EXISTS retailer_received_at timestamptz;
ALTER TABLE public.gaia_consumer_product_units DROP CONSTRAINT IF EXISTS gaia_consumer_product_units_status_check;
ALTER TABLE public.gaia_consumer_product_units ADD CONSTRAINT gaia_consumer_product_units_status_check
 CHECK(status=ANY(ARRAY['packed','in_market','retailer_received','sold','recalled','expired','destroyed']));
ALTER TABLE public.gaia_batch_participants DROP CONSTRAINT IF EXISTS gaia_batch_participants_access_role_check;
ALTER TABLE public.gaia_batch_participants ADD CONSTRAINT gaia_batch_participants_access_role_check
 CHECK(access_role=ANY(ARRAY['viewer','operator','custodian','retailer']));
ALTER TABLE public.gaia_consumer_unit_lifecycle_audit
 ADD COLUMN IF NOT EXISTS action text NOT NULL DEFAULT 'lifecycle_status_changed',
 ADD COLUMN IF NOT EXISTS actor_partner_id uuid REFERENCES public.gaia_supply_chain_partners(id) ON DELETE RESTRICT,
 ADD COLUMN IF NOT EXISTS reason text,
 ADD COLUMN IF NOT EXISTS evidence_reference text,
 ADD COLUMN IF NOT EXISTS idempotency_key text,
 ADD COLUMN IF NOT EXISTS previous_retailer_partner_id uuid,
 ADD COLUMN IF NOT EXISTS new_retailer_partner_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS gaia_consumer_lifecycle_idempotency_uidx
 ON public.gaia_consumer_unit_lifecycle_audit(product_unit_id,idempotency_key) WHERE idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.gaia_product_recall_cases(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),batch_id uuid NOT NULL REFERENCES public.batches(id) ON DELETE RESTRICT,
 recall_code text NOT NULL UNIQUE,idempotency_key text NOT NULL UNIQUE,reason text NOT NULL,evidence_reference text NOT NULL,
 initiated_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,affected_units integer NOT NULL CHECK(affected_units>0),
 created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.gaia_product_recall_cases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gaia_product_recall_cases FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON public.gaia_product_recall_cases TO service_role;
CREATE OR REPLACE FUNCTION public.gaia_guard_product_recall_immutable()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN RAISE EXCEPTION 'Product recall records are immutable'; END; $$;
REVOKE ALL ON FUNCTION public.gaia_guard_product_recall_immutable() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER gaia_product_recall_immutable BEFORE UPDATE OR DELETE ON public.gaia_product_recall_cases
 FOR EACH ROW EXECUTE FUNCTION public.gaia_guard_product_recall_immutable();

CREATE OR REPLACE FUNCTION public.gaia_guard_consumer_unit_identity()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_partner text:=current_setting('gaia.lifecycle_actor_partner_id',true);
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Serialized product units cannot be deleted; use a lifecycle status'; END IF;
 IF ROW(NEW.id,NEW.batch_id,NEW.product_name,NEW.sku,NEW.unit_code,NEW.public_token,NEW.quantity,NEW.unit_of_measure,NEW.packed_at,NEW.net_weight_kg,NEW.packaged_by_partner_id,NEW.packaging_idempotency_key,NEW.created_at)
 IS DISTINCT FROM ROW(OLD.id,OLD.batch_id,OLD.product_name,OLD.sku,OLD.unit_code,OLD.public_token,OLD.quantity,OLD.unit_of_measure,OLD.packed_at,OLD.net_weight_kg,OLD.packaged_by_partner_id,OLD.packaging_idempotency_key,OLD.created_at)
 THEN RAISE EXCEPTION 'Serialized product identity and origin are immutable'; END IF;
 IF NEW.sold_at IS DISTINCT FROM OLD.sold_at AND
   (OLD.sold_at IS NOT NULL OR NEW.status<>'sold' OR NEW.sold_at IS NULL OR OLD.status<>'retailer_received')
 THEN RAISE EXCEPTION 'sold_at can only be assigned once during the retailer sale transition'; END IF;
 IF NEW.retailer_received_at IS DISTINCT FROM OLD.retailer_received_at AND
   (OLD.retailer_received_at IS NOT NULL OR NEW.status<>'retailer_received' OR NEW.retailer_received_at IS NULL OR OLD.status<>'in_market')
 THEN RAISE EXCEPTION 'Retailer receipt timestamp can only be assigned once during retailer receipt'; END IF;
 IF NEW.retailer_partner_id IS DISTINCT FROM OLD.retailer_partner_id AND
   (OLD.retailer_partner_id IS NOT NULL OR NEW.status<>'retailer_received' OR v_partner IS NULL OR NEW.retailer_partner_id::text<>v_partner)
 THEN RAISE EXCEPTION 'Retailer assignment must be established by the authenticated retailer receipt operation'; END IF;
 IF NEW.status IS DISTINCT FROM OLD.status AND NOT(
  (OLD.status='packed' AND NEW.status IN('in_market','recalled','expired','destroyed')) OR
  (OLD.status='in_market' AND NEW.status IN('retailer_received','recalled','expired','destroyed')) OR
  (OLD.status='retailer_received' AND NEW.status IN('sold','recalled','expired','destroyed')) OR
  (OLD.status='sold' AND NEW.status='recalled'))
 THEN RAISE EXCEPTION 'Invalid consumer product lifecycle transition: % -> %',OLD.status,NEW.status; END IF;
 RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION public.gaia_audit_consumer_unit_lifecycle()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a text:=COALESCE(NULLIF(current_setting('gaia.lifecycle_action',true),''),'lifecycle_status_changed');
 r text:=NULLIF(current_setting('gaia.lifecycle_reason',true),'');
 e text:=NULLIF(current_setting('gaia.lifecycle_evidence',true),'');
 p text:=NULLIF(current_setting('gaia.lifecycle_actor_partner_id',true),'');
 k text:=NULLIF(current_setting('gaia.lifecycle_idempotency_key',true),'');
BEGIN
 IF NEW.status IS DISTINCT FROM OLD.status OR NEW.retailer_name IS DISTINCT FROM OLD.retailer_name OR
 NEW.sold_at IS DISTINCT FROM OLD.sold_at OR NEW.retailer_partner_id IS DISTINCT FROM OLD.retailer_partner_id OR
 NEW.retailer_received_at IS DISTINCT FROM OLD.retailer_received_at THEN
 INSERT INTO public.gaia_consumer_unit_lifecycle_audit(product_unit_id,previous_status,new_status,previous_retailer_name,new_retailer_name,
 previous_sold_at,new_sold_at,actor_id,snapshot,action,actor_partner_id,reason,evidence_reference,idempotency_key,
 previous_retailer_partner_id,new_retailer_partner_id)
 VALUES(NEW.id,OLD.status,NEW.status,OLD.retailer_name,NEW.retailer_name,OLD.sold_at,NEW.sold_at,auth.uid(),
 jsonb_build_object('unit_code',NEW.unit_code,'batch_id',NEW.batch_id,'previous_retailer_received_at',OLD.retailer_received_at,
 'new_retailer_received_at',NEW.retailer_received_at),a,CASE WHEN p IS NULL THEN NULL ELSE p::uuid END,r,e,k,
 OLD.retailer_partner_id,NEW.retailer_partner_id);
 END IF; RETURN NEW;
END; $$;
REVOKE INSERT,UPDATE,DELETE,TRUNCATE ON public.gaia_consumer_product_units FROM anon,authenticated;
REVOKE INSERT,UPDATE,DELETE,TRUNCATE ON public.gaia_consumer_unit_lifecycle_audit FROM anon,authenticated;

CREATE OR REPLACE FUNCTION gaia_private.gaia_processor_release_product_unit(p_product_unit_id uuid,p_evidence_reference text,p_idempotency_key text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a uuid:=auth.uid(); p public.gaia_supply_chain_partners%ROWTYPE; u public.gaia_consumer_product_units%ROWTYPE; old public.gaia_consumer_unit_lifecycle_audit%ROWTYPE;
BEGIN
 IF a IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
 IF length(trim(coalesce(p_evidence_reference,'')))<8 OR length(trim(coalesce(p_idempotency_key,'')))<16 THEN RAISE EXCEPTION 'Evidence reference and idempotency key are required'; END IF;
 SELECT * INTO p FROM public.gaia_supply_chain_partners WHERE user_id=a AND partner_type='processor' AND verification_status='verified' AND verified_at IS NOT NULL ORDER BY verified_at DESC NULLS LAST LIMIT 1;
 IF NOT FOUND THEN RAISE EXCEPTION 'Verified processor partner profile required'; END IF;
 SELECT * INTO u FROM public.gaia_consumer_product_units WHERE id=p_product_unit_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Product unit not found'; END IF;
 SELECT * INTO old FROM public.gaia_consumer_unit_lifecycle_audit WHERE product_unit_id=p_product_unit_id AND idempotency_key=p_idempotency_key;
 IF FOUND THEN IF old.action<>'processor_released_to_market' OR old.actor_id IS DISTINCT FROM a OR old.evidence_reference IS DISTINCT FROM trim(p_evidence_reference) THEN RAISE EXCEPTION 'Lifecycle idempotency key reused with a different operation'; END IF; RETURN jsonb_build_object('ok',true,'idempotent',true,'product_unit_id',p_product_unit_id,'status',u.status); END IF;
 IF u.packaged_by_partner_id IS DISTINCT FROM p.id THEN RAISE EXCEPTION 'Only the originating processor can release this product'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.gaia_batch_participants bp WHERE bp.batch_id=u.batch_id AND bp.partner_id=p.id AND bp.access_role IN('operator','custodian') AND bp.revoked_at IS NULL) THEN RAISE EXCEPTION 'Active processor batch authorization required'; END IF;
 IF u.status<>'packed' THEN RAISE EXCEPTION 'Only packed product units can be released'; END IF;
 PERFORM set_config('gaia.lifecycle_action','processor_released_to_market',true); PERFORM set_config('gaia.lifecycle_reason','Processor release to market',true);
 PERFORM set_config('gaia.lifecycle_evidence',trim(p_evidence_reference),true); PERFORM set_config('gaia.lifecycle_actor_partner_id',p.id::text,true);
 PERFORM set_config('gaia.lifecycle_idempotency_key',trim(p_idempotency_key),true);
 UPDATE public.gaia_consumer_product_units SET status='in_market' WHERE id=p_product_unit_id;
 RETURN jsonb_build_object('ok',true,'idempotent',false,'product_unit_id',p_product_unit_id,'status','in_market');
END; $$;

CREATE OR REPLACE FUNCTION gaia_private.gaia_farmer_grant_retailer_access(p_batch_id uuid,p_partner_id uuid,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a uuid:=auth.uid(); b public.batches%ROWTYPE; p public.gaia_supply_chain_partners%ROWTYPE; bp public.gaia_batch_participants%ROWTYPE; act text;
BEGIN
 IF a IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
 IF length(trim(coalesce(p_reason,'')))<10 THEN RAISE EXCEPTION 'Reason must contain at least 10 characters'; END IF;
 SELECT * INTO b FROM public.batches WHERE id=p_batch_id FOR UPDATE;
 IF NOT FOUND OR b.farmer_id IS DISTINCT FROM a THEN RAISE EXCEPTION 'Only the batch-owning farmer can authorize a retailer'; END IF;
 IF b.status<>'active' THEN RAISE EXCEPTION 'Only active batches can be shared'; END IF;
 SELECT * INTO p FROM public.gaia_supply_chain_partners WHERE id=p_partner_id AND partner_type='retailer' AND verification_status='verified' AND verified_at IS NOT NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Verified retailer partner required'; END IF;
 SELECT * INTO bp FROM public.gaia_batch_participants WHERE batch_id=p_batch_id AND partner_id=p_partner_id FOR UPDATE;
 IF FOUND THEN
  IF bp.revoked_at IS NULL THEN RAISE EXCEPTION 'Retailer already has active access'; END IF;
  UPDATE public.gaia_batch_participants SET access_role='retailer',granted_by=a,granted_at=now(),revoked_at=NULL,purpose=trim(p_reason) WHERE id=bp.id RETURNING * INTO bp; act:='regranted';
 ELSE
  INSERT INTO public.gaia_batch_participants(batch_id,partner_id,access_role,granted_by,purpose) VALUES(p_batch_id,p_partner_id,'retailer',a,trim(p_reason)) RETURNING * INTO bp; act:='granted';
 END IF;
 INSERT INTO public.gaia_batch_access_audit(batch_id,participant_id,partner_id,actor_id,action,access_role,reason,snapshot)
 VALUES(p_batch_id,bp.id,p_partner_id,a,act,'retailer',trim(p_reason),jsonb_build_object('batch_code',b.batch_code,'retailer_name',p.legal_name));
 RETURN jsonb_build_object('ok',true,'participant_id',bp.id,'action',act);
END; $$;

CREATE OR REPLACE FUNCTION gaia_private.gaia_retailer_receive_product_unit(p_product_unit_id uuid,p_evidence_reference text,p_idempotency_key text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a uuid:=auth.uid(); p public.gaia_supply_chain_partners%ROWTYPE; u public.gaia_consumer_product_units%ROWTYPE; old public.gaia_consumer_unit_lifecycle_audit%ROWTYPE;
BEGIN
 IF a IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
 IF length(trim(coalesce(p_evidence_reference,'')))<8 OR length(trim(coalesce(p_idempotency_key,'')))<16 THEN RAISE EXCEPTION 'Receipt evidence and idempotency key are required'; END IF;
 SELECT * INTO p FROM public.gaia_supply_chain_partners WHERE user_id=a AND partner_type='retailer' AND verification_status='verified' AND verified_at IS NOT NULL ORDER BY verified_at DESC NULLS LAST LIMIT 1;
 IF NOT FOUND THEN RAISE EXCEPTION 'Verified retailer partner profile required'; END IF;
 SELECT * INTO u FROM public.gaia_consumer_product_units WHERE id=p_product_unit_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Product unit not found'; END IF;
 SELECT * INTO old FROM public.gaia_consumer_unit_lifecycle_audit WHERE product_unit_id=p_product_unit_id AND idempotency_key=p_idempotency_key;
 IF FOUND THEN IF old.action<>'retailer_received_product' OR old.actor_id IS DISTINCT FROM a OR old.evidence_reference IS DISTINCT FROM trim(p_evidence_reference) THEN RAISE EXCEPTION 'Lifecycle idempotency key reused with a different operation'; END IF; RETURN jsonb_build_object('ok',true,'idempotent',true,'product_unit_id',p_product_unit_id,'status',u.status); END IF;
 IF NOT EXISTS(SELECT 1 FROM public.gaia_batch_participants bp WHERE bp.batch_id=u.batch_id AND bp.partner_id=p.id AND bp.access_role='retailer' AND bp.revoked_at IS NULL) THEN RAISE EXCEPTION 'Farmer-authorized active retailer access required'; END IF;
 IF u.status<>'in_market' THEN RAISE EXCEPTION 'Only products released to market can be received'; END IF;
 PERFORM set_config('gaia.lifecycle_action','retailer_received_product',true); PERFORM set_config('gaia.lifecycle_reason','Retailer receipt',true);
 PERFORM set_config('gaia.lifecycle_evidence',trim(p_evidence_reference),true); PERFORM set_config('gaia.lifecycle_actor_partner_id',p.id::text,true);
 PERFORM set_config('gaia.lifecycle_idempotency_key',trim(p_idempotency_key),true);
 UPDATE public.gaia_consumer_product_units SET status='retailer_received',retailer_partner_id=p.id,retailer_name=p.legal_name,retailer_received_at=now() WHERE id=p_product_unit_id;
 RETURN jsonb_build_object('ok',true,'idempotent',false,'product_unit_id',p_product_unit_id,'status','retailer_received');
END; $$;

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
 IF FOUND THEN IF old.action<>'retailer_recorded_sale' OR old.actor_id IS DISTINCT FROM a OR old.evidence_reference IS DISTINCT FROM trim(p_evidence_reference) THEN RAISE EXCEPTION 'Lifecycle idempotency key reused with a different operation'; END IF; RETURN jsonb_build_object('ok',true,'idempotent',true,'product_unit_id',p_product_unit_id,'status',u.status); END IF;
 IF u.retailer_partner_id IS DISTINCT FROM p.id THEN RAISE EXCEPTION 'Only the receiving retailer can record this sale'; END IF;
 IF u.status<>'retailer_received' THEN RAISE EXCEPTION 'Product must be received by this retailer before sale'; END IF;
 PERFORM set_config('gaia.lifecycle_action','retailer_recorded_sale',true); PERFORM set_config('gaia.lifecycle_reason','Retailer sale recorded',true);
 PERFORM set_config('gaia.lifecycle_evidence',trim(p_evidence_reference),true); PERFORM set_config('gaia.lifecycle_actor_partner_id',p.id::text,true);
 PERFORM set_config('gaia.lifecycle_idempotency_key',trim(p_idempotency_key),true);
 UPDATE public.gaia_consumer_product_units SET status='sold',sold_at=now() WHERE id=p_product_unit_id;
 RETURN jsonb_build_object('ok',true,'idempotent',false,'product_unit_id',p_product_unit_id,'status','sold');
END; $$;

CREATE OR REPLACE FUNCTION gaia_private.gaia_admin_recall_batch(p_batch_id uuid,p_reason text,p_evidence_reference text,p_idempotency_key text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a uuid:=auth.uid(); b public.batches%ROWTYPE; r public.gaia_product_recall_cases%ROWTYPE; n integer; code text;
BEGIN
 IF a IS NULL OR NOT public.is_admin() THEN RAISE EXCEPTION 'Ministry/admin authorization required'; END IF;
 IF length(trim(coalesce(p_reason,'')))<20 OR length(trim(coalesce(p_evidence_reference,'')))<8 OR length(trim(coalesce(p_idempotency_key,'')))<16 THEN RAISE EXCEPTION 'Recall reason, evidence reference and idempotency key are mandatory'; END IF;
 SELECT * INTO b FROM public.batches WHERE id=p_batch_id FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'Source batch not found'; END IF;
 SELECT * INTO r FROM public.gaia_product_recall_cases WHERE idempotency_key=trim(p_idempotency_key);
 IF FOUND THEN IF r.batch_id IS DISTINCT FROM p_batch_id OR r.reason IS DISTINCT FROM trim(p_reason) OR r.evidence_reference IS DISTINCT FROM trim(p_evidence_reference) THEN RAISE EXCEPTION 'Recall idempotency key reused with different payload'; END IF; RETURN jsonb_build_object('ok',true,'idempotent',true,'recall_code',r.recall_code,'affected_units',r.affected_units); END IF;
 SELECT count(*) INTO n FROM public.gaia_consumer_product_units WHERE batch_id=p_batch_id AND status NOT IN('recalled','expired','destroyed');
 IF n=0 THEN RAISE EXCEPTION 'No recall-eligible product units exist for this batch'; END IF;
 code:='GAIA-RCL-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
 INSERT INTO public.gaia_product_recall_cases(batch_id,recall_code,idempotency_key,reason,evidence_reference,initiated_by,affected_units)
 VALUES(p_batch_id,code,trim(p_idempotency_key),trim(p_reason),trim(p_evidence_reference),a,n) RETURNING * INTO r;
 PERFORM set_config('gaia.lifecycle_action','batch_recall_enforced',true); PERFORM set_config('gaia.lifecycle_reason',trim(p_reason),true);
 PERFORM set_config('gaia.lifecycle_evidence',trim(p_evidence_reference),true); PERFORM set_config('gaia.lifecycle_actor_partner_id','',true);
 PERFORM set_config('gaia.lifecycle_idempotency_key','',true);
 UPDATE public.gaia_consumer_product_units SET status='recalled' WHERE batch_id=p_batch_id AND status NOT IN('recalled','expired','destroyed');
 RETURN jsonb_build_object('ok',true,'idempotent',false,'recall_code',r.recall_code,'affected_units',n);
END; $$;

CREATE OR REPLACE FUNCTION public.gaia_processor_release_product_unit(p_product_unit_id uuid,p_evidence_reference text,p_idempotency_key text)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT gaia_private.gaia_processor_release_product_unit(p_product_unit_id,p_evidence_reference,p_idempotency_key) $$;
CREATE OR REPLACE FUNCTION public.gaia_farmer_grant_retailer_access(p_batch_id uuid,p_partner_id uuid,p_reason text)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT gaia_private.gaia_farmer_grant_retailer_access(p_batch_id,p_partner_id,p_reason) $$;
CREATE OR REPLACE FUNCTION public.gaia_retailer_receive_product_unit(p_product_unit_id uuid,p_evidence_reference text,p_idempotency_key text)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT gaia_private.gaia_retailer_receive_product_unit(p_product_unit_id,p_evidence_reference,p_idempotency_key) $$;
CREATE OR REPLACE FUNCTION public.gaia_retailer_record_product_sale(p_product_unit_id uuid,p_evidence_reference text,p_idempotency_key text)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT gaia_private.gaia_retailer_record_product_sale(p_product_unit_id,p_evidence_reference,p_idempotency_key) $$;
CREATE OR REPLACE FUNCTION public.gaia_admin_recall_batch(p_batch_id uuid,p_reason text,p_evidence_reference text,p_idempotency_key text)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT gaia_private.gaia_admin_recall_batch(p_batch_id,p_reason,p_evidence_reference,p_idempotency_key) $$;

REVOKE ALL ON FUNCTION gaia_private.gaia_processor_release_product_unit(uuid,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION gaia_private.gaia_farmer_grant_retailer_access(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION gaia_private.gaia_retailer_receive_product_unit(uuid,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION gaia_private.gaia_retailer_record_product_sale(uuid,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION gaia_private.gaia_admin_recall_batch(uuid,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT USAGE ON SCHEMA gaia_private TO authenticated;
GRANT EXECUTE ON FUNCTION gaia_private.gaia_processor_release_product_unit(uuid,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION gaia_private.gaia_farmer_grant_retailer_access(uuid,uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION gaia_private.gaia_retailer_receive_product_unit(uuid,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION gaia_private.gaia_retailer_record_product_sale(uuid,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION gaia_private.gaia_admin_recall_batch(uuid,text,text,text) TO authenticated;
REVOKE ALL ON FUNCTION public.gaia_processor_release_product_unit(uuid,text,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.gaia_farmer_grant_retailer_access(uuid,uuid,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.gaia_retailer_receive_product_unit(uuid,text,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.gaia_retailer_record_product_sale(uuid,text,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.gaia_admin_recall_batch(uuid,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.gaia_processor_release_product_unit(uuid,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.gaia_farmer_grant_retailer_access(uuid,uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.gaia_retailer_receive_product_unit(uuid,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.gaia_retailer_record_product_sale(uuid,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.gaia_admin_recall_batch(uuid,text,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.gaia_public_consumer_trace(p_public_token uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE out jsonb;
BEGIN
 IF p_public_token IS NULL THEN RETURN jsonb_build_object('ok',false,'error','invalid_token'); END IF;
 SELECT jsonb_build_object('ok',true,
 'product',jsonb_build_object('product_name',u.product_name,'sku',u.sku,'unit_code',u.unit_code,'quantity',u.quantity,
 'unit_of_measure',u.unit_of_measure,'net_weight_kg',u.net_weight_kg,'status',u.status,'packed_at',u.packed_at,
 'retailer_name',u.retailer_name,'retailer_received_at',u.retailer_received_at,'sold_at',u.sold_at),
 'source',jsonb_build_object('batch_code',b.batch_code,'crop_name',b.crop_name,'harvest_date',b.harvest_date,
 'quality_grade',b.quality_grade,'farm_boundary_approved',EXISTS(SELECT 1 FROM public.farmer_farms f WHERE f.id=b.source_farm_id AND f.boundary_status='approved' AND f.polygon_area_hectares>0)),
 'events',COALESCE((SELECT jsonb_agg(jsonb_build_object('event_type',e.event_type,'occurred_at',e.occurred_at,'quantity_kg',e.quantity_kg,
 'location',CASE WHEN l.id IS NULL THEN NULL ELSE jsonb_build_object('name',l.name,'state',l.state,'lga',l.lga) END) ORDER BY e.occurred_at,e.id)
 FROM public.gaia_supply_chain_events e LEFT JOIN public.gaia_supply_chain_locations l ON l.id=e.location_id WHERE e.batch_id=b.id AND e.public_visible=true),'[]'::jsonb),
 'lifecycle',COALESCE((SELECT jsonb_agg(jsonb_build_object('status',a.new_status,'action',a.action,'occurred_at',a.changed_at,'reason',a.reason)
 ORDER BY a.changed_at,a.id) FROM public.gaia_consumer_unit_lifecycle_audit a WHERE a.product_unit_id=u.id),'[]'::jsonb),
 'recall',(SELECT jsonb_build_object('recall_code',r.recall_code,'reason',r.reason,'issued_at',r.created_at) FROM public.gaia_product_recall_cases r WHERE r.batch_id=b.id ORDER BY r.created_at DESC LIMIT 1),
 'notice','A QR lookup displays selected traceability records. It is not, by itself, proof of authenticity or regulatory certification')
 INTO out FROM public.gaia_consumer_product_units u JOIN public.batches b ON b.id=u.batch_id
 WHERE u.public_token=p_public_token AND u.status IN('packed','in_market','retailer_received','sold','recalled','expired','destroyed') LIMIT 1;
 RETURN COALESCE(out,jsonb_build_object('ok',false,'error','not_found'));
END; $$;
REVOKE ALL ON FUNCTION public.gaia_public_consumer_trace(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.gaia_public_consumer_trace(uuid) TO anon,authenticated;
