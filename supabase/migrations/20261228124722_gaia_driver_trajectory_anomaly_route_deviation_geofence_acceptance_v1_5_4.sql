-- GAIA Driver v1.5.4: trajectory anomaly detection, route deviation and advisory geofence.
create table if not exists public.gaia_driver_route_baselines (
 id uuid primary key default gen_random_uuid(),
 movement_id uuid not null unique references public.batch_movements(id) on delete restrict,
 driver_id uuid not null, waypoints jsonb not null, route_source text not null,
 source_reference text not null, created_by uuid not null, created_at timestamptz not null default now(), active boolean not null default true,
 constraint gaia_route_waypoints_array check(jsonb_typeof(waypoints)='array' and jsonb_array_length(waypoints) between 2 and 500),
 constraint gaia_route_source_check check(route_source in ('verified_provider','dispatcher_verified')),
 constraint gaia_route_reference_check check(length(trim(source_reference)) between 8 and 500)
);
create index if not exists gaia_driver_route_baselines_driver_idx on public.gaia_driver_route_baselines(driver_id,active);
create table if not exists public.gaia_driver_trajectory_events (
 id uuid primary key default gen_random_uuid(), movement_id uuid not null references public.batch_movements(id) on delete restrict,
 driver_id uuid not null, location_id bigint references public.driver_locations(id) on delete restrict,
 event_type text not null check(event_type in ('route_deviation','implausible_speed','geofence_candidate')),
 severity text not null check(severity in ('info','warning','high')), measured_value numeric, threshold_value numeric,
 evidence jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);
create index if not exists gaia_driver_trajectory_events_movement_idx on public.gaia_driver_trajectory_events(movement_id,created_at desc);
alter table public.gaia_driver_route_baselines enable row level security;
alter table public.gaia_driver_trajectory_events enable row level security;
drop policy if exists gaia_driver_route_baselines_read on public.gaia_driver_route_baselines;
create policy gaia_driver_route_baselines_read on public.gaia_driver_route_baselines for select to authenticated using(driver_id=(select auth.uid()) or public.is_admin());
drop policy if exists gaia_driver_trajectory_events_read on public.gaia_driver_trajectory_events;
create policy gaia_driver_trajectory_events_read on public.gaia_driver_trajectory_events for select to authenticated using(driver_id=(select auth.uid()) or public.is_admin());
revoke all on public.gaia_driver_route_baselines,public.gaia_driver_trajectory_events from anon,authenticated;
grant select on public.gaia_driver_route_baselines,public.gaia_driver_trajectory_events to authenticated;
create or replace function public.gaia_set_driver_route_baseline(p_movement_id uuid,p_waypoints jsonb,p_route_source text,p_source_reference text)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid; v_driver uuid; v_item jsonb;
begin
 if auth.uid() is null or not public.is_admin() then raise exception 'admin authorization required' using errcode='42501'; end if;
 if p_movement_id is null or coalesce(jsonb_typeof(p_waypoints),'null')<>'array' or jsonb_array_length(p_waypoints)<2 or jsonb_array_length(p_waypoints)>500 then raise exception 'route requires 2 to 500 ordered waypoints'; end if;
 if p_route_source not in ('verified_provider','dispatcher_verified') or length(trim(coalesce(p_source_reference,'')))<8 then raise exception 'route provenance and source reference are required'; end if;
 for v_item in select value from jsonb_array_elements(p_waypoints) loop
  if not(v_item ? 'lat' and v_item ? 'lon') or (v_item->>'lat') !~ '^-?[0-9]+(\.[0-9]+)?$' or (v_item->>'lon') !~ '^-?[0-9]+(\.[0-9]+)?$'
  or (v_item->>'lat')::numeric not between -90 and 90 or (v_item->>'lon')::numeric not between -180 and 180 then raise exception 'invalid route waypoint'; end if;
 end loop;
 select driver_id into v_driver from public.batch_movements where id=p_movement_id and status in ('assigned','in_transit');
 if v_driver is null then raise exception 'movement not assigned or in transit'; end if;
 insert into public.gaia_driver_route_baselines(movement_id,driver_id,waypoints,route_source,source_reference,created_by,active)
 values(p_movement_id,v_driver,p_waypoints,p_route_source,p_source_reference,auth.uid(),true)
 on conflict(movement_id) do update set waypoints=excluded.waypoints,route_source=excluded.route_source,source_reference=excluded.source_reference,created_by=excluded.created_by,created_at=now(),active=true
 returning id into v_id; return v_id;
