-- EUDR-1.13 schema/security contract. Read-only assertions; creates no records.
do $$
declare v_count integer; v_def text;
begin
 select count(*) into v_count
 from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where n.nspname='public' and c.relname in('eudr_regulatory_dds','eudr_regulatory_dds_events') and c.relrowsecurity;
 if v_count<>2 then raise exception 'FAIL: DDS tables must both have RLS enabled'; end if;

 if has_table_privilege('authenticated','public.eudr_regulatory_dds','INSERT')
 or has_table_privilege('authenticated','public.eudr_regulatory_dds','UPDATE')
 or has_table_privilege('authenticated','public.eudr_regulatory_dds','DELETE')
 or has_table_privilege('authenticated','public.eudr_regulatory_dds_events','INSERT')
 or has_table_privilege('authenticated','public.eudr_regulatory_dds_events','UPDATE')
 or has_table_privilege('authenticated','public.eudr_regulatory_dds_events','DELETE') then
  raise exception 'FAIL: authenticated direct DDS writes are prohibited';
 end if;

 if not has_table_privilege('service_role','public.eudr_regulatory_dds','INSERT')
 or not has_table_privilege('service_role','public.eudr_regulatory_dds','UPDATE')
 or not has_table_privilege('service_role','public.eudr_regulatory_dds_events','INSERT') then
  raise exception 'FAIL: service role DDS write grants missing';
 end if;

 select count(*) into v_count from pg_trigger t
 join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace
 where n.nspname='public' and c.relname='eudr_regulatory_dds_events'
 and t.tgname='eudr_regulatory_dds_events_immutable' and not t.tgisinternal;
 if v_count<>1 then raise exception 'FAIL: DDS event append-only trigger missing'; end if;

 select count(*) into v_count from pg_trigger t
 join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace
 where n.nspname='public' and c.relname='eudr_regulatory_dds'
 and t.tgname in('eudr_regulatory_dds_update_guard','eudr_regulatory_dds_audit') and not t.tgisinternal;
 if v_count<>2 then raise exception 'FAIL: DDS transition guard or audit trigger missing'; end if;

 select pg_get_functiondef('public.guard_eudr_regulatory_dds_update()'::regprocedure) into v_def;
 if position('validated' in v_def)=0 or position('Terminal EUDR DDS records are immutable' in v_def)=0 then
  raise exception 'FAIL: DDS state-transition and terminal immutability guard missing';
 end if;
 raise notice 'PASS: DDS RLS, service-only writes, append-only events, audit and lifecycle guards';
end $$;
