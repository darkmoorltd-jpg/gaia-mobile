-- EUDR-1.12.2 structural and adversarial preflight.
-- Run as a privileged database test role. No production user or shipment rows are created.
do $$
declare v_count integer; v_bad integer; v_previous text; v_previous_claims text;
begin
 select count(*) into v_count from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where n.nspname='public' and c.relname in('eudr_shipments','eudr_shipment_batch_lines','eudr_shipment_events','eudr_shipment_dossier_archives','eudr_shipment_dossier_archive_events') and c.relrowsecurity;
 if v_count<>5 then raise exception 'FAIL: shipment and archive RLS must be enabled'; end if;
 select count(*) into v_bad from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where n.nspname='public' and c.relname in('eudr_shipments','eudr_shipment_batch_lines','eudr_shipment_events','eudr_shipment_dossier_archives','eudr_shipment_dossier_archive_events')
 and (has_table_privilege('authenticated',c.oid,'INSERT') or has_table_privilege('authenticated',c.oid,'UPDATE') or has_table_privilege('authenticated',c.oid,'DELETE'));
 if v_bad<>0 then raise exception 'FAIL: authenticated direct writes remain enabled'; end if;
 select count(*) into v_count from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='public' and p.proname in('eudr_create_shipment_service','eudr_record_shipment_event_service','eudr_get_shipment_lineage_service','eudr_batch_has_authorized_origins_service','eudr_batch_available_quantity_service','eudr_record_batch_transformation_service','eudr_register_shipment_dossier_archive_service','eudr_record_shipment_dossier_archive_access_service')
 and p.prosecdef and not has_function_privilege('authenticated',p.oid,'EXECUTE') and has_function_privilege('service_role',p.oid,'EXECUTE')
 and coalesce(array_to_string(p.proconfig,','),'') like '%search_path=pg_catalog, public%';
 if v_count<>8 then raise exception 'FAIL: service-only RPC security contract incomplete'; end if;
 if not exists(select 1 from storage.buckets where id='eudr-shipment-dossiers' and public=false and file_size_limit=10485760 and allowed_mime_types=array['application/pdf']) then raise exception 'FAIL: private archive bucket constraints missing'; end if;
 select count(*) into v_count from pg_trigger t join pg_class c on c.oid=t.tgrelid
 where c.relname in('eudr_shipment_events','eudr_shipment_dossier_archives','eudr_shipment_dossier_archive_events')
 and t.tgname in('eudr_shipment_events_immutable','eudr_shipment_dossier_archives_immutable','eudr_shipment_dossier_archive_events_immutable') and not t.tgisinternal;
 if v_count<>3 then raise exception 'FAIL: append-only audit/archives triggers missing'; end if;
 if not exists(select 1 from pg_policies where schemaname='public' and tablename='eudr_shipment_dossier_archives' and policyname='eudr_shipment_dossier_archive_owner_read' and qual like '%owner_id%auth.uid%') then raise exception 'FAIL: archive owner read policy missing'; end if;

 v_previous:=coalesce(current_setting('request.jwt.claim.role',true),'');
 v_previous_claims:=coalesce(current_setting('request.jwt.claims',true),'');
 perform set_config('request.jwt.claim.role','authenticated',true);
 perform set_config('request.jwt.claims','{"role":"authenticated"}',true);
 begin
  perform public.eudr_register_shipment_dossier_archive_service(null,null,null,null,null,null,null,null);
  raise exception 'FAIL: authenticated claim executed archive registration RPC';
 exception when others then
  if sqlerrm not like '%service_role_required%' then raise; end if;
 end;
 begin
  perform public.eudr_get_shipment_lineage_service(null,null);
  raise exception 'FAIL: authenticated claim executed shipment lineage RPC';
 exception when others then
  if sqlerrm not like '%service_role_required%' then raise; end if;
 end;
 begin
  perform public.eudr_record_shipment_dossier_archive_access_service(null,null,'access_link_issued');
  raise exception 'FAIL: authenticated claim executed archive access RPC';
 exception when others then
  if sqlerrm not like '%service_role_required%' then raise; end if;
 end;
 perform set_config('request.jwt.claim.role','service_role',true);
 perform set_config('request.jwt.claims','{"role":"service_role"}',true);
 begin
  perform public.eudr_get_shipment_lineage_service('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002');
  raise exception 'FAIL: nonexistent/non-owned shipment returned lineage';
 exception when others then
  if sqlerrm not like '%shipment_not_found_or_forbidden%' then raise; end if;
 end;
 begin
  perform public.eudr_register_shipment_dossier_archive_service('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000003.pdf','test.pdf',10,repeat('a',64),'{"shipment":{"id":"00000000-0000-4000-8000-000000000002"}}',repeat('b',64));
  raise exception 'FAIL: non-owned shipment dossier was registered';
 exception when others then
  if sqlerrm not like '%shipment_not_found_or_forbidden%' then raise; end if;
 end;
 perform set_config('request.jwt.claim.role',v_previous,true);
 perform set_config('request.jwt.claims',v_previous_claims,true);
 raise notice 'PASS: EUDR-1.12.2 RLS, direct-write denial, private PDF bucket, immutable records, owner policy and authenticated-claim RPC denial';
end $$;
