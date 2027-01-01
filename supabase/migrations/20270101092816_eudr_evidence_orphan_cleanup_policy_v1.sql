-- Permit owners to clean up failed, unregistered uploads without deleting registered evidence.
drop policy if exists eudr_evidence_registry_delete_orphan on storage.objects;
create policy eudr_evidence_registry_delete_orphan on storage.objects
for delete to authenticated
using (
 bucket_id='eudr-docs'
 and exists (
  select 1 from public.farms f
  where f.id::text=(storage.foldername(name))[1]
    and f.user_id=(select auth.uid())
 )
 and not exists (
  select 1 from public.eudr_evidence_records e
  where e.storage_bucket=bucket_id and e.storage_path=name
 )
);