end $$;
create or replace function public.gaia_assess_driver_trajectory(p_client_event_id text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 v_driver uuid:=auth.uid(); v_loc public.driver_locations%rowtype; v_prev public.driver_locations%rowtype; v_move uuid; v_route public.gaia_driver_route_baselines%rowtype;
 v_point jsonb; v_next jsonb; v_count int; v_idx int:=0; v_lat numeric; v_lon numeric; v_lat1 numeric; v_lon1 numeric; v_lat2 numeric; v_lon2 numeric;
 v_px numeric; v_py numeric; v_ax numeric; v_ay numeric; v_bx numeric; v_by numeric; v_dx numeric; v_dy numeric; v_t numeric; v_dist numeric; v_min numeric:=null;
 v_speed numeric; v_route_flag boolean:=false; v_speed_flag boolean:=false;
begin
 if v_driver is null then raise exception 'authentication required' using errcode='42501'; end if;
 select * into v_loc from public.driver_locations where driver_id=v_driver and client_event_id=p_client_event_id;
 if not found then raise exception 'location event not found'; end if;
 if v_loc.is_delayed or v_loc.accuracy_m>50 then return jsonb_build_object('assessed',false,'reason','delayed_or_low_quality_gps'); end if;
 select bm.id into v_move from public.batch_movements bm where bm.driver_id=v_driver and bm.status='in_transit' order by bm.dispatched_at desc nulls last limit 1;
 if v_move is null then return jsonb_build_object('assessed',false,'reason','no_active_movement'); end if;
 select * into v_prev from public.driver_locations dl where dl.driver_id=v_driver and dl.id<>v_loc.id and dl.recorded_at<v_loc.recorded_at and dl.is_delayed=false and dl.accuracy_m<=50 order by dl.recorded_at desc limit 1;
 if v_prev.id is not null and v_loc.recorded_at-v_prev.recorded_at between interval '1 second' and interval '15 minutes' then
  v_speed:=(6371000*2*asin(sqrt(power(sin(radians((v_loc.lat-v_prev.lat)/2)),2)+cos(radians(v_prev.lat))*cos(radians(v_loc.lat))*power(sin(radians((v_loc.lon-v_prev.lon)/2)),2))))/1000/extract(epoch from(v_loc.recorded_at-v_prev.recorded_at))*3600;
  if v_speed>160 then v_speed_flag:=true; insert into public.gaia_driver_trajectory_events(movement_id,driver_id,location_id,event_type,severity,measured_value,threshold_value,evidence)
  values(v_move,v_driver,v_loc.id,'implausible_speed','high',round(v_speed,2),160,jsonb_build_object('previous_location_id',v_prev.id,'interval_seconds',extract(epoch from(v_loc.recorded_at-v_prev.recorded_at)))); end if;
 end if;
 select * into v_route from public.gaia_driver_route_baselines where movement_id=v_move and active=true;
 if v_route.id is not null then
  v_lat:=v_loc.lat; v_lon:=v_loc.lon; v_px:=v_lon*cos(radians(v_lat))*111320; v_py:=v_lat*110540; v_count:=jsonb_array_length(v_route.waypoints);
  for v_idx in 0..v_count-2 loop
   v_point:=v_route.waypoints->v_idx; v_next:=v_route.waypoints->(v_idx+1); v_lat1:=(v_point->>'lat')::numeric; v_lon1:=(v_point->>'lon')::numeric; v_lat2:=(v_next->>'lat')::numeric; v_lon2:=(v_next->>'lon')::numeric;
   v_ax:=v_lon1*cos(radians(v_lat))*111320; v_ay:=v_lat1*110540; v_bx:=v_lon2*cos(radians(v_lat))*111320; v_by:=v_lat2*110540; v_dx:=v_bx-v_ax; v_dy:=v_by-v_ay;
   if v_dx*v_dx+v_dy*v_dy=0 then v_t:=0; else v_t:=greatest(0,least(1,((v_px-v_ax)*v_dx+(v_py-v_ay)*v_dy)/(v_dx*v_dx+v_dy*v_dy))); end if;
   v_dist:=sqrt(power(v_px-(v_ax+v_t*v_dx),2)+power(v_py-(v_ay+v_t*v_dy),2)); if v_min is null or v_dist<v_min then v_min:=v_dist; end if;
  end loop;
  if v_min>500 then v_route_flag:=true; insert into public.gaia_driver_trajectory_events(movement_id,driver_id,location_id,event_type,severity,measured_value,threshold_value,evidence)
  values(v_move,v_driver,v_loc.id,'route_deviation','warning',round(v_min,2),500,jsonb_build_object('route_baseline_id',v_route.id,'route_source',v_route.route_source,'gps_accuracy_m',v_loc.accuracy_m)); end if;
 end if;
 if exists(select 1 from public.batch_movements bm join public.warehouse_units wu on wu.id=bm.warehouse_unit_id where bm.id=v_move and wu.geofence_lat is not null and wu.geofence_lon is not null and wu.geofence_radius_m is not null
 and 6371000*2*asin(sqrt(power(sin(radians((wu.geofence_lat-v_loc.lat)/2)),2)+cos(radians(v_loc.lat))*cos(radians(wu.geofence_lat))*power(sin(radians((wu.geofence_lon-v_loc.lon)/2)),2)))<=wu.geofence_radius_m) then
  insert into public.gaia_driver_trajectory_events(movement_id,driver_id,location_id,event_type,severity,evidence)
  select v_move,v_driver,v_loc.id,'geofence_candidate','info',jsonb_build_object('requires_independent_receiver_acceptance',true)
  where not exists(select 1 from public.gaia_driver_trajectory_events e where e.location_id=v_loc.id and e.event_type='geofence_candidate');
 end if;
 return jsonb_build_object('assessed',true,'route_configured',v_route.id is not null,'route_distance_m',case when v_min is null then null else round(v_min)::int end,
 'route_deviation',v_route_flag,'implausible_speed',v_speed_flag,'speed_kmh',case when v_speed is null then null else round(v_speed,2) end,'geofence_is_advisory',true);
end $$;
revoke all on function public.gaia_set_driver_route_baseline(uuid,jsonb,text,text) from public,anon,authenticated;
grant execute on function public.gaia_set_driver_route_baseline(uuid,jsonb,text,text) to authenticated;
revoke all on function public.gaia_assess_driver_trajectory(text) from public,anon,authenticated;
grant execute on function public.gaia_assess_driver_trajectory(text) to authenticated;
