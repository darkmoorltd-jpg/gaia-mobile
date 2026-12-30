-- Authenticated callers may invoke the Admin RPC; the function itself enforces
-- super_admin or active country-admin authorization before decrypting identifiers.
grant execute on function public.identity_farmer_private_identifier_admin_view(uuid) to authenticated;
