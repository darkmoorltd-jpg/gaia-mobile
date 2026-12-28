-- GAIA v1.1.7: private custody evidence with party-scoped object access.
begin;

update storage.buckets
set public=false,
    file_size_limit=10485760,
    allowed_mime_types=array['image/jpeg','image/png','image/webp']
where id='receiver-signatures';

drop policy if exists "Allow public signature reads" on storage.objects;
drop policy if exists "Allow signature uploads" on storage.objects;

create policy "Custody evidence upload by assigned receiver"
on storage.objects for insert to authenticated
with check (
  bucket_id='receiver-signatures'
  and (storage.foldername(name))[1]=(select auth.uid())::text
  and exists (
    select 1 from public.batch_movements m
    where m.id::text=(storage.foldername(name))[2]
      and m.assigned_receiver_id=(select auth.uid())
      and m.status='delivered'
  )
);

create policy "Custody evidence read by shipment parties"
on storage.objects for select to authenticated
using (
  bucket_id='receiver-signatures'
  and (
    (storage.foldername(name))[1]=(select auth.uid())::text
    or public.is_admin()
    or exists (
      select 1 from public.batch_movements m
      where m.id::text=(storage.foldername(name))[2]
        and (
          m.assigned_receiver_id=(select auth.uid())
          or m.receiver_id=(select auth.uid())
          or m.driver_id=(select auth.uid())
        )
    )
  )
);

commit;
