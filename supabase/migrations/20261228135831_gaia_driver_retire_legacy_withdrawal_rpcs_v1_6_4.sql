-- GAIA Driver v1.6.4 — retire legacy withdrawal RPCs that bypass the audited settlement state machine.
REVOKE ALL ON FUNCTION public.admin_approve_withdrawal(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_approve_withdrawal(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.admin_complete_withdrawal(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_complete_withdrawal(uuid,text) TO service_role;
REVOKE ALL ON FUNCTION public.admin_reject_withdrawal(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_reject_withdrawal(uuid,text) TO service_role;
DO $$ BEGIN
 IF has_function_privilege('anon','public.admin_approve_withdrawal(uuid)','execute') OR has_function_privilege('authenticated','public.admin_approve_withdrawal(uuid)','execute')
  OR has_function_privilege('anon','public.admin_complete_withdrawal(uuid,text)','execute') OR has_function_privilege('authenticated','public.admin_complete_withdrawal(uuid,text)','execute')
  OR has_function_privilege('anon','public.admin_reject_withdrawal(uuid,text)','execute') OR has_function_privilege('authenticated','public.admin_reject_withdrawal(uuid,text)','execute') THEN
  RAISE EXCEPTION 'legacy unaudited driver withdrawal RPC remains client-callable';
 END IF;
 IF NOT has_function_privilege('authenticated','public.gaia_admin_review_driver_withdrawal(uuid,text,text,text)','execute') THEN RAISE EXCEPTION 'audited withdrawal review RPC missing'; END IF;
END $$;