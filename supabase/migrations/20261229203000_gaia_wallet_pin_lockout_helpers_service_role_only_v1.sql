-- Restrict wallet PIN lockout helpers to trusted server-side callers.
-- Both functions accept a user UUID and are SECURITY DEFINER; leaving EXECUTE
-- on PUBLIC lets an authenticated caller clear another user's lockout or
-- deliberately lock another user's wallet.
REVOKE ALL ON FUNCTION public.wallet_record_pin_failure(uuid)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.wallet_clear_pin_failures(uuid)
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.wallet_record_pin_failure(uuid)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.wallet_clear_pin_failures(uuid)
  TO service_role;
