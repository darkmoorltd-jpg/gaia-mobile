-- GAIA Driver v1.5.3: Offline journey recovery and advisory warehouse geofence.
-- Applied to production as migration 20261228124409.
alter table public.driver_locations add column if not exists is_delayed boolean not null default false;
alter table public.warehouse_units
  add column if not exists geofence_lat numeric,
  add column if not exists geofence_lon numeric,
  add column if not exists geofence_radius_m integer;
do $$
begin
  if not exists (select 1 from pg_constraint where conname='warehouse_units_geofence_lat_check') then
    alter table public.warehouse_units add constraint warehouse_units_geofence_lat_check check (geofence_lat is null or geofence_lat between -90 and 90);
  end if;
  if not exists (select 1 from pg_constraint where conname='warehouse_units_geofence_lon_check') then
    alter table public.warehouse_units add constraint warehouse_units_geofence_lon_check check (geofence_lon is null or geofence_lon between -180 and 180);
  end if;
  if not exists (select 1 from pg_constraint where conname='warehouse_units_geofence_radius_check') then
    alter table public.warehouse_units add constraint warehouse_units_geofence_radius_check check (geofence_radius_m is null or geofence_radius_m between 25 and 1000);
  end if;
end $$;
create index if not exists driver_locations_driver_recorded_at_idx on public.driver_locations(driver_id,recorded_at desc);
create or replace function public.gaia_record_driver_location(
 p_lat numeric,p_lon numeric,p_accuracy_m numeric,p_speed_kmh numeric,p_heading_deg numeric,
 p_recorded_at timestamptz,p_client_event_id text
) returns jsonb language plpgsql security definer set search_path=''
as $function$
declare
 v_driver uuid:=auth.uid(); v_batch uuid; v_unit uuid; v_unit_lat numeric; v_unit_lon numeric;
 v_radius integer; v_distance numeric; v_delayed boolean;
begin
 if v_driver is null then raise exception 'authentication required' using errcode='42501'; end if;
 if p_lat is null or p_lon is null or p_lat < -90 or p_lat > 90 or p_lon < -180 or p_lon > 180 then raise exception 'invalid coordinates'; end if;
 if p_accuracy_m is null or p_accuracy_m < 0 or p_accuracy_m > 200 then raise exception 'GPS accuracy must be between 0 and 200 metres'; end if;
 if p_speed_kmh is not null and (p_speed_kmh < 0 or p_speed_kmh > 250) then raise exception 'invalid speed'; end if;
 if p_heading_deg is not null and (p_heading_deg < 0 or p_heading_deg >= 360) then raise exception 'invalid heading'; end if;
 if p_recorded_at is null or p_recorded_at > now()+interval '2 minutes' or p_recorded_at < now()-interval '24 hours' then raise exception 'location timestamp outside 24-hour recovery window'; end if;
 if nullif(trim(coalesce(p_client_event_id,'')),'') is null or length(p_client_event_id)>160 then raise exception 'client event id required'; end if;
 if not exists(select 1 from public.driver_profiles dp where dp.user_id=v_driver and dp.status in ('approved','active')) then raise exception 'driver is not approved or active' using errcode='42501'; end if;
 if not exists(select 1 from public.driver_shifts ds where ds.driver_id=v_driver and ds.ended_at is null) then raise exception 'no active driver shift' using errcode='42501'; end if;
 select bm.batch_id,bm.warehouse_unit_id into v_batch,v_unit from public.batch_movements bm
 where bm.driver_id=v_driver and bm.status='in_transit' order by bm.dispatched_at desc nulls last limit 1;
 v_delayed:=p_recorded_at < now()-interval '10 minutes';
 insert into public.driver_locations(driver_id,batch_id,lat,lon,accuracy_m,speed_kmh,heading_deg,recorded_at,client_event_id,is_delayed)
 values(v_driver,v_batch,p_lat,p_lon,p_accuracy_m,p_speed_kmh,p_heading_deg,p_recorded_at,p_client_event_id,v_delayed)
 on conflict(driver_id,client_event_id) where client_event_id is not null do nothing;
 if v_unit is not null then select wu.geofence_lat,wu.geofence_lon,wu.geofence_radius_m into v_unit_lat,v_unit_lon,v_radius from public.warehouse_units wu where wu.id=v_unit; end if;
 if v_unit_lat is not null and v_unit_lon is not null and v_radius is not null then
  v_distance:=6371000*2*asin(sqrt(power(sin(radians((v_unit_lat-p_lat)/2)),2)+cos(radians(p_lat))*cos(radians(v_unit_lat))*power(sin(radians((v_unit_lon-p_lon)/2)),2)));
 end if;
 return jsonb_build_object('ok',true,'batch_id',v_batch,'duplicate_safe',true,'delayed_evidence',v_delayed,
 'geofence_configured',v_distance is not null,'geofence_distance_m',case when v_distance is null then null else round(v_distance)::integer end,
 'geofence_candidate',(not v_delayed and p_accuracy_m<=30 and v_distance is not null and v_distance<=v_radius));
end;
$function$;
revoke all on function public.gaia_record_driver_location(numeric,numeric,numeric,numeric,numeric,timestamptz,text) from public,anon;
grant execute on function public.gaia_record_driver_location(numeric,numeric,numeric,numeric,numeric,timestamptz,text) to authenticated;
