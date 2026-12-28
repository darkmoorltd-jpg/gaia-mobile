-- Private evidence objects are mandatory for every lifecycle status transition.
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES('gaia-product-lifecycle-evidence','gaia-product-lifecycle-evidence',false,10485760,ARRAY['image/jpeg','image/png','image/webp'])
ON CONFLICT(id) DO UPDATE SET public=false,file_size_limit=10485760,allowed_mime_types=EXCLUDED.allowed_mime_types;
DROP POLICY IF EXISTS gaia_product_lifecycle_evidence_upload ON storage.objects;
CREATE POLICY gaia_product_lifecycle_evidence_upload ON storage.objects FOR INSERT TO authenticated
WITH CHECK(bucket_id='gaia-product-lifecycle-evidence' AND (storage.foldername(name))[1]=(select auth.uid())::text);
DROP POLICY IF EXISTS gaia_product_lifecycle_evidence_read ON storage.objects;
CREATE POLICY gaia_product_lifecycle_evidence_read ON storage.objects FOR SELECT TO authenticated
USING(bucket_id='gaia-product-lifecycle-evidence' AND (owner_id=(select auth.uid())::text OR (select public.is_admin())));
CREATE OR REPLACE FUNCTION public.gaia_guard_consumer_unit_identity()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_partner text:=current_setting('gaia.lifecycle_actor_partner_id',true);
        v_evidence text:=NULLIF(current_setting('gaia.lifecycle_evidence',true),'');
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Serialized product units cannot be deleted; use a lifecycle status'; END IF;
 IF ROW(NEW.id,NEW.batch_id,NEW.product_name,NEW.sku,NEW.unit_code,NEW.public_token,NEW.quantity,NEW.unit_of_measure,NEW.packed_at,NEW.net_weight_kg,NEW.packaged_by_partner_id,NEW.packaging_idempotency_key,NEW.created_at)
 IS DISTINCT FROM ROW(OLD.id,OLD.batch_id,OLD.product_name,OLD.sku,OLD.unit_code,OLD.public_token,OLD.quantity,OLD.unit_of_measure,OLD.packed_at,OLD.net_weight_kg,OLD.packaged_by_partner_id,OLD.packaging_idempotency_key,OLD.created_at)
 THEN RAISE EXCEPTION 'Serialized product identity and origin are immutable'; END IF;
 IF NEW.status IS DISTINCT FROM OLD.status AND NOT EXISTS(
  SELECT 1 FROM storage.objects o WHERE o.bucket_id='gaia-product-lifecycle-evidence' AND o.name=v_evidence
   AND o.owner_id=auth.uid()::text AND (storage.foldername(o.name))[1]=auth.uid()::text
 ) THEN RAISE EXCEPTION 'A private, authenticated lifecycle evidence upload is required'; END IF;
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