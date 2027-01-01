-- EUDR-1.12.3: correct canonical UUID PDF object-path validation.
-- PostgreSQL ARE requires a single backslash to match a literal dot.
create or replace function public.eudr_register_shipment_dossier_archive_service(
 p_actor_id uuid,p_shipment_id uuid,p_object_path text,p_filename text,p_byte_size bigint,
 p_sha256_hex text,p_lineage_snapshot jsonb,p_snapshot_sha256_hex text
) returns uuid
language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_id uuid;
begin
 if coalesce(current_setting('request.jwt.claim.role',true),'')<>'service_role'
 and coalesce((current_setting('request.jwt.claims',true)::jsonb->>'role'),'')<>'service_role'
 then raise exception 'service_role_required'; end if;
 if not exists(select 1 from public.eudr_shipments s where s.id=p_shipment_id and s.owner_id=p_actor_id)
 then raise exception 'shipment_not_found_or_forbidden'; end if;
 if p_object_path !~ ('^'||p_actor_id::text||'/'||p_shipment_id::text||'/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$')
 then raise exception 'invalid_archive_object_path'; end if;
 if p_byte_size not between 1 and 10485760 or p_sha256_hex !~ '^[0-9a-f]{64}$' or p_snapshot_sha256_hex !~ '^[0-9a-f]{64}$'
 then raise exception 'invalid_archive_integrity_metadata'; end if;
 if jsonb_typeof(p_lineage_snapshot)<>'object' or p_lineage_snapshot->'shipment'->>'id'<>p_shipment_id::text
 then raise exception 'invalid_lineage_snapshot'; end if;
 insert into public.eudr_shipment_dossier_archives(
  shipment_id,owner_id,object_path,filename,content_type,byte_size,sha256_hex,
  lineage_snapshot,snapshot_sha256_hex,archived_by
 ) values (
  p_shipment_id,p_actor_id,p_object_path,left(coalesce(p_filename,'shipment-dossier.pdf'),180),
  'application/pdf',p_byte_size,p_sha256_hex,p_lineage_snapshot,p_snapshot_sha256_hex,p_actor_id
 ) on conflict(shipment_id,sha256_hex) do nothing returning id into v_id;
 if v_id is null then raise exception 'duplicate_dossier_archive'; end if;
 insert into public.eudr_shipment_dossier_archive_events(archive_id,shipment_id,actor_id,event_type,details)
 values(v_id,p_shipment_id,p_actor_id,'archived',jsonb_build_object('sha256',p_sha256_hex,'bytes',p_byte_size));
 return v_id;
end $$;
revoke all on function public.eudr_register_shipment_dossier_archive_service(uuid,uuid,text,text,bigint,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.eudr_register_shipment_dossier_archive_service(uuid,uuid,text,text,bigint,text,jsonb,text) to service_role;

do $$
begin
 if not (
  '11111111-2222-3333-4444-555555555555/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee/01234567-89ab-cdef-0123-456789abcdef.pdf'
  ~ '^11111111-2222-3333-4444-555555555555/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$'
 ) then raise exception 'archive_path_regex_rejects_valid_pdf'; end if;
 if (
  '11111111-2222-3333-4444-555555555555/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee/01234567-89ab-cdef-0123-456789abcdefXpdf'
  ~ '^11111111-2222-3333-4444-555555555555/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$'
 ) then raise exception 'archive_path_regex_accepts_invalid_extension'; end if;
end $$;
