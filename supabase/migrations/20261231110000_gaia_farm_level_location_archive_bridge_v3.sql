-- Farm-level jurisdiction metadata and safe archive handling for agent-created farms.
alter table public.farmer_farms
  add column if not exists country_code text,
  add column if not exists state text,
  add column if not exists lga text,
  add column if not exists community text,
  add column if not exists ward text;

update public.farmer_farms ff
set country_code=coalesce(nullif(ff.country_code,''),up.operating_country_code,up.country_code,up.residence_country_code,'NG'),
    state=coalesce(nullif(ff.state,''),fr.state),
    lga=coalesce(nullif(ff.lga,''),fr.lga),
    community=coalesce(nullif(ff.community,''),fr.community),
    ward=coalesce(nullif(ff.ward,''),fr.ward)
from public.farmer_registry fr
left join public.user_profiles up on up.user_id=fr.user_id
where fr.user_id=ff.farmer_user_id;

create or replace function gaia_private.sync_farmer_farm_satellite_bridge()
returns trigger language plpgsql security definer
set search_path=public,extensions as $function$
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
  select coalesce(nullif(new.state,''),fr.state),
         coalesce(nullif(new.lga,''),fr.lga),
         coalesce(nullif(new.community,''),fr.community),
         coalesce(nullif(new.ward,''),fr.ward),
         coalesce(nullif(fr.primary_crops,''),nullif(fr.crop,'')),
         coalesce(nullif(new.country_code,''),up.operating_country_code,up.country_code,up.residence_country_code)
    into v_state,v_lga,v_community,v_ward,v_crop,v_country_code
  from public.farmer_registry fr
  left join public.user_profiles up on up.user_id=fr.user_id
  where fr.user_id=new.farmer_user_id;

  update public.farmer_farms
  set country_code=v_country_code,state=v_state,lga=v_lga,community=v_community,ward=v_ward
  where id=new.id and (country_code is distinct from v_country_code
    or state is distinct from v_state or lga is distinct from v_lga
    or community is distinct from v_community or ward is distinct from v_ward);

  if new.is_archived then
    if new.satellite_plot_id is not null then
      update public.farm_plots set status='archived',is_active=false,updated_at=now()
      where id=new.satellite_plot_id;
    end if;
    update public.farms set boundary=null,polygon=null,area_hectares=null,perimeter_m=null,
      centroid_lat=null,centroid_lng=null,completed=false,updated_at=now()
    where source_farmer_farm_id=new.id and user_id=new.farmer_user_id;
    return new;
  end if;

  if new.boundary_status<>'approved' then
    insert into public.farms (
      user_id,name,crop,boundary,area_hectares,perimeter_m,centroid_lat,centroid_lng,
      polygon,completed,state,lga,community,ward,country_code,source_farmer_farm_id
    ) values (new.farmer_user_id,new.name,v_crop,null,null,null,null,null,null,false,
      v_state,v_lga,v_community,v_ward,v_country_code,new.id)
    on conflict (source_farmer_farm_id) where source_farmer_farm_id is not null
    do update set user_id=excluded.user_id,name=excluded.name,crop=excluded.crop,
      boundary=null,area_hectares=null,perimeter_m=null,centroid_lat=null,centroid_lng=null,
      polygon=null,completed=false,state=excluded.state,lga=excluded.lga,
      community=excluded.community,ward=excluded.ward,country_code=excluded.country_code,updated_at=now()
    returning id into v_farm_id;

    if new.satellite_plot_id is not null then
      update public.farm_plots set status='archived',is_active=false,updated_at=now()
      where id=new.satellite_plot_id;
    end if;
    update public.farmer_farms set satellite_farm_id=v_farm_id,updated_at=now() where id=new.id;
    return new;
  end if;

  if new.polygon_geojson is null or jsonb_typeof(new.polygon_geojson)<>'object'
    or new.polygon_geojson->>'type'<>'Polygon' then
    raise exception 'Approved farm requires a valid GeoJSON Polygon' using errcode='23514';
  end if;
  v_geom:=public.ST_SetSRID(public.ST_Force2D(public.ST_GeomFromGeoJSON(new.polygon_geojson::text)),4326);
  if public.ST_IsEmpty(v_geom) or not public.ST_IsValid(v_geom)
    or not public.ST_IsClosed(public.ST_ExteriorRing(v_geom)) or public.ST_NPoints(v_geom)<4 then
    raise exception 'Approved farm polygon is invalid or open' using errcode='23514';
  end if;
  v_area:=(public.ST_Area(v_geom::public.geography)/10000.0)::numeric(14,4);
  if v_area<0.01 or v_area>10000 then
    raise exception 'Approved farm area is outside the supported range' using errcode='23514';
  end if;
  v_perimeter:=public.ST_Perimeter(v_geom::public.geography)::numeric(14,2);
  v_centroid:=public.ST_Centroid(v_geom);

  insert into public.farms (
    user_id,name,crop,boundary,area_hectares,perimeter_m,centroid_lat,centroid_lng,
    polygon,completed,state,lga,community,ward,country_code,source_farmer_farm_id
  ) values (new.farmer_user_id,new.name,v_crop,new.polygon_geojson,v_area,v_perimeter,
    public.ST_Y(v_centroid),public.ST_X(v_centroid),v_geom,true,
    v_state,v_lga,v_community,v_ward,v_country_code,new.id)
  on conflict (source_farmer_farm_id) where source_farmer_farm_id is not null
  do update set user_id=excluded.user_id,name=excluded.name,crop=excluded.crop,
    boundary=excluded.boundary,area_hectares=excluded.area_hectares,perimeter_m=excluded.perimeter_m,
    centroid_lat=excluded.centroid_lat,centroid_lng=excluded.centroid_lng,polygon=excluded.polygon,
    completed=true,state=excluded.state,lga=excluded.lga,community=excluded.community,
    ward=excluded.ward,country_code=excluded.country_code,updated_at=now()
  returning id into v_farm_id;

  insert into public.farm_plots (
    farm_id,farmer_id,created_by,plot_name,polygon,crop,area_hectares,perimeter_m,
    perimeter_meters,centroid_lat,centroid_lon,vertices_count,status,is_active,source_farmer_farm_id
  ) values (v_farm_id,new.farmer_user_id,new.created_by_agent,new.name,new.polygon_geojson,
    v_crop,v_area,v_perimeter,v_perimeter,public.ST_Y(v_centroid),public.ST_X(v_centroid),
    public.ST_NPoints(v_geom),'active',true,new.id)
  on conflict (source_farmer_farm_id) where source_farmer_farm_id is not null
  do update set farm_id=excluded.farm_id,farmer_id=excluded.farmer_id,created_by=excluded.created_by,
    plot_name=excluded.plot_name,polygon=excluded.polygon,crop=excluded.crop,
    area_hectares=excluded.area_hectares,perimeter_m=excluded.perimeter_m,
    perimeter_meters=excluded.perimeter_meters,centroid_lat=excluded.centroid_lat,
    centroid_lon=excluded.centroid_lon,vertices_count=excluded.vertices_count,
    status='active',is_active=true,updated_at=now()
  returning id into v_plot_id;

  update public.farmer_farms set satellite_farm_id=v_farm_id,satellite_plot_id=v_plot_id,updated_at=now()
  where id=new.id;
  return new;
