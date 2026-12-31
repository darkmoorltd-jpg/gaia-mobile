-- Make every agent-created farmer_farms record discoverable in My Farms.
-- Create a parent farms row as soon as the farm record exists. Only publish a farm_plots
-- geometry record to satellite analysis after Ministry boundary approval.
create or replace function gaia_private.sync_farmer_farm_satellite_bridge()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $function$
declare
  v_geom public.geometry;
  v_area numeric(14,4);
  v_perimeter numeric(14,2);
  v_centroid public.geometry;
  v_farm_id uuid;
  v_plot_id uuid;
  v_state text;
  v_lga text;
  v_community text;
  v_ward text;
  v_crop text;
  v_country_code text;
begin
  select fr.state, fr.lga, fr.community, fr.ward,
         coalesce(nullif(fr.primary_crops,''), nullif(fr.crop,'')),
         coalesce(up.operating_country_code, up.country_code, up.residence_country_code)
    into v_state, v_lga, v_community, v_ward, v_crop, v_country_code
  from public.farmer_registry fr
  left join public.user_profiles up on up.user_id = fr.user_id
  where fr.user_id = new.farmer_user_id;

  -- Keep archived source records and satellite history, but remove them from active
  -- farm discovery and active plot analysis.
  if new.is_archived then
    if new.satellite_plot_id is not null then
      update public.farm_plots
      set status = 'archived', is_active = false, updated_at = now()
      where id = new.satellite_plot_id;
    end if;
    return new;
  end if;

  -- Every agent-created farm gets a canonical farms.id immediately, even before
  -- boundary capture or Ministry approval. This makes it discoverable in My Farms.
  if new.boundary_status <> 'approved' then
    insert into public.farms (
      user_id, name, crop, boundary, area_hectares, perimeter_m,
      centroid_lat, centroid_lng, polygon, completed,
      state, lga, community, ward, country_code, source_farmer_farm_id
    ) values (
      new.farmer_user_id, new.name, v_crop, null, null, null,
      null, null, null, false,
      v_state, v_lga, v_community, v_ward, v_country_code, new.id
    )
    on conflict (source_farmer_farm_id) where source_farmer_farm_id is not null
    do update set
      user_id = excluded.user_id,
      name = excluded.name,
      crop = excluded.crop,
      boundary = null,
      area_hectares = null,
      perimeter_m = null,
      centroid_lat = null,
      centroid_lng = null,
      polygon = null,
      completed = false,
      state = excluded.state,
      lga = excluded.lga,
      community = excluded.community,
      ward = excluded.ward,
      country_code = excluded.country_code,
      updated_at = now()
    returning id into v_farm_id;

    if new.satellite_plot_id is not null then
      update public.farm_plots
      set status = 'archived', is_active = false, updated_at = now()
      where id = new.satellite_plot_id;
    end if;

    update public.farmer_farms
    set satellite_farm_id = v_farm_id,
        updated_at = now()
    where id = new.id;
    return new;
  end if;

  if new.polygon_geojson is null or jsonb_typeof(new.polygon_geojson) <> 'object'
     or new.polygon_geojson->>'type' <> 'Polygon' then
    raise exception 'Approved farm requires a valid GeoJSON Polygon' using errcode='23514';
  end if;

  v_geom := public.ST_SetSRID(public.ST_Force2D(public.ST_GeomFromGeoJSON(new.polygon_geojson::text)),4326);
  if public.ST_IsEmpty(v_geom) or not public.ST_IsValid(v_geom)
     or not public.ST_IsClosed(public.ST_ExteriorRing(v_geom))
     or public.ST_NPoints(v_geom) < 4 then
    raise exception 'Approved farm polygon is invalid or open' using errcode='23514';
  end if;

  v_area := (public.ST_Area(v_geom::public.geography) / 10000.0)::numeric(14,4);
  if v_area < 0.01 or v_area > 10000 then
    raise exception 'Approved farm area is outside the supported range' using errcode='23514';
  end if;
  v_perimeter := public.ST_Perimeter(v_geom::public.geography)::numeric(14,2);
  v_centroid := public.ST_Centroid(v_geom);

  insert into public.farms (
    user_id, name, crop, boundary, area_hectares, perimeter_m,
    centroid_lat, centroid_lng, polygon, completed,
    state, lga, community, ward, country_code, source_farmer_farm_id
  ) values (
    new.farmer_user_id, new.name, v_crop, new.polygon_geojson, v_area, v_perimeter,
    public.ST_Y(v_centroid), public.ST_X(v_centroid), v_geom, true,
    v_state, v_lga, v_community, v_ward, v_country_code, new.id
  )
  on conflict (source_farmer_farm_id) where source_farmer_farm_id is not null
  do update set
    user_id = excluded.user_id,
    name = excluded.name,
    crop = excluded.crop,
    boundary = excluded.boundary,
    area_hectares = excluded.area_hectares,
    perimeter_m = excluded.perimeter_m,
    centroid_lat = excluded.centroid_lat,
    centroid_lng = excluded.centroid_lng,
    polygon = excluded.polygon,
    completed = true,
    state = excluded.state,
    lga = excluded.lga,
    community = excluded.community,
    ward = excluded.ward,
    country_code = excluded.country_code,
    updated_at = now()
  returning id into v_farm_id;

  insert into public.farm_plots (
    farm_id, farmer_id, created_by, plot_name, polygon, crop, area_hectares,
    perimeter_m, perimeter_meters, centroid_lat, centroid_lon,
    vertices_count, status, is_active, source_farmer_farm_id
  ) values (
    v_farm_id, new.farmer_user_id, new.created_by_agent, new.name, new.polygon_geojson, v_crop, v_area,
    v_perimeter, v_perimeter, public.ST_Y(v_centroid), public.ST_X(v_centroid),
    public.ST_NPoints(v_geom), 'active', true, new.id
  )
  on conflict (source_farmer_farm_id) where source_farmer_farm_id is not null
  do update set
    farm_id = excluded.farm_id,
    farmer_id = excluded.farmer_id,
    created_by = excluded.created_by,
    plot_name = excluded.plot_name,
    polygon = excluded.polygon,
    crop = excluded.crop,
    area_hectares = excluded.area_hectares,
    perimeter_m = excluded.perimeter_m,
    perimeter_meters = excluded.perimeter_meters,
    centroid_lat = excluded.centroid_lat,
    centroid_lon = excluded.centroid_lon,
    vertices_count = excluded.vertices_count,
    status = 'active',
    is_active = true,
    updated_at = now()
  returning id into v_plot_id;

  update public.farmer_farms
  set satellite_farm_id = v_farm_id,
      satellite_plot_id = v_plot_id,
      updated_at = now()
  where id = new.id;

  return new;
end;
$function$;

-- Backfill all existing non-archived agent-created farm records through the same
-- bridge so old registrations also receive a canonical satellite farm identifier.
update public.farmer_farms
set name = name
where is_archived = false
  and satellite_farm_id is null;
