-- GAIA Driver v1.6.5 — contain legacy driver, warehouse and financial RPC entry points.
REVOKE ALL ON FUNCTION public.trip_create_and_dispatch(uuid,numeric,numeric,numeric,numeric,numeric) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.trip_create_and_dispatch(uuid,numeric,numeric,numeric,numeric,numeric) TO service_role;
REVOKE ALL ON FUNCTION public.ledger_history(text,uuid,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ledger_history(text,uuid,integer) TO service_role;
REVOKE ALL ON FUNCTION public.group_wallet_payout(uuid,uuid,numeric) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.group_wallet_payout(uuid,uuid,numeric) TO service_role;
REVOKE ALL ON FUNCTION public.create_warehouse_booking(uuid,date,date,numeric,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_warehouse_booking(uuid,date,date,numeric,text) TO service_role;
REVOKE ALL ON FUNCTION public.create_warehouse_booking(uuid,date,date,numeric,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_warehouse_booking(uuid,date,date,numeric,text,text) TO service_role;
REVOKE ALL ON FUNCTION public.guard_driver_due_diligence_dispatch() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.guard_driver_due_diligence_dispatch() TO service_role;
REVOKE ALL ON FUNCTION public.guard_driver_profile_review_fields() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.guard_driver_profile_review_fields() TO service_role;
REVOKE ALL ON FUNCTION public.notify_driver_on_dispatch() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.notify_driver_on_dispatch() TO service_role;
REVOKE ALL ON FUNCTION public.gaia_guard_warehouse_approval() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gaia_guard_warehouse_approval() TO service_role;
REVOKE ALL ON FUNCTION public.gaia_log_warehouse_company_created() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gaia_log_warehouse_company_created() TO service_role;
REVOKE ALL ON FUNCTION public.gaia_log_warehouse_payment_change() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gaia_log_warehouse_payment_change() TO service_role;
REVOKE ALL ON FUNCTION public.gaia_log_warehouse_review_action() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gaia_log_warehouse_review_action() TO service_role;
REVOKE ALL ON FUNCTION public.rosca_payout(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rosca_payout(uuid) TO authenticated,service_role;
REVOKE ALL ON FUNCTION public.provider_request_withdrawal(numeric,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.provider_request_withdrawal(numeric,text,text,text) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.driver_my_offers()
RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE v json;
BEGIN
 SELECT coalesce(json_agg(row_to_json(t)),'[]'::json) INTO v
 FROM (SELECT d.id,d.trip_id,d.offered_fee_naira,d.distance_km,d.expires_at,t.trip_code,t.origin_location,t.destination_location
  FROM public.dispatch_offers d JOIN public.trips t ON t.id=d.trip_id
  WHERE d.driver_id=(SELECT auth.uid()) AND d.status='pending' AND d.expires_at>now() ORDER BY d.created_at) t;
 RETURN v;
END;
$function$;
REVOKE ALL ON FUNCTION public.driver_my_offers() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.driver_my_offers() TO authenticated,service_role;
DO $$ BEGIN
 IF has_function_privilege('anon','public.trip_create_and_dispatch(uuid,numeric,numeric,numeric,numeric,numeric)','execute') OR has_function_privilege('authenticated','public.trip_create_and_dispatch(uuid,numeric,numeric,numeric,numeric,numeric)','execute') THEN RAISE EXCEPTION 'legacy trip dispatch remains client-callable'; END IF;
 IF has_function_privilege('anon','public.ledger_history(text,uuid,integer)','execute') OR has_function_privilege('authenticated','public.ledger_history(text,uuid,integer)','execute') THEN RAISE EXCEPTION 'ledger history remains client-callable'; END IF;
 IF has_function_privilege('anon','public.group_wallet_payout(uuid,uuid,numeric)','execute') OR has_function_privilege('authenticated','public.group_wallet_payout(uuid,uuid,numeric)','execute') THEN RAISE EXCEPTION 'generic wallet payout remains client-callable'; END IF;
 IF has_function_privilege('anon','public.create_warehouse_booking(uuid,date,date,numeric,text)','execute') OR has_function_privilege('authenticated','public.create_warehouse_booking(uuid,date,date,numeric,text)','execute') OR has_function_privilege('anon','public.create_warehouse_booking(uuid,date,date,numeric,text,text)','execute') OR has_function_privilege('authenticated','public.create_warehouse_booking(uuid,date,date,numeric,text,text)','execute') THEN RAISE EXCEPTION 'unverified paid-booking RPC remains client-callable'; END IF;
END $$;