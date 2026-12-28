DO $$ BEGIN
 IF has_function_privilege('anon','public.admin_approve_withdrawal(uuid)','execute') OR has_function_privilege('authenticated','public.admin_approve_withdrawal(uuid)','execute')
  OR has_function_privilege('anon','public.admin_complete_withdrawal(uuid,text)','execute') OR has_function_privilege('authenticated','public.admin_complete_withdrawal(uuid,text)','execute')
  OR has_function_privilege('anon','public.admin_reject_withdrawal(uuid,text)','execute') OR has_function_privilege('authenticated','public.admin_reject_withdrawal(uuid,text)','execute') THEN
  RAISE EXCEPTION 'legacy withdrawal mutation RPCs remain client-callable';
 END IF;
 IF NOT has_function_privilege('authenticated','public.gaia_admin_review_driver_withdrawal(uuid,text,text,text)','execute') THEN RAISE EXCEPTION 'new audited withdrawal RPC not executable'; END IF;
END $$;