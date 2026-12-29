-- Remove client access to a SECURITY DEFINER function that returns account emails.
-- GAIA mobile now uses OTP for phone sign-in; email/password login remains direct.
revoke execute on function public.find_email_by_identifier(text) from public, anon, authenticated;
grant execute on function public.find_email_by_identifier(text) to service_role;