end;
$function$;

drop function if exists public.agent_save_farm_polygon(uuid,uuid,text,jsonb,numeric,numeric,integer,numeric,numeric,boolean);

create or replace function public.agent_save_farm_polygon(
  p_farmer_id uuid,p_farm_id uuid default null,p_name text default null,
  p_polygon_geojson jsonb default null,p_area_hectares numeric default null,
  p_perimeter_meters numeric default null,p_vertices_count integer default null,
  p_centroid_lat numeric default null,p_centroid_lon numeric default null,
  p_is_primary boolean default false,p_country_code text default null,
  p_state text default null,p_lga text default null,p_community text default null,p_ward text default null
) returns json language plpgsql security definer set search_path=public as $function$
declare
  v_agent_id uuid:=auth.uid();
  v_farm_id uuid;
  v_registry public.farmer_registry%rowtype;
  v_country_code text;
begin
  if v_agent_id is null then raise exception 'auth required' using errcode='42501'; end if;
  if not exists(select 1 from public.agents where user_id=v_agent_id and status='active') then
    raise exception 'only active agents can save farms' using errcode='42501';
  end if;
  select * into v_registry from public.farmer_registry
  where user_id=p_farmer_id and registered_by_agent=v_agent_id;
  if not found then raise exception 'farmer not registered by you' using errcode='42501'; end if;
  select coalesce(operating_country_code,country_code,residence_country_code,'NG')
    into v_country_code from public.user_profiles where user_id=p_farmer_id;

  if p_farm_id is not null then
    update public.farmer_farms set
      name=coalesce(nullif(trim(p_name),''),name),
      polygon_geojson=coalesce(p_polygon_geojson,polygon_geojson),
      polygon_area_hectares=coalesce(p_area_hectares,polygon_area_hectares),
      polygon_perimeter_meters=coalesce(p_perimeter_meters,polygon_perimeter_meters),
      polygon_vertices_count=coalesce(p_vertices_count,polygon_vertices_count),
      centroid_lat=coalesce(p_centroid_lat,centroid_lat),
      centroid_lon=coalesce(p_centroid_lon,centroid_lon),
      country_code=coalesce(nullif(trim(p_country_code),''),country_code,v_country_code),
      state=coalesce(nullif(trim(p_state),''),state,v_registry.state),
      lga=coalesce(nullif(trim(p_lga),''),lga,v_registry.lga),
      community=coalesce(nullif(trim(p_community),''),community,v_registry.community),
      ward=coalesce(nullif(trim(p_ward),''),ward,v_registry.ward),
      updated_at=now()
    where id=p_farm_id and farmer_user_id=p_farmer_id and is_archived=false
    returning id into v_farm_id;
    if v_farm_id is null then raise exception 'farm not found'; end if;
  else
    if p_name is null or length(trim(p_name))<2 then raise exception 'farm name required'; end if;
    insert into public.farmer_farms (
      farmer_user_id,name,polygon_geojson,polygon_area_hectares,polygon_perimeter_meters,
      polygon_vertices_count,centroid_lat,centroid_lon,is_primary,created_by_agent,
      country_code,state,lga,community,ward
    ) values (
      p_farmer_id,trim(p_name),p_polygon_geojson,p_area_hectares,p_perimeter_meters,
      p_vertices_count,p_centroid_lat,p_centroid_lon,
      (p_is_primary or not exists(select 1 from public.farmer_farms where farmer_user_id=p_farmer_id and is_archived=false)),
      v_agent_id,coalesce(nullif(trim(p_country_code),''),v_country_code,'NG'),
      coalesce(nullif(trim(p_state),''),v_registry.state),
      coalesce(nullif(trim(p_lga),''),v_registry.lga),
      coalesce(nullif(trim(p_community),''),v_registry.community),
      coalesce(nullif(trim(p_ward),''),v_registry.ward)
    ) returning id into v_farm_id;
  end if;

  if p_is_primary or (select is_primary from public.farmer_farms where id=v_farm_id) then
    update public.farmer_farms set is_primary=false where farmer_user_id=p_farmer_id and id<>v_farm_id;
    update public.farmer_farms set is_primary=true where id=v_farm_id;
    update public.farmer_registry set
      farm_polygon_geojson=(select polygon_geojson from public.farmer_farms where id=v_farm_id),
      polygon_area_hectares=(select polygon_area_hectares from public.farmer_farms where id=v_farm_id),
      polygon_centroid_lat=(select centroid_lat from public.farmer_farms where id=v_farm_id),
      polygon_centroid_lon=(select centroid_lon from public.farmer_farms where id=v_farm_id),
      updated_at=now() where user_id=p_farmer_id;
  end if;
  return json_build_object('ok',true,'farm_id',v_farm_id);
end;
$function$;

revoke all on function public.agent_save_farm_polygon(uuid,uuid,text,jsonb,numeric,numeric,integer,numeric,numeric,boolean,text,text,text,text,text) from public,anon;
grant execute on function public.agent_save_farm_polygon(uuid,uuid,text,jsonb,numeric,numeric,integer,numeric,numeric,boolean,text,text,text,text,text) to authenticated;

update public.farms f
set country_code=ff.country_code,state=ff.state,lga=ff.lga,community=ff.community,ward=ff.ward,updated_at=now()
from public.farmer_farms ff where f.source_farmer_farm_id=ff.id;
