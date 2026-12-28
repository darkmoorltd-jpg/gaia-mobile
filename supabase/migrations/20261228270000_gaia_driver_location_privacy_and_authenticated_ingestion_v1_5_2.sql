-- GAIA Driver v1.5.2: location privacy, authenticated ingestion and idempotency
alter table public.driver_locations
  add column if not exists client_event_id text,
  add column if not exists received_at timestamptz not null default now();

create unique index if not exists driver_locations_driver_event_uidx
  on public.driver_locations(driver_id, client_event_id)
  where client_event_id is not null;

drop policy if exists loc_read on public.driver_locations;
drop policy if exists read_locs on public.driver_locations;
drop policy if exists insert_locs on public.driver_locations;
drop policy if exists loc_insert on public.driver_locations;

revoke all on table public.driver_locations from anon;
revoke insert, update, delete, truncate, references, trigger on table public.driver_locations from authenticated;
grant select on table public.driver_locations to authenticated;

create policy driver_locations_select_owner_or_admin
  on public.driver_locations for select to authenticated
  using (auth.uid() = driver_id or public.is_admin());

create or replace function public.gaia_record_driver_location(
  p_lat numeric, p_lon numeric, p_accuracy_m numeric, p_speed_kmh numeric,
  p_heading_deg numeric, p_recorded_at timestamptz, p_client_event_id text
) returns jsonb
language plpgsql security definer set search_path = ''
as $function$
declare v_driver uuid := auth.uid(); v_batch uuid;
begin
  if v_driver is null then raise exception 'authentication required' using errcode = '42501'; end if;
  if p_lat is null or p_lon is null or p_lat < -90 or p_lat > 90 or p_lon < -180 or p_lon > 180 then raise exception 'invalid coordinates'; end if;
  if p_accuracy_m is null or p_accuracy_m < 0 or p_accuracy_m > 200 then raise exception 'GPS accuracy must be between 0 and 200 metres'; end if;
  if p_recorded_at is null or p_recorded_at > now() + interval '2 minutes' or p_recorded_at < now() - interval '10 minutes' then raise exception 'location timestamp outside accepted online reporting window'; end if;
  if nullif(trim(coalesce(p_client_event_id, '')), '') is null or length(p_client_event_id) > 160 then raise exception 'client event id required'; end if;
  if not exists (select 1 from public.driver_profiles dp where dp.user_id = v_driver and dp.status in ('approved','active')) then raise exception 'driver is not approved or active' using errcode = '42501'; end if;
  if not exists (select 1 from public.driver_shifts ds where ds.driver_id = v_driver and ds.ended_at is null) then raise exception 'no active driver shift' using errcode = '42501'; end if;
  select bm.batch_id into v_batch from public.batch_movements bm where bm.driver_id = v_driver and bm.status = 'in_transit' order by bm.dispatched_at desc nulls last limit 1;
  insert into public.driver_locations (driver_id,batch_id,lat,lon,accuracy_m,speed_kmh,heading_deg,recorded_at,client_event_id)
  values (v_driver,v_batch,p_lat,p_lon,p_accuracy_m,p_speed_kmh,p_heading_deg,p_recorded_at,p_client_event_id)
  on conflict (driver_id,client_event_id) where client_event_id is not null do nothing;
  return jsonb_build_object('ok',true,'batch_id',v_batch,'duplicate_safe',true);
end;
$function$;
revoke all on function public.gaia_record_driver_location(numeric,numeric,numeric,numeric,numeric,timestamptz,text) from public,anon;
grant execute on function public.gaia_record_driver_location(numeric,numeric,numeric,numeric,numeric,timestamptz,text) to authenticated;