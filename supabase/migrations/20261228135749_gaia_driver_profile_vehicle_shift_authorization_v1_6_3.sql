-- GAIA Driver v1.6.3 — driver profile, vehicle and shift write authorization.
ALTER TABLE public.driver_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.driver_shifts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.driver_profiles FROM PUBLIC,anon,authenticated;
GRANT SELECT ON TABLE public.driver_profiles TO authenticated;
GRANT UPDATE(checklist,admin_notes) ON TABLE public.driver_profiles TO authenticated;
DROP POLICY IF EXISTS driver_profiles_owner_insert ON public.driver_profiles;
DROP POLICY IF EXISTS driver_profiles_owner_update ON public.driver_profiles;
DROP POLICY IF EXISTS driver_profiles_admin_update ON public.driver_profiles;
CREATE POLICY driver_profiles_admin_update ON public.driver_profiles FOR UPDATE TO authenticated USING(public.is_admin()) WITH CHECK(public.is_admin());
REVOKE ALL ON TABLE public.vehicles FROM PUBLIC,anon,authenticated;
GRANT SELECT ON TABLE public.vehicles TO authenticated;
DROP POLICY IF EXISTS vehicles_owner_insert ON public.vehicles;
DROP POLICY IF EXISTS vehicles_owner_update ON public.vehicles;
DROP POLICY IF EXISTS vehicles_owner_delete ON public.vehicles;
REVOKE ALL ON TABLE public.driver_shifts FROM PUBLIC,anon,authenticated;
GRANT SELECT ON TABLE public.driver_shifts TO authenticated;
DROP POLICY IF EXISTS gaia_driver_shifts_read_own_or_admin ON public.driver_shifts;
CREATE POLICY gaia_driver_shifts_read_own_or_admin ON public.driver_shifts FOR SELECT TO authenticated USING(driver_id=(SELECT auth.uid()) OR public.is_admin());
CREATE UNIQUE INDEX IF NOT EXISTS gaia_driver_one_active_shift_per_user ON public.driver_shifts(driver_id) WHERE ended_at IS NULL;
CREATE OR REPLACE FUNCTION public.driver_sign_agreement(p_version text,p_signature text)
RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE v_uid uuid:=(SELECT auth.uid());
BEGIN
 IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication required' USING ERRCODE='42501'; END IF;
 IF p_version IS DISTINCT FROM '2.0' OR length(trim(coalesce(p_signature,'')))<3 OR length(p_signature)>500 THEN RAISE EXCEPTION 'valid current driver agreement version and signature are required'; END IF;
 UPDATE public.driver_profiles SET agreement_signed_at=now(),agreement_version='2.0',agreement_signature=trim(p_signature)
 WHERE user_id=v_uid AND status IN ('pending','approved','active');
 IF NOT FOUND THEN RAISE EXCEPTION 'eligible driver application not found'; END IF;
 RETURN json_build_object('ok',true,'agreement_version','2.0');
END;
$function$;
CREATE OR REPLACE FUNCTION public.driver_start_shift()
RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE v_uid uuid:=(SELECT auth.uid()); v_shift uuid;
BEGIN
 IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication required' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(v_uid::text,2));
 IF NOT EXISTS(SELECT 1 FROM public.driver_profiles dp WHERE dp.user_id=v_uid AND dp.status IN ('approved','active')) THEN RAISE EXCEPTION 'approved driver profile required'; END IF;
 IF NOT public.driver_due_diligence_dispatch_eligible(v_uid) THEN RAISE EXCEPTION 'driver due diligence is not currently valid'; END IF;
 SELECT id INTO v_shift FROM public.driver_shifts WHERE driver_id=v_uid AND ended_at IS NULL FOR UPDATE;
 IF v_shift IS NOT NULL THEN RETURN json_build_object('ok',true,'shift_id',v_shift,'created',false); END IF;
 INSERT INTO public.driver_shifts(driver_id,started_at) VALUES(v_uid,now()) RETURNING id INTO v_shift;
 RETURN json_build_object('ok',true,'shift_id',v_shift,'created',true);
END;
$function$;
CREATE OR REPLACE FUNCTION public.driver_end_shift()
RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE v_uid uuid:=(SELECT auth.uid()); v_shift uuid;
BEGIN
 IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication required' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(v_uid::text,2));
 SELECT id INTO v_shift FROM public.driver_shifts WHERE driver_id=v_uid AND ended_at IS NULL FOR UPDATE;
 IF v_shift IS NULL THEN RETURN json_build_object('ok',true,'already_offline',true); END IF;
 IF EXISTS(SELECT 1 FROM public.batch_movements bm WHERE bm.driver_id=v_uid AND bm.status IN ('assigned','in_transit')) THEN RAISE EXCEPTION 'cannot end shift while an accepted movement is assigned or in transit'; END IF;
 UPDATE public.driver_shifts SET ended_at=now() WHERE id=v_shift;
 RETURN json_build_object('ok',true,'shift_id',v_shift,'ended',true);
END;
$function$;
REVOKE ALL ON FUNCTION public.register_driver_application(text,text,date,text,text,text,text,date,text,text,text,text,text,text,text,text,text,text,text,numeric,text,text,text,text,text,text,date,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.register_driver_application(text,text,date,text,text,text,text,date,text,text,text,text,text,text,text,text,text,text,text,numeric,text,text,text,text,text,text,date,text) TO authenticated,service_role;
REVOKE ALL ON FUNCTION public.driver_sign_agreement(text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.driver_sign_agreement(text,text) TO authenticated,service_role;
REVOKE ALL ON FUNCTION public.driver_start_shift() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.driver_start_shift() TO authenticated,service_role;
REVOKE ALL ON FUNCTION public.driver_end_shift() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.driver_end_shift() TO authenticated,service_role;
DO $$ BEGIN
 IF has_table_privilege('authenticated','public.driver_profiles','insert') OR has_table_privilege('authenticated','public.driver_profiles','delete')
  OR has_table_privilege('authenticated','public.vehicles','insert') OR has_table_privilege('authenticated','public.vehicles','update') OR has_table_privilege('authenticated','public.vehicles','delete')
  OR has_table_privilege('authenticated','public.driver_shifts','insert') OR has_table_privilege('authenticated','public.driver_shifts','delete') THEN RAISE EXCEPTION 'direct client write privilege remains on protected driver tables'; END IF;
 IF has_function_privilege('anon','public.driver_start_shift()','execute') OR has_function_privilege('anon','public.driver_end_shift()','execute') OR has_function_privilege('anon','public.driver_sign_agreement(text,text)','execute') THEN RAISE EXCEPTION 'anonymous driver RPC access remains'; END IF;
END $$;