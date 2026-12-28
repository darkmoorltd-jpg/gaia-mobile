-- GAIA warehouse verified onboarding and activation lifecycle.
-- Align structured document evidence, admin identity verification, registration fee
-- activation, active warehouse-unit creation, dispatch assignment and receipt.

DO $resubmit$
DECLARE v_def text;
BEGIN
  v_def := pg_get_functiondef('public.resubmit_warehouse_application(uuid,text,text,text,text,text,text,text,text,text,integer,numeric,numeric,text,text,text,numeric,integer,text[],jsonb,jsonb,jsonb)'::regprocedure);
  v_def := replace(v_def, 'documents = p_documents', 'verification_documents = p_documents');
  IF v_def NOT LIKE '%verification_documents = p_documents%' THEN
    RAISE EXCEPTION 'Could not align warehouse resubmission document storage';
  END IF;
  EXECUTE v_def;
END;
$resubmit$;

CREATE OR REPLACE FUNCTION public.admin_review_warehouse(
  p_company_id uuid, p_action text, p_reason text DEFAULT NULL,
  p_allow_resubmit boolean DEFAULT true, p_needs_info_fields text[] DEFAULT NULL
)
RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE v_co public.warehouse_companies%ROWTYPE; v_needs boolean; v_partner_id uuid;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin only' USING ERRCODE='42501'; END IF;
  IF p_action NOT IN ('approved','rejected','requested_info') THEN RAISE EXCEPTION 'invalid action'; END IF;
  SELECT * INTO v_co FROM public.warehouse_companies WHERE id=p_company_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'company not found'; END IF;

  IF p_action='approved' THEN
    v_needs := (v_co.checklist->'docs_match_cac'->>'done')::boolean IS NOT TRUE
      OR (v_co.checklist->'bank_matches_cac'->>'done')::boolean IS NOT TRUE
      OR (v_co.checklist->'has_real_photo'->>'done')::boolean IS NOT TRUE;
    IF v_needs THEN RAISE EXCEPTION 'Cannot approve: mandatory verification checklist incomplete'; END IF;
    IF nullif(trim(coalesce(v_co.cac_registration,'')),'') IS NULL
      OR nullif(trim(coalesce(v_co.contact_phone,'')),'') IS NULL
      OR nullif(trim(coalesce(v_co.contact_email,'')),'') IS NULL
      OR v_co.head_office_lat IS NULL OR v_co.head_office_lon IS NULL
      OR v_co.agreement_signed_at IS NULL
      OR NOT (coalesce(v_co.verification_documents,'[]'::jsonb) @> '[{"slot":"cac_cert"}]'::jsonb)
      OR NOT (coalesce(v_co.verification_documents,'[]'::jsonb) @> '[{"slot":"director_id"}]'::jsonb)
      OR NOT (coalesce(v_co.verification_documents,'[]'::jsonb) @> '[{"slot":"utility_bill"}]'::jsonb) THEN
      RAISE EXCEPTION 'Cannot approve: required identity documents, GPS and signed agreement must be present';
    END IF;
  END IF;
  IF p_action IN ('rejected','requested_info') AND length(trim(coalesce(p_reason,'')))<3 THEN
    RAISE EXCEPTION 'A clear reason is required';
  END IF;

  UPDATE public.warehouse_companies SET verification_status=p_action,
    reviewed_by=(SELECT auth.uid()), reviewed_at=now(), rejection_reason=p_reason,
    needs_info_fields=CASE WHEN p_action='requested_info' THEN p_needs_info_fields ELSE NULL END,
    allow_resubmit=CASE WHEN p_action IN ('rejected','requested_info') THEN p_allow_resubmit ELSE false END
  WHERE id=v_co.id;

  IF p_action='approved' THEN
    SELECT id INTO v_partner_id FROM public.gaia_supply_chain_partners
    WHERE user_id=v_co.owner_id AND partner_type='warehouse_operator'
    ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
    IF v_partner_id IS NULL THEN
      INSERT INTO public.gaia_supply_chain_partners(
        user_id,partner_type,legal_name,registration_number,country_code,state,
        contact_email,contact_phone,verification_status,verification_evidence,verified_by,verified_at
      ) VALUES (
        v_co.owner_id,'warehouse_operator',v_co.company_name,v_co.cac_registration,'NG',
        coalesce(v_co.state,v_co.head_office_state),v_co.contact_email,v_co.contact_phone,
        'verified',jsonb_build_array(jsonb_build_object(
          'source','warehouse_admin_review','warehouse_company_id',v_co.id,
          'cac_registration',v_co.cac_registration,'reviewed_at',now()
        )),(SELECT auth.uid()),now()
      ) RETURNING id INTO v_partner_id;
    ELSE
      UPDATE public.gaia_supply_chain_partners SET legal_name=v_co.company_name,
        registration_number=v_co.cac_registration,country_code='NG',
        state=coalesce(v_co.state,v_co.head_office_state),contact_email=v_co.contact_email,
        contact_phone=v_co.contact_phone,verification_status='verified',
        verification_evidence=coalesce(verification_evidence,'[]'::jsonb)
          || jsonb_build_array(jsonb_build_object(
            'source','warehouse_admin_review','warehouse_company_id',v_co.id,
            'cac_registration',v_co.cac_registration,'reviewed_at',now()
          )),verified_by=(SELECT auth.uid()),verified_at=now(),updated_at=now()
      WHERE id=v_partner_id;
    END IF;
    UPDATE public.warehouse_companies SET supply_chain_partner_id=v_partner_id,
      verified_by=(SELECT auth.uid()),verified_at=now() WHERE id=v_co.id;
  ELSIF p_action='rejected' THEN
    UPDATE public.gaia_supply_chain_partners SET verification_status='rejected',
      verified_by=NULL,verified_at=NULL,updated_at=now()
    WHERE id=v_co.supply_chain_partner_id;
  END IF;

  INSERT INTO public.warehouse_review_actions(company_id,admin_id,action,details,created_at)
  VALUES(v_co.id,(SELECT auth.uid()),p_action,jsonb_build_object(
    'reason',p_reason,'allow_resubmit',p_allow_resubmit,
    'needs_info_fields',to_jsonb(p_needs_info_fields),
    'checklist_snapshot',v_co.checklist,'supply_chain_partner_id',v_partner_id
  ),now());
  RETURN json_build_object('ok',true,'action',p_action,'supply_chain_partner_id',v_partner_id);
