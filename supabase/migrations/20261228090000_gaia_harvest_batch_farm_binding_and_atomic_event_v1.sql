-- GAIA v1 operational integration: bind harvest batches to registered farms and atomically emit the first custody event.
alter table public.batches
  add column if not exists source_farm_id uuid references public.farmer_farms(id) on delete restrict;

create index if not exists batches_source_farm_idx
  on public.batches(source_farm_id)
  where source_farm_id is not null;

create or replace function public.gaia_create_harvest_batch(
  p_batch_code text, p_crop_name text, p_quantity_kg numeric, p_quality_grade text,
  p_moisture_pct numeric, p_location text, p_notes text, p_photos jsonb,
  p_gps_lat numeric, p_gps_lon numeric, p_farm_polygon jsonb,
  p_farm_area_hectares numeric, p_harvest_date date, p_source_farm_id uuid,
  p_idempotency_key text
)
returns uuid
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_batch_id uuid;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_batch_code is null or length(trim(p_batch_code)) = 0 then raise exception 'Batch code is required'; end if;
  if p_quantity_kg is null or p_quantity_kg <= 0 then raise exception 'Harvest quantity must be greater than zero'; end if;
  if p_harvest_date is null or p_harvest_date > current_date then raise exception 'Harvest date is invalid'; end if;
  if p_idempotency_key is null or length(trim(p_idempotency_key)) < 12 then raise exception 'A stable idempotency key is required'; end if;

  -- An offline retry with the same key returns the batch already created.
  select e.batch_id into v_batch_id from public.gaia_supply_chain_events e
  where e.actor_id = v_user_id and e.idempotency_key = p_idempotency_key limit 1;
  if v_batch_id is not null then return v_batch_id; end if;

  if p_source_farm_id is not null and not exists (
    select 1 from public.farmer_farms f where f.id = p_source_farm_id and f.farmer_user_id = v_user_id
  ) then raise exception 'Selected farm does not belong to the authenticated farmer'; end if;

  insert into public.batches (
    batch_code, farmer_id, crop_name, quantity_kg, quality_grade, moisture_pct,
    location, notes, photos, gps_lat, gps_lon, farm_polygon, farm_area_hectares,
    harvest_date, qr_url, status, source_farm_id, eudr_compliant
  ) values (
    trim(p_batch_code), v_user_id, trim(p_crop_name), p_quantity_kg, p_quality_grade,
    p_moisture_pct, nullif(trim(p_location), ''), nullif(trim(p_notes), ''),
    coalesce(p_photos, '[]'::jsonb), p_gps_lat, p_gps_lon, p_farm_polygon,
    p_farm_area_hectares, p_harvest_date, null, 'active', p_source_farm_id, false
  ) returning id into v_batch_id;

  insert into public.gaia_supply_chain_events (
    batch_id, event_type, actor_id, occurred_at, quantity_kg,
    source_system, idempotency_key, metadata
  ) values (
    v_batch_id, 'harvested', v_user_id, (p_harvest_date::timestamp at time zone 'UTC'),
    p_quantity_kg, 'gaia-mobile', p_idempotency_key,
    jsonb_build_object(
      'crop_name', trim(p_crop_name), 'quality_grade', p_quality_grade,
      'moisture_pct', p_moisture_pct, 'source_farm_id', p_source_farm_id,
      'origin_linked', p_source_farm_id is not null, 'gps_lat', p_gps_lat,
      'gps_lon', p_gps_lon, 'farm_polygon_captured', p_farm_polygon is not null,
      'farm_area_hectares', p_farm_area_hectares, 'harvest_date', p_harvest_date,
      'notes', nullif(trim(p_notes), '')
    )
  );
  return v_batch_id;
end;
$$;

revoke all on function public.gaia_create_harvest_batch(text,text,numeric,text,numeric,text,text,jsonb,numeric,numeric,jsonb,numeric,date,uuid,text) from public, anon;
grant execute on function public.gaia_create_harvest_batch(text,text,numeric,text,numeric,text,text,jsonb,numeric,numeric,jsonb,numeric,date,uuid,text) to authenticated;
grant select, insert on public.gaia_supply_chain_events to authenticated;
grant select on public.gaia_supply_chain_partners, public.gaia_supply_chain_locations, public.gaia_batch_participants to authenticated;
grant select, insert on public.gaia_batch_evidence, public.gaia_batch_lineage to authenticated;
