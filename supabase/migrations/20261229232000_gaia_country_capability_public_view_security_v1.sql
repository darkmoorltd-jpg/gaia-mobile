-- Public capability discovery exposes only operational status, never internal evidence or metadata.
drop policy if exists country_operational_capabilities_public_read
  on public.country_operational_capabilities;

drop policy if exists country_operational_capabilities_admin_write
  on public.country_operational_capabilities;
create policy country_operational_capabilities_admin_write
  on public.country_operational_capabilities
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

revoke all on public.country_operational_capabilities from public, anon, authenticated;
grant select, insert, update, delete on public.country_operational_capabilities to authenticated;
grant all on public.country_operational_capabilities to service_role;

create or replace view public.country_operational_capabilities_public
with (security_barrier = true, security_invoker = false)
as
select
  country_code,
  capability_key,
  status,
  provider_key,
  last_tested_at,
  verified_at,
  updated_at
from public.country_operational_capabilities;

revoke all on public.country_operational_capabilities_public from public;
grant select on public.country_operational_capabilities_public to anon, authenticated;
