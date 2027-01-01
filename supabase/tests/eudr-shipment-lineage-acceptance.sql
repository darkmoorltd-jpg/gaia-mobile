-- EUDR-1.12 structural/security acceptance checks. Run with a privileged SQL test role.
do $$
declare v_count integer; v_bad integer;
begin
 select count(*) into v_count from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where n.nspname='public' and c.relname in('eudr_shipments','eudr_shipment_batch_lines','eudr_shipment_events') and c.relrowsecurity;
 if v_count<>3 then raise exception 'FAIL: shipment tables missing RLS'; end if;
 select count(*) into v_bad from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where n.nspname='public' and c.relname in('eudr_shipments','eudr_shipment_batch_lines','eudr_shipment_events')
 and (has_table_privilege('authenticated',c.oid,'INSERT') or has_table_privilege('authenticated',c.oid,'UPDATE') or has_table_privilege('authenticated',c.oid,'DELETE'));
 if v_bad<>0 then raise exception 'FAIL: authenticated shipment writes remain enabled'; end if;
 select count(*) into v_count from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='public' and p.proname in('eudr_create_shipment_service','eudr_record_shipment_event_service','eudr_get_shipment_lineage_service','eudr_batch_has_authorized_origins_service','eudr_batch_available_quantity_service','eudr_record_batch_transformation_service')
 and p.prosecdef and not has_function_privilege('authenticated',p.oid,'EXECUTE') and has_function_privilege('service_role',p.oid,'EXECUTE')
 and coalesce(array_to_string(p.proconfig,','),'') like '%search_path=pg_catalog, public%';
 if v_count<>6 then raise exception 'FAIL: shipment service RPC security contract incomplete'; end if;
 if not exists(select 1 from pg_indexes where schemaname='public' and indexname='eudr_batch_single_output_lineage') then raise exception 'FAIL: output lineage uniqueness missing'; end if;
 if not exists(select 1 from pg_trigger t join pg_class c on c.oid=t.tgrelid where c.relname='eudr_shipment_events' and t.tgname='eudr_shipment_events_immutable' and not t.tgisinternal) then raise exception 'FAIL: shipment event immutability trigger missing'; end if;
 raise notice 'PASS: EUDR-1.12 RLS, grants, service-only RPCs, fixed search paths, output lineage uniqueness and append-only events';
end $$;