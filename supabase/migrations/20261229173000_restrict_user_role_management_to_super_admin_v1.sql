-- Prevent ordinary admin/finance/warehouse roles from granting themselves
-- super_admin or escalating another account through direct Data API writes.
drop policy if exists user_roles_admin_manage on public.user_roles;
create policy user_roles_platform_admin_manage
on public.user_roles
for all
to authenticated
using (public.has_warehouse_role(array['super_admin']::text[]))
with check (public.has_warehouse_role(array['super_admin']::text[]));