END;
$function$;
REVOKE ALL ON FUNCTION public.admin_review_warehouse(uuid,text,text,boolean,text[]) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.admin_review_warehouse(uuid,text,text,boolean,text[]) TO authenticated,service_role;
DROP FUNCTION IF EXISTS public.admin_review_warehouse(uuid,text,text,boolean);

DROP FUNCTION IF EXISTS public.add_warehouse_unit(text,text,text,text,text,numeric,numeric,jsonb,jsonb);
DROP FUNCTION IF EXISTS public.add_warehouse_unit(text,text,text,text,text,numeric,numeric,integer,text[],text[]);
DROP FUNCTION IF EXISTS public.add_warehouse_unit(text,text,text,text,text,numeric,numeric,integer,jsonb,jsonb);

CREATE FUNCTION public.add_warehouse_unit(
  p_unit_name text,p_unit_type text,p_state text,p_lga text,p_address text,
  p_capacity_tonnes numeric,p_daily_rate numeric,p_min_days integer,p_features jsonb,p_photos jsonb
)
RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE v_company public.warehouse_companies%ROWTYPE; v_unit_id uuid;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN RAISE EXCEPTION 'authentication required' USING ERRCODE='42501'; END IF;
  SELECT * INTO v_company FROM public.warehouse_companies
    WHERE owner_id=(SELECT auth.uid()) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No warehouse company registered'; END IF;
  IF v_company.verification_status<>'approved' OR v_company.supply_chain_partner_id IS NULL THEN
    RAISE EXCEPTION 'Company identity must be admin-verified before adding a unit';
  END IF;
  IF v_company.registration_fee_paid_at IS NULL THEN
    RAISE EXCEPTION 'Warehouse registration fee must be paid before adding a unit';
  END IF;
  IF nullif(trim(coalesce(p_unit_name,'')),'') IS NULL OR p_capacity_tonnes IS NULL
    OR p_capacity_tonnes<=0 OR p_daily_rate IS NULL OR p_daily_rate<0
    OR p_min_days IS NULL OR p_min_days<1 THEN
    RAISE EXCEPTION 'Unit name, positive capacity, valid rate and minimum booking days are required';
  END IF;
  INSERT INTO public.warehouse_units(
    company_id,unit_name,unit_type,state,lga,address,capacity_tonnes,occupied_tonnes,
    daily_rate_per_tonne,min_booking_days,features,photos,is_listed,status
  ) VALUES (
    v_company.id,trim(p_unit_name),p_unit_type,p_state,p_lga,p_address,p_capacity_tonnes,0,
    p_daily_rate,p_min_days,coalesce(p_features,'[]'::jsonb),coalesce(p_photos,'[]'::jsonb),false,'active'
  ) RETURNING id INTO v_unit_id;
  RETURN json_build_object('unit_id',v_unit_id,'status','active','listed',false);
