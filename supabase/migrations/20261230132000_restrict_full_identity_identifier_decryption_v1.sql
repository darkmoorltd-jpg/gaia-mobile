-- The Admin review console is intentionally masked-only.
revoke all on function public.identity_farmer_private_identifier_admin_view(uuid) from public,anon,authenticated;
