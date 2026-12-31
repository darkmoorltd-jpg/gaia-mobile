-- Bridge agent-created farmer_farms into the canonical farm/plot model only after Ministry approval.
-- This keeps pending/rejected boundaries visible to the farmer without treating them as verified satellite assets.

alter table public.farms
  add column if not exists country_code text,
  add column if not exists source_farmer_farm_id uuid;

alter table public.farm_plots
  add column if not exists source_farmer_farm_id uuid;

alter table public.farmer_farms
  add column if not exists satellite_farm_id uuid,
  add column if not exists satellite_plot_id uuid,
  add column if not exists is_archived boolean not null default false;

create unique index if not exists farms_source_farmer_farm_id_uidx
  on public.farms(source_farmer_farm_id) where source_farmer_farm_id is not null;
create unique index if not exists farm_plots_source_farmer_farm_id_uidx
  on public.farm_plots(source_farmer_farm_id) where source_farmer_farm_id is not null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname='farmer_farms_satellite_farm_id_fkey') then
    alter table public.farmer_farms add constraint farmer_farms_satellite_farm_id_fkey
      foreign key (satellite_farm_id) references public.farms(id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname='farmer_farms_satellite_plot_id_fkey') then
    alter table public.farmer_farms add constraint farmer_farms_satellite_plot_id_fkey
      foreign key (satellite_plot_id) references public.farm_plots(id) on delete set null;
  end if;
end $$;

create or replace function gaia_private.sync_farmer_farm_satellite_bridge()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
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
$$;

drop trigger if exists farmer_farm_satellite_bridge on public.farmer_farms;
create trigger farmer_farm_satellite_bridge
after insert or update of boundary_status, polygon_geojson, name, is_archived
on public.farmer_farms
for each row execute function gaia_private.sync_farmer_farm_satellite_bridge();

create or replace function public.gaia_archive_my_farmer_farm(p_farmer_farm_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;

  update public.farmer_farms
  set is_archived = true, updated_at = now()
  where id = p_farmer_farm_id and farmer_user_id = auth.uid() and is_archived = false;

  if not found then
    raise exception 'Farm not found or not owned by the authenticated farmer' using errcode='42501';
  end if;

  return jsonb_build_object('ok', true, 'farm_id', p_farmer_farm_id, 'status', 'archived');
end;
$$;

revoke all on function public.gaia_archive_my_farmer_farm(uuid) from public, anon;
grant execute on function public.gaia_archive_my_farmer_farm(uuid) to authenticated;
revoke all on function gaia_private.sync_farmer_farm_satellite_bridge() from public, anon, authenticated;

create or replace function public.gaia_list_accessible_farm_plots(p_farmer_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_result jsonb;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='42501'; end if;

  if p_farmer_id is not null and not (
    v_actor = p_farmer_id
    or public.is_admin()
    or exists (
      select 1 from public.agents a
      join public.farmer_registry fr on fr.registered_by_agent = a.user_id
      where a.user_id = v_actor and a.status = 'active' and fr.user_id = p_farmer_id
    )
  ) then
    raise exception 'Not authorised to view this farmer farms' using errcode='42501';
  end if;

  select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc),'[]'::jsonb)
  into v_result
  from (
    select
      fp.id as plot_id, fp.farm_id, fp.farmer_id, fp.source_farmer_farm_id, fp.plot_name, fp.crop,
      fp.polygon, fp.area_hectares, fp.perimeter_m, fp.centroid_lat, fp.centroid_lon,
      fp.soil_quality_score, fp.soil_ph, fp.soil_texture_class,
      fp.soil_organic_carbon, fp.soil_nitrogen, fp.status, fp.created_at,
      f.name as farm_name, f.user_id as farm_user_id, f.state, f.lga, f.community,
      f.ward, f.country_code
    from public.farm_plots fp
    join public.farms f on f.id = fp.farm_id
    left join public.farmer_registry fr on fr.user_id = f.user_id
    where fp.status = 'active' and fp.is_active = true
      and (
        (p_farmer_id is not null and (fp.farmer_id = p_farmer_id or f.user_id = p_farmer_id))
        or
        (p_farmer_id is null and (
          fp.farmer_id = v_actor
          or f.user_id = v_actor
          or (fr.registered_by_agent = v_actor and exists (
            select 1 from public.agents a where a.user_id = v_actor and a.status = 'active'
          ))
        ))
      )
  ) t;
  return v_result;
end;
$$;

create or replace function public.gaia_get_accessible_farm_plot(p_plot_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_result jsonb;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='42501'; end if;
  select to_jsonb(t) into v_result
  from (
    select
      fp.id as plot_id, fp.farm_id, fp.farmer_id, fp.source_farmer_farm_id, fp.plot_name, fp.crop,
      fp.polygon, fp.area_hectares, fp.perimeter_m, fp.centroid_lat, fp.centroid_lon,
      fp.soil_quality_score, fp.soil_ph, fp.soil_texture_class,
      fp.soil_organic_carbon, fp.soil_nitrogen, fp.status,
      f.name as farm_name, f.user_id as farm_user_id, f.state, f.lga, f.community,
      f.ward, f.country_code
    from public.farm_plots fp
    join public.farms f on f.id = fp.farm_id
    left join public.farmer_registry fr on fr.user_id = f.user_id
    where fp.id = p_plot_id
      and fp.status = 'active' and fp.is_active = true
      and (
        f.user_id = v_actor
        or fp.farmer_id = v_actor
        or public.is_admin()
        or public.is_ministry()
        or (fr.registered_by_agent = v_actor and exists (
          select 1 from public.agents a where a.user_id = v_actor and a.status = 'active'
        ))
      )
  ) t;
  if v_result is null then raise exception 'Farm plot not found or access denied' using errcode='42501'; end if;
  return v_result;
end;
$$;

revoke all on function public.gaia_list_accessible_farm_plots(uuid) from public, anon;
grant execute on function public.gaia_list_accessible_farm_plots(uuid) to authenticated;
revoke all on function public.gaia_get_accessible_farm_plot(uuid) from public, anon;
grant execute on function public.gaia_get_accessible_farm_plot(uuid) to authenticated;

update public.farmer_farms
set boundary_status = boundary_status
where boundary_status = 'approved' and is_archived = false;
