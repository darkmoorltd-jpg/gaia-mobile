CREATE OR REPLACE FUNCTION gaia_private.gaia_list_eligible_retailers()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_actor uuid:=auth.uid(); v_rows jsonb;
BEGIN
 IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
 SELECT COALESCE(jsonb_agg(jsonb_build_object('partner_id',p.id,'legal_name',p.legal_name,'state',p.state) ORDER BY p.legal_name),'[]'::jsonb)
 INTO v_rows FROM public.gaia_supply_chain_partners p
 WHERE p.partner_type='retailer' AND p.verification_status='verified' AND p.verified_at IS NOT NULL;
 RETURN jsonb_build_object('ok',true,'retailers',v_rows);
END; $$;
CREATE OR REPLACE FUNCTION public.gaia_list_eligible_retailers()
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT gaia_private.gaia_list_eligible_retailers() $$;
REVOKE ALL ON FUNCTION gaia_private.gaia_list_eligible_retailers() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION gaia_private.gaia_list_eligible_retailers() TO authenticated;
REVOKE ALL ON FUNCTION public.gaia_list_eligible_retailers() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.gaia_list_eligible_retailers() TO authenticated;