-- GAIA Driver v1.5.4 static security and schema acceptance.
do $$
begin
 if not exists(select 1 from information_schema.tables where table_schema='public' and table_name='gaia_driver_route_baselines') then raise exception 'route baseline table missing'; end if;
 if not exists(select 1 from information_schema.tables where table_schema='public' and table_name='gaia_driver_trajectory_events') then raise exception 'trajectory event table missing'; end if;
 if not (select relrowsecurity from pg_class where oid='public.gaia_driver_route_baselines'::regclass) then raise exception 'route baseline RLS disabled'; end if;
 if not (select relrowsecurity from pg_class where oid='public.gaia_driver_trajectory_events'::regclass) then raise exception 'trajectory event RLS disabled'; end if;
 if has_table_privilege('anon','public.gaia_driver_route_baselines','select') or has_table_privilege('anon','public.gaia_driver_trajectory_events','select') then raise exception 'anon table access must be denied'; end if;
 if has_table_privilege('authenticated','public.gaia_driver_route_baselines','insert') or has_table_privilege('authenticated','public.gaia_driver_trajectory_events','insert') then raise exception 'direct authenticated inserts must be denied'; end if;
 if has_function_privilege('anon','public.gaia_set_driver_route_baseline(uuid,jsonb,text,text)','execute') or has_function_privilege('anon','public.gaia_assess_driver_trajectory(text)','execute') then raise exception 'anon RPC execution must be denied'; end if;
 if not has_function_privilege('authenticated','public.gaia_set_driver_route_baseline(uuid,jsonb,text,text)','execute') or not has_function_privilege('authenticated','public.gaia_assess_driver_trajectory(text)','execute') then raise exception 'authenticated RPC grants missing'; end if;
 if not exists(select 1 from pg_policies where schemaname='public' and tablename='gaia_driver_route_baselines' and policyname='gaia_driver_route_baselines_read') then raise exception 'route baseline read policy missing'; end if;
 if not exists(select 1 from pg_policies where schemaname='public' and tablename='gaia_driver_trajectory_events' and policyname='gaia_driver_trajectory_events_read') then raise exception 'trajectory read policy missing'; end if;
end $$;