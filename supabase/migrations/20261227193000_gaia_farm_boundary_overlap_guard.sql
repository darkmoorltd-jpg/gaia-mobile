-- Reject overlapping registered farm boundaries in GAIA.
-- Shared edges are allowed; only positive overlap greater than 1 m² is treated as a conflict.

create or replace function public.gaia_try_polygon_geojson(p_geojson jsonb)
returns geometry
language plpgsql
immutable
set search_path = public, extensions
as $$
declare g geometry;
begin
  if p_geojson is null or jsonb_typeof(p_geojson) <> 'object' then return null; end if;
  g := ST_SetSRID(ST_Force2D(ST_GeomFromGeoJSON(p_geojson::text)), 4326);
  if ST_GeometryType(g) not in ('ST_Polygon','ST_MultiPolygon') or not ST_IsValid(g) then return null; end if;
  return g;
exception when others then return null;
end;
$$;

create or replace function public.gaia_check_farm_boundary_conflicts(p_farmer_id uuid, p_geojson jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_agent uuid := auth.uid();
  v_candidate geometry;
  v_conflicts jsonb;
  v_count integer;
begin
  if v_agent is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if not exists (select 1 from public.agents a where a.user_id=v_agent and a.status='active') then
    raise exception 'Only active field agents can validate farm boundaries' using errcode='42501';
  end if;
  if not exists (select 1 from public.farmer_registry fr where fr.user_id=p_farmer_id and fr.registered_by_agent=v_agent) then
    raise exception 'Farmer is not assigned to this agent' using errcode='42501';
  end if;
  v_candidate := public.gaia_try_polygon_geojson(p_geojson);
  if v_candidate is null or ST_IsEmpty(v_candidate) then
    raise exception 'Invalid farm polygon. A valid Polygon or MultiPolygon is required.' using errcode='22023';
  end if;

  with existing as (
    select fr.user_id owner_id, 'farmer_registry'::text source,
      public.gaia_try_polygon_geojson(coalesce(nullif(fr.farm_polygon_geojson,'{}'::jsonb),fr.farm_polygon)) geom
    from public.farmer_registry fr
    where fr.user_id <> p_farmer_id
      and coalesce(nullif(fr.farm_polygon_geojson,'{}'::jsonb),fr.farm_polygon) is not null
    union all
    select f.user_id, 'farms',
      case when f.polygon is null then null
        when ST_SRID(f.polygon)=4326 then ST_Force2D(f.polygon)
        when ST_SRID(f.polygon)=0 then ST_SetSRID(ST_Force2D(f.polygon),4326)
        else ST_Transform(ST_Force2D(f.polygon),4326) end
    from public.farms f where f.user_id is distinct from p_farmer_id and f.polygon is not null
    union all
    select fp.farmer_id, 'farm_plots', public.gaia_try_polygon_geojson(fp.polygon)
    from public.farm_plots fp where fp.farmer_id is distinct from p_farmer_id and fp.polygon is not null
  ), conflicts as (
    select owner_id, source, ST_Area(ST_Intersection(v_candidate,geom)::geography) overlap_m2
    from existing
    where owner_id is not null and geom is not null
      and ST_Intersects(v_candidate,geom)
      and ST_Area(ST_Intersection(v_candidate,geom)::geography) > 1.0
  )
  select count(*), coalesce(jsonb_agg(jsonb_build_object(
    'reference',substr(md5(owner_id::text),1,8),
    'overlap_m2',round(overlap_m2::numeric,1),'source',source
  )),'[]'::jsonb) into v_count,v_conflicts from conflicts;

  return jsonb_build_object('ok',v_count=0,'conflict_count',v_count,'conflicts',v_conflicts,'minimum_overlap_m2',1.0);
end;
$$;

revoke all on function public.gaia_try_polygon_geojson(jsonb) from public, anon, authenticated;
revoke all on function public.gaia_check_farm_boundary_conflicts(uuid,jsonb) from public, anon;
grant execute on function public.gaia_check_farm_boundary_conflicts(uuid,jsonb) to authenticated, service_role;

create or replace function public.gaia_reject_overlapping_farmer_boundary()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_geojson jsonb;
  v_candidate geometry;
  v_overlap_count integer;
begin
  v_geojson := coalesce(nullif(new.farm_polygon_geojson,'{}'::jsonb),new.farm_polygon);
  if v_geojson is null or jsonb_typeof(v_geojson) <> 'object' or v_geojson = '{}'::jsonb then return new; end if;
  v_candidate := public.gaia_try_polygon_geojson(v_geojson);
  if v_candidate is null then raise exception 'Farm boundary rejected: invalid GeoJSON polygon.' using errcode='22023'; end if;

  with existing as (
    select fr.user_id owner_id,
      public.gaia_try_polygon_geojson(coalesce(nullif(fr.farm_polygon_geojson,'{}'::jsonb),fr.farm_polygon)) geom
    from public.farmer_registry fr
    where fr.user_id <> new.user_id
      and coalesce(nullif(fr.farm_polygon_geojson,'{}'::jsonb),fr.farm_polygon) is not null
    union all
    select f.user_id,
      case when f.polygon is null then null
        when ST_SRID(f.polygon)=4326 then ST_Force2D(f.polygon)
        when ST_SRID(f.polygon)=0 then ST_SetSRID(ST_Force2D(f.polygon),4326)
        else ST_Transform(ST_Force2D(f.polygon),4326) end
    from public.farms f where f.user_id is distinct from new.user_id and f.polygon is not null
    union all
    select fp.farmer_id,public.gaia_try_polygon_geojson(fp.polygon)
    from public.farm_plots fp where fp.farmer_id is distinct from new.user_id and fp.polygon is not null
  )
  select count(*) into v_overlap_count
  from existing
  where owner_id is not null and geom is not null
    and ST_Intersects(v_candidate,geom)
    and ST_Area(ST_Intersection(v_candidate,geom)::geography) > 1.0;

  if v_overlap_count > 0 then
    raise exception 'Farm boundary rejected: overlaps % existing registered farm boundary/boundaries. Adjust the polygon or submit a land-boundary dispute for review.',v_overlap_count
      using errcode='23P01';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_gaia_reject_overlapping_farmer_boundary on public.farmer_registry;
create trigger trg_gaia_reject_overlapping_farmer_boundary
before insert or update of farm_polygon_geojson,farm_polygon on public.farmer_registry
for each row execute function public.gaia_reject_overlapping_farmer_boundary();

comment on function public.gaia_check_farm_boundary_conflicts(uuid,jsonb) is
'Agent-only spatial overlap preflight against farmer_registry, farms and farm_plots. Shared edges are allowed; overlap above 1 square metre is blocked by a database trigger on farmer_registry.';
