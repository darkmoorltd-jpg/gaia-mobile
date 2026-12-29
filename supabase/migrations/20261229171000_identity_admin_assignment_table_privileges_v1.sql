-- The API may read assignment rows to enforce country scoping, but all mutations
-- must pass through the caller-JWT-checked database RPCs.
revoke insert, update, delete on public.identity_onboarding_admin_assignments from anon, authenticated, service_role;
grant select on public.identity_onboarding_admin_assignments to service_role;
revoke all on public.identity_admin_assignment_events from anon, authenticated, service_role;
