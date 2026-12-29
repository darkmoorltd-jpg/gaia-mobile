-- Retire old arbitrary-user SHA-256 PIN verifier and no-op setter from client access.
revoke all on function public.check_pin(uuid,text) from public,anon,authenticated;
grant execute on function public.check_pin(uuid,text) to service_role;
revoke all on function public.wallet_set_pin(text) from public,anon,authenticated;
grant execute on function public.wallet_set_pin(text) to service_role;
