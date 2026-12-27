-- Prevent clients (including unauthenticated callers) from directly changing
-- wallet balances or group escrow. These functions accept arbitrary owner IDs
-- and amounts, so they must only be reached through audited SECURITY DEFINER
-- workflows or trusted server-side service-role code.
--
-- rosca_contribute / rosca_leave / rosca_remove_member are owned by postgres
-- and SECURITY DEFINER; their nested calls continue to work as the function
-- owner after client EXECUTE privileges are revoked.

revoke all on function public.wallet_credit(uuid, numeric)
  from public, anon, authenticated;
revoke all on function public.wallet_debit(uuid, numeric, numeric)
  from public, anon, authenticated;
revoke all on function public.group_wallet_credit(uuid, numeric, boolean)
  from public, anon, authenticated;

grant execute on function public.wallet_credit(uuid, numeric)
  to service_role;
grant execute on function public.wallet_debit(uuid, numeric, numeric)
  to service_role;
grant execute on function public.group_wallet_credit(uuid, numeric, boolean)
  to service_role;

comment on function public.wallet_credit(uuid, numeric) is
  'Internal wallet mutation primitive. Direct client execution is revoked; use audited domain workflows.';
comment on function public.wallet_debit(uuid, numeric, numeric) is
  'Internal wallet mutation primitive. Direct client execution is revoked; use audited domain workflows.';
comment on function public.group_wallet_credit(uuid, numeric, boolean) is
  'Internal group escrow mutation primitive. Direct client execution is revoked; use audited domain workflows.';
