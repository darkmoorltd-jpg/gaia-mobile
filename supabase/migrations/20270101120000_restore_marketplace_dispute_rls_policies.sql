-- Recreate marketplace dispute policies after admin helper functions are installed.
alter table public.marketplace_disputes enable row level security;

drop policy if exists md_admin_all on public.marketplace_disputes;
create policy md_admin_all on public.marketplace_disputes
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists md_party_read on public.marketplace_disputes;
create policy md_party_read on public.marketplace_disputes
  for select to authenticated
  using (
    filed_by = (select auth.uid())
    or against_user = (select auth.uid())
    or public.is_admin()
  );

drop policy if exists md_seller_update on public.marketplace_disputes;
create policy md_seller_update on public.marketplace_disputes
  for update to authenticated
  using (
    against_user = (select auth.uid())
    and status in ('open','auto_escalated')
  )
  with check (against_user = (select auth.uid()));

revoke all on public.marketplace_disputes from anon, authenticated;
grant select, update on public.marketplace_disputes to authenticated;