END;
$function$;
REVOKE ALL ON FUNCTION public.add_warehouse_unit(text,text,text,text,text,numeric,numeric,integer,jsonb,jsonb) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.add_warehouse_unit(text,text,text,text,text,numeric,numeric,integer,jsonb,jsonb) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.gaia_is_verified_warehouse_receiver(p_warehouse_company_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
SELECT EXISTS(
  SELECT 1 FROM public.warehouse_companies wc
  JOIN public.gaia_supply_chain_partners sp ON sp.id=wc.supply_chain_partner_id
  WHERE wc.id=p_warehouse_company_id AND wc.verification_status='approved'
    AND wc.registration_fee_paid_at IS NOT NULL AND sp.user_id=wc.owner_id
    AND sp.partner_type='warehouse_operator' AND sp.verification_status='verified'
    AND (wc.owner_id=(SELECT auth.uid()) OR EXISTS(
      SELECT 1 FROM public.gaia_warehouse_receiver_memberships m
      WHERE m.warehouse_company_id=wc.id AND m.user_id=(SELECT auth.uid()) AND m.is_active))
);
$$;
REVOKE ALL ON FUNCTION public.gaia_is_verified_warehouse_receiver(uuid) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.gaia_is_verified_warehouse_receiver(uuid) TO authenticated,service_role;

DROP POLICY IF EXISTS gaia_warehouse_membership_insert ON public.gaia_warehouse_receiver_memberships;
CREATE POLICY gaia_warehouse_membership_insert ON public.gaia_warehouse_receiver_memberships
FOR INSERT TO authenticated WITH CHECK (
  created_by=(SELECT auth.uid()) AND EXISTS(
    SELECT 1 FROM public.warehouse_companies wc
    JOIN public.gaia_supply_chain_partners sp ON sp.id=wc.supply_chain_partner_id
    WHERE wc.id=warehouse_company_id AND wc.owner_id=(SELECT auth.uid())
      AND wc.verification_status='approved' AND wc.registration_fee_paid_at IS NOT NULL
      AND sp.user_id=wc.owner_id AND sp.partner_type='warehouse_operator' AND sp.verification_status='verified')
);
DROP POLICY IF EXISTS gaia_warehouse_membership_update ON public.gaia_warehouse_receiver_memberships;
CREATE POLICY gaia_warehouse_membership_update ON public.gaia_warehouse_receiver_memberships
FOR UPDATE TO authenticated USING (
  EXISTS(SELECT 1 FROM public.warehouse_companies wc
    WHERE wc.id=warehouse_company_id AND wc.owner_id=(SELECT auth.uid()))
) WITH CHECK (
  EXISTS(SELECT 1 FROM public.warehouse_companies wc
    JOIN public.gaia_supply_chain_partners sp ON sp.id=wc.supply_chain_partner_id
    WHERE wc.id=warehouse_company_id AND wc.owner_id=(SELECT auth.uid())
      AND wc.verification_status='approved' AND wc.registration_fee_paid_at IS NOT NULL
      AND sp.user_id=wc.owner_id AND sp.partner_type='warehouse_operator' AND sp.verification_status='verified')
);

CREATE OR REPLACE FUNCTION public.gaia_assign_movement_to_warehouse(
  p_movement_id uuid,p_warehouse_company_id uuid,p_warehouse_unit_id uuid,p_receiver_id uuid
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE v_m public.batch_movements%ROWTYPE; v_wc public.warehouse_companies%ROWTYPE;
  v_wu public.warehouse_units%ROWTYPE; v_batch public.batches%ROWTYPE;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN RAISE EXCEPTION 'authentication required' USING ERRCODE='42501'; END IF;
  SELECT * INTO v_m FROM public.batch_movements WHERE id=p_movement_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'movement not found'; END IF;
  SELECT * INTO v_batch FROM public.batches WHERE id=v_m.batch_id;
  IF NOT FOUND OR (v_batch.farmer_id<>(SELECT auth.uid()) AND NOT public.is_admin()) THEN
    RAISE EXCEPTION 'only batch owner or platform admin can assign destination' USING ERRCODE='42501';
  END IF;
  IF v_m.status<>'assigned' OR v_m.dispatched_at IS NOT NULL OR v_m.received_at IS NOT NULL
    OR v_m.warehouse_company_id IS NOT NULL OR v_m.warehouse_unit_id IS NOT NULL
    OR v_m.assigned_receiver_id IS NOT NULL THEN
    RAISE EXCEPTION 'destination can only be assigned once, before trip departure';
  END IF;
  SELECT * INTO v_wc FROM public.warehouse_companies WHERE id=p_warehouse_company_id FOR SHARE;
  SELECT * INTO v_wu FROM public.warehouse_units WHERE id=p_warehouse_unit_id FOR SHARE;
  IF v_wc.id IS NULL OR v_wu.id IS NULL OR v_wu.company_id<>v_wc.id THEN
    RAISE EXCEPTION 'warehouse unit does not belong to selected company';
  END IF;
  IF v_wc.verification_status<>'approved' OR v_wc.registration_fee_paid_at IS NULL
    OR v_wc.supply_chain_partner_id IS NULL OR NOT EXISTS(
      SELECT 1 FROM public.gaia_supply_chain_partners sp WHERE sp.id=v_wc.supply_chain_partner_id
      AND sp.user_id=v_wc.owner_id AND sp.partner_type='warehouse_operator' AND sp.verification_status='verified')
  THEN RAISE EXCEPTION 'warehouse company is not approved, activated and partner-verified'; END IF;
  IF v_wu.status IS DISTINCT FROM 'active' THEN RAISE EXCEPTION 'warehouse unit is not active'; END IF;
  IF p_receiver_id IS DISTINCT FROM v_wc.owner_id AND NOT EXISTS(
    SELECT 1 FROM public.gaia_warehouse_receiver_memberships m
    WHERE m.warehouse_company_id=v_wc.id AND m.user_id=p_receiver_id AND m.is_active)
  THEN RAISE EXCEPTION 'receiver is not authorized' USING ERRCODE='42501'; END IF;
  UPDATE public.batch_movements SET warehouse_company_id=v_wc.id,
    warehouse_unit_id=v_wu.id,assigned_receiver_id=p_receiver_id WHERE id=v_m.id;
END;
$function$;
REVOKE ALL ON FUNCTION public.gaia_assign_movement_to_warehouse(uuid,uuid,uuid,uuid) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.gaia_assign_movement_to_warehouse(uuid,uuid,uuid,uuid) TO authenticated,service_role;

DO $receipt$
DECLARE v_def text;
BEGIN
  v_def:=pg_get_functiondef('public.gaia_receive_warehouse_movement(uuid,numeric,text,text)'::regprocedure);
  v_def:=replace(v_def,'v_wc.verification_status <> ''verified''',
    'v_wc.verification_status <> ''approved'' OR v_wc.registration_fee_paid_at IS NULL');
  IF v_def NOT LIKE '%v_wc.verification_status <> ''approved'' OR v_wc.registration_fee_paid_at IS NULL%' THEN
    RAISE EXCEPTION 'Could not align atomic receipt warehouse verification predicate';
  END IF;
  EXECUTE v_def;
END;
$receipt$;
