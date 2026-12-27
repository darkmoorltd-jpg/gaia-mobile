-- Add only RLS-protected tables used by the Ministry command centre to Realtime.
do $$
begin
 if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='marketplace_order_escalations') then
  alter publication supabase_realtime add table public.marketplace_order_escalations;
 end if;
 if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='seller_verifications') then
  alter publication supabase_realtime add table public.seller_verifications;
 end if;
end $$;