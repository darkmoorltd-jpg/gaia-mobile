-- EUDR-1.12.3 database security and archive integrity preflight.
-- Safe to run against a non-empty database; creates no customer data.
do $$
declare v_count integer; v_bad integer; v_def text; v_event_check text;
begin
 select count(*) into v_count
 from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where n.nspname='public'
 and c.relname in('eudr_shipments','eudr_shipment_batch_lines','eudr_shipment_events','eudr_shipment_dossier_archives','eudr_shipment_dossier_archive_events')
 and c.relrowsecurity;
 if v_count<>5 then raise exception 'FAIL: shipment/archive RLS missing'; end if;

 select count(*) into v_bad
 from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where n.nspname='public'
 and c.relname in('eudr_shipments','eudr_shipment_batch_lines','eudr_shipment_events','eudr_shipment_dossier_archives','eudr_shipment_dossier_archive_events')
 and (has_table_privilege('authenticated',c.oid,'INSERT') or has_table_privilege('authenticated',c.oid,'UPDATE') or has_table_privilege('authenticated',c.oid,'DELETE'));
 if v_bad<>0 then raise exception 'FAIL: authenticated direct write grants remain'; end if;

 select count(*) into v_count from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='public'
 and p.proname in('eudr_create_shipment_service','eudr_record_shipment_event_service','eudr_get_shipment_lineage_service','eudr_batch_has_authorized_origins_service','eudr_batch_available_quantity_service','eudr_record_batch_transformation_service','eudr_register_shipment_dossier_archive_service','eudr_record_shipment_dossier_archive_access_service')
 and p.prosecdef
 and not has_function_privilege('authenticated',p.oid,'EXECUTE')
 and has_function_privilege('service_role',p.oid,'EXECUTE')
 and coalesce(array_to_string(p.proconfig,','),'') like '%search_path=pg_catalog, public%';
 if v_count<>8 then raise exception 'FAIL: service-only RPC security contract incomplete'; end if;

 if not exists(select 1 from storage.buckets where id='eudr-shipment-dossiers' and public=false and file_size_limit=10485760 and allowed_mime_types=array['application/pdf']) then
  raise exception 'FAIL: private PDF bucket constraints incorrect';
 end if;

 select count(*) into v_count from pg_trigger t join pg_class c on c.oid=t.tgrelid
 where c.relname in('eudr_shipment_events','eudr_shipment_dossier_archives','eudr_shipment_dossier_archive_events')
 and t.tgname in('eudr_shipment_events_immutable','eudr_shipment_dossier_archives_immutable','eudr_shipment_dossier_archive_events_immutable')
 and not t.tgisinternal;
 if v_count<>3 then raise exception 'FAIL: append-only audit/archive triggers missing'; end if;

 select pg_get_functiondef('public.eudr_register_shipment_dossier_archive_service(uuid,uuid,text,text,bigint,text,jsonb,text)'::regprocedure) into v_def;
 if position('[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$' in v_def)=0 then
  raise exception 'FAIL: canonical UUID PDF path validation not installed';
 end if;

 select pg_get_constraintdef(oid) into v_event_check
 from pg_constraint
 where conrelid='public.eudr_shipment_dossier_archive_events'::regclass
 and conname='eudr_shipment_dossier_archive_events_event_type_check';
 if v_event_check is null or position('access_link_issued' in v_event_check)=0 then
  raise exception 'FAIL: archive link issuance audit event is not permitted';
 end if;

 if not ('11111111-2222-3333-4444-555555555555/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee/01234567-89ab-cdef-0123-456789abcdef.pdf'
 ~ '^11111111-2222-3333-4444-555555555555/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$') then
  raise exception 'FAIL: valid UUID PDF path rejected';
 end if;
 if ('11111111-2222-3333-4444-555555555555/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee/01234567-89ab-cdef-0123-456789abcdefXpdf'
 ~ '^11111111-2222-3333-4444-555555555555/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$') then
  raise exception 'FAIL: invalid PDF extension accepted';
 end if;

 raise notice 'PASS: EUDR-1.12.3 RLS, service-only RPCs, immutable events, private PDF bucket, archive path validation and access audit semantics';
end $$;
