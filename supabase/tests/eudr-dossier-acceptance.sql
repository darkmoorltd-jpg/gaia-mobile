-- Read-only EUDR dossier security and schema acceptance checks.
do $$
begin
 if not exists(select 1 from pg_class where oid='public.eudr_due_diligence_dossiers'::regclass and relrowsecurity) then raise exception 'FAIL: dossier RLS disabled'; end if;
 if not exists(select 1 from pg_class where oid='public.eudr_dossier_events'::regclass and relrowsecurity) then raise exception 'FAIL: dossier event RLS disabled'; end if;
 if has_table_privilege('authenticated','public.eudr_due_diligence_dossiers','INSERT') then raise exception 'FAIL: authenticated can insert dossiers directly'; end if;
 if has_table_privilege('authenticated','public.eudr_due_diligence_dossiers','UPDATE') then raise exception 'FAIL: authenticated can update dossiers'; end if;
 if has_table_privilege('authenticated','public.eudr_due_diligence_dossiers','DELETE') then raise exception 'FAIL: authenticated can delete dossiers'; end if;
 if has_table_privilege('authenticated','public.eudr_dossier_events','INSERT') then raise exception 'FAIL: authenticated can insert dossier events directly'; end if;
 if has_table_privilege('authenticated','public.eudr_dossier_events','UPDATE') then raise exception 'FAIL: authenticated can update dossier events'; end if;
 if has_table_privilege('authenticated','public.eudr_dossier_events','DELETE') then raise exception 'FAIL: authenticated can delete dossier events'; end if;
 if has_table_privilege('service_role','public.eudr_dossier_events','INSERT') then raise exception 'FAIL: service_role has direct dossier-event insert privilege'; end if;
 if has_table_privilege('service_role','public.eudr_due_diligence_dossiers','INSERT') then raise exception 'FAIL: service_role has direct dossier insert privilege'; end if;
 if not has_function_privilege('service_role','public.create_eudr_dossier_service(uuid,uuid,uuid,text,jsonb,jsonb,jsonb,uuid)','EXECUTE') then raise exception 'FAIL: service_role cannot execute atomic dossier RPC'; end if;
 if has_function_privilege('authenticated','public.create_eudr_dossier_service(uuid,uuid,uuid,text,jsonb,jsonb,jsonb,uuid)','EXECUTE') then raise exception 'FAIL: authenticated can execute atomic dossier RPC'; end if;
 if not has_function_privilege('service_role','public.record_eudr_dossier_retrieval_service(uuid,uuid)','EXECUTE') then raise exception 'FAIL: service_role cannot append retrieval audit'; end if;
 if has_function_privilege('authenticated','public.record_eudr_dossier_retrieval_service(uuid,uuid)','EXECUTE') then raise exception 'FAIL: authenticated can execute retrieval audit RPC'; end if;
 if not exists(select 1 from pg_trigger where tgname='eudr_dossier_immutable' and not tgisinternal) then raise exception 'FAIL: dossier immutability trigger missing'; end if;
 if not exists(select 1 from pg_trigger where tgname='eudr_dossier_event_immutable' and not tgisinternal) then raise exception 'FAIL: dossier event immutability trigger missing'; end if;
 if not exists(select 1 from pg_indexes where schemaname='public' and indexname='eudr_dossiers_version_scope_uidx') then raise exception 'FAIL: unique dossier version index missing'; end if;
end $$;
select
 (select count(*) from public.eudr_due_diligence_dossiers) as dossiers,
 (select count(*) from public.eudr_dossier_events) as dossier_events,
 (select relrowsecurity from pg_class where oid='public.eudr_due_diligence_dossiers'::regclass) as dossier_rls,
 (select relrowsecurity from pg_class where oid='public.eudr_dossier_events'::regclass) as event_rls;
