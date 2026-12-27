drop policy if exists marketplace_delivery_proof_upload on storage.objects;
create policy marketplace_delivery_proof_upload on storage.objects for insert to authenticated
with check (
 bucket_id='marketplace-delivery-proof'
 and (storage.foldername(name))[1]=(select auth.uid())::text
 and case when coalesce((storage.foldername(name))[2],'') ~ '^[0-9]+$'
 then exists (select 1 from public.marketplace_orders o where o.id=((storage.foldername(name))[2])::bigint and o.seller_id=(select auth.uid()) and o.status='shipped')
 else false end
);
drop policy if exists marketplace_delivery_proof_party_read on storage.objects;
create policy marketplace_delivery_proof_party_read on storage.objects for select to authenticated
using (
 bucket_id='marketplace-delivery-proof'
 and case when coalesce((storage.foldername(name))[2],'') ~ '^[0-9]+$' and coalesce((storage.foldername(name))[1],'') <> ''
 then exists (select 1 from public.marketplace_orders o where o.id=((storage.foldername(name))[2])::bigint and o.seller_id::text=(storage.foldername(name))[1] and (o.seller_id=(select auth.uid()) or o.buyer_id=(select auth.uid()) or public.is_admin()))
 else false end
);
