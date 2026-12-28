-- GAIA Driver v1.5.5 static database contract checks.
do $$
declare v_count integer; v_def text;
begin
 if to_regclass('public.gaia_driver_route_baseline_audit') is null then raise exception 'route baseline audit table missing'; end if;
 if to_regclass('public.gaia_warehouse_geofence_audit') is null then raise exception 'warehouse geofence audit table missing'; end if;
 if not (select relrowsecurity from pg_class where oid='public.gaia_driver_route_baseline_audit'::regclass) then raise exception 'route audit RLS disabled'; end if;
 if not (select relrowsecurity from pg_class where oid='public.gaia_warehouse_geofence_audit'::regclass) then raise exception 'geofence audit RLS disabled'; end if;
 if to_regprocedure('public.gaia_set_driver_route_baseline(uuid,jsonb,text,text)') is not null then raise exception 'unaudited legacy route RPC still exists'; end if;
 if to_regprocedure('public.gaia_set_driver_route_baseline(uuid,jsonb,text,text,text)') is null then raise exception 'audited route RPC missing'; end if;
 if has_function_privilege('anon','public.gaia_set_driver_route_baseline(uuid,jsonb,text,text,text)','execute') then raise exception 'anon can execute route setter'; end if;
 if has_function_privilege('anon','public.gaia_set_warehouse_geofence(uuid,numeric,numeric,integer,text,text,text)','execute') then raise exception 'anon can execute geofence setter'; end if;
 if has_function_privilege('anon','public.gaia_disable_warehouse_geofence(uuid,text)','execute') then raise exception 'anon can disable geofence'; end if;
 if not has_function_privilege('authenticated','public.gaia_set_driver_route_baseline(uuid,jsonb,text,text,text)','execute') then raise exception 'authenticated route RPC grant missing'; end if;
 if not has_function_privilege('authenticated','public.gaia_set_warehouse_geofence(uuid,numeric,numeric,integer,text,text,text)','execute') then raise exception 'authenticated geofence RPC grant missing'; end if;
 if not exists(select 1 from pg_trigger where tgrelid='public.warehouse_units'::regclass and tgname='gaia_warehouse_geofence_admin_guard' and not tgisinternal) then raise exception 'geofence write guard missing'; end if;
 if not exists(select 1 from pg_trigger where tgrelid='public.gaia_driver_route_baseline_audit'::regclass and tgname='gaia_route_audit_immutable' and not tgisinternal) then raise exception 'route audit immutability trigger missing'; end if;
 if not exists(select 1 from pg_trigger where tgrelid='public.gaia_warehouse_geofence_audit'::regclass and tgname='gaia_geofence_audit_immutable' and not tgisinternal) then raise exception 'geofence audit immutability trigger missing'; end if;
 select pg_get_functiondef('public.gaia_set_warehouse_geofence(uuid,numeric,numeric,integer,text,text,text)'::regprocedure) into v_def;
 if position('verification_status' in v_def)=0 or position('verified_at' in v_def)=0 then raise exception 'geofence setter lacks verified warehouse gate'; end if;
 if position('auth.uid()' in v_def)=0 or position('is_admin' in v_def)=0 then raise exception 'geofence setter lacks authenticated admin gate'; end if;
 raise notice 'GAIA Driver v1.5.5 static contract checks passed; no physical journey acceptance was performed.';
end $$;

-- Operational readiness snapshot only. Zero rows is an expected blocker, not a test fixture.
select
 (select count(*) from public.gaia_driver_route_baselines where active) as active_route_baselines,
 (select count(*) from public.warehouse_units where geofence_lat is not null and geofence_lon is not null and geofence_radius_m is not null) as configured_warehouse_geofences,
 (select count(*) from public.batch_movements where status='in_transit' and driver_id is not null) as active_driver_movements,
 (select count(*) from public.gaia_driver_trajectory_events) as trajectory_events;
