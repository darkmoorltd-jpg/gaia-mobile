-- Canonical farmer/agent farm-plot save and list RPCs.
-- A plot gets its own parent farm row so satellite snapshots remain keyed to a real farms.id.
create or replace function public.gaia_save_farm_plot(
  p_plot_id uuid,
  p_farmer_id uuid,
  p_plot_name text,
  p_polygon jsonb,
  p_crop text default null
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_actor uuid := auth.uid();
  v_farm_id uuid;
  v_plot_id uuid;
  v_geom geometry;
  v_area numeric(14,4);
  v_perimeter numeric(14,2);
  v_centroid geometry;
  v_vertices integer;
  v_name text := coalesce(nullif(trim(p_plot_name),''),'My Farm');
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_farmer_id is null then raise exception 'Farmer ID is required' using errcode='22023'; end if;

  if not (
    v_actor = p_farmer_id
    or public.is_admin()
    or exists (
      select 1 from public.agents a
      join public.farmer_registry fr on fr.registered_by_agent = a.user_id
      where a.user_id = v_actor and a.status = 'active' and fr.user_id = p_farmer_id
    )
  ) then
    raise exception 'Not authorised to map this farmer' using errcode='42501';
  end if;

  if p_polygon is null or jsonb_typeof(p_polygon) <> 'object' or p_polygon->>'type' <> 'Polygon' then
    raise exception 'A GeoJSON Polygon is required' using errcode='22023';
  end if;

  v_geom := ST_SetSRID(ST_Force2D(ST_GeomFromGeoJSON(p_polygon::text)),4326);
  if ST_IsEmpty(v_geom) or not ST_IsValid(v_geom) or ST_NPoints(v_geom) < 4 then
    raise exception 'Invalid or incomplete farm polygon' using errcode='22023';
  end if;

  v_area := (ST_Area(v_geom::geography) / 10000.0)::numeric(14,4);
  if v_area < 0.01 or v_area > 10000 then
    raise exception 'Farm area must be between 0.01 and 10000 hectares' using errcode='22023';
  end if;
  v_perimeter := ST_Perimeter(v_geom::geography)::numeric(14,2);
  v_centroid := ST_Centroid(v_geom);
  v_vertices := ST_NPoints(v_geom);

  if p_plot_id is not null then
    select fp.farm_id into v_farm_id
    from public.farm_plots fp
    join public.farms f on f.id = fp.farm_id
    where fp.id = p_plot_id
      and (fp.farmer_id = p_farmer_id or f.user_id = p_farmer_id)
    for update of fp;
    if v_farm_id is null then raise exception 'Plot not found or not owned by this farmer' using errcode='42501'; end if;

    update public.farm_plots set
      farmer_id = p_farmer_id,
      plot_name = v_name,
      polygon = p_polygon,
      crop = coalesce(p_crop,crop),
      area_hectares = v_area,
      perimeter_m = v_perimeter,
      perimeter_meters = v_perimeter,
      centroid_lat = ST_Y(v_centroid),
      centroid_lon = ST_X(v_centroid),
      vertices_count = v_vertices,
      updated_at = now()
    where id = p_plot_id;
    v_plot_id := p_plot_id;
  else
    insert into public.farms (
      user_id,name,crop,boundary,area_hectares,perimeter_m,centroid_lat,centroid_lng,polygon,completed
    ) values (
      p_farmer_id,v_name,p_crop,p_polygon,v_area,v_perimeter,
      ST_Y(v_centroid),ST_X(v_centroid),v_geom,true
    ) returning id into v_farm_id;

    insert into public.farm_plots (
      farm_id,farmer_id,created_by,plot_name,polygon,crop,area_hectares,
      perimeter_m,perimeter_meters,centroid_lat,centroid_lon,vertices_count,status,is_active
    ) values (
      v_farm_id,p_farmer_id,v_actor,v_name,p_polygon,p_crop,v_area,
      v_perimeter,v_perimeter,ST_Y(v_centroid),ST_X(v_centroid),v_vertices,'active',true
    ) returning id into v_plot_id;
  end if;

  update public.farms set
    name = v_name,
    crop = coalesce(p_crop,crop),
    boundary = p_polygon,
    area_hectares = v_area,
    perimeter_m = v_perimeter,
    centroid_lat = ST_Y(v_centroid),
    centroid_lng = ST_X(v_centroid),
    polygon = v_geom,
    completed = true,
    updated_at = now()
  where id = v_farm_id and user_id = p_farmer_id;

  return jsonb_build_object(
    'ok',true,'plot_id',v_plot_id,'farm_id',v_farm_id,
    'farmer_id',p_farmer_id,'area_hectares',v_area,
    'perimeter_m',v_perimeter,'vertices_count',v_vertices
  );
exception
  when invalid_text_representation or data_exception then
    raise exception 'Farm polygon could not be parsed or validated' using errcode='22023';
end;
$$;

create or replace function public.gaia_list_accessible_farm_plots(p_farmer_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_farmer_id uuid := coalesce(p_farmer_id,auth.uid());
  v_result jsonb;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if not (
    v_actor = v_farmer_id
    or public.is_admin()
    or exists (
      select 1 from public.agents a
      join public.farmer_registry fr on fr.registered_by_agent = a.user_id
      where a.user_id = v_actor and a.status = 'active' and fr.user_id = v_farmer_id
    )
  ) then
    raise exception 'Not authorised to view this farmer farms' using errcode='42501';
  end if;

  select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc),'[]'::jsonb)
  into v_result
  from (
    select
      fp.id as plot_id, fp.farm_id, fp.farmer_id, fp.plot_name, fp.crop,
      fp.polygon, fp.area_hectares, fp.perimeter_m, fp.centroid_lat, fp.centroid_lon,
      fp.soil_quality_score, fp.soil_ph, fp.soil_texture_class,
      fp.soil_organic_carbon, fp.soil_nitrogen, fp.status, fp.created_at,
      f.name as farm_name, f.state, f.lga, f.community
    from public.farm_plots fp
    join public.farms f on f.id = fp.farm_id
    where fp.status = 'active'
      and (fp.farmer_id = v_farmer_id or f.user_id = v_farmer_id)
  ) t;
  return v_result;
end;
$$;

revoke all on function public.gaia_save_farm_plot(uuid,uuid,text,jsonb,text) from public,anon;
grant execute on function public.gaia_save_farm_plot(uuid,uuid,text,jsonb,text) to authenticated;
revoke all on function public.gaia_list_accessible_farm_plots(uuid) from public,anon;
grant execute on function public.gaia_list_accessible_farm_plots(uuid) to authenticated;
comment on function public.gaia_save_farm_plot(uuid,uuid,text,jsonb,text) is
'Creates or updates a farmer-owned farm and its farm_plots record. Authorises the farmer, assigned active agent, or GAIA admin; derives geometry metrics server-side.';
comment on function public.gaia_list_accessible_farm_plots(uuid) is
'Lists active farm plots for the authenticated farmer, assigned active agent, or GAIA admin.';
