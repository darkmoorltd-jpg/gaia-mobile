-- GAIA Driver v1.5.3 schema and policy contract checks.
do $$
begin
  if not exists(select 1 from information_schema.columns where table_schema='public' and table_name='driver_locations' and column_name='is_delayed') then
    raise exception 'missing delayed evidence marker';
  end if;
  if not exists(select 1 from information_schema.columns where table_schema='public' and table_name='warehouse_units' and column_name='geofence_lat')
     or not exists(select 1 from information_schema.columns where table_schema='public' and table_name='warehouse_units' and column_name='geofence_lon')
     or not exists(select 1 from information_schema.columns where table_schema='public' and table_name='warehouse_units' and column_name='geofence_radius_m') then
    raise exception 'warehouse geofence configuration columns missing';
  end if;
  if has_table_privilege('anon','public.driver_locations','insert') then
    raise exception 'anon must not insert driver locations';
  end if;
  if has_table_privilege('authenticated','public.driver_locations','insert') then
    raise exception 'authenticated must use the location RPC, not direct inserts';
  end if;
  if has_function_privilege('anon','public.gaia_record_driver_location(numeric,numeric,numeric,numeric,numeric,timestamptz,text)','execute') then
    raise exception 'anon must not execute location RPC';
  end if;
  if not has_function_privilege('authenticated','public.gaia_record_driver_location(numeric,numeric,numeric,numeric,numeric,timestamptz,text)','execute') then
    raise exception 'authenticated location RPC grant missing';
  end if;
end $$;