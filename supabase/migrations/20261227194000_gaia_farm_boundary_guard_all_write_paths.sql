-- Extend overlap protection to every farm geometry write path, not only agent verification.
create or replace function public.gaia_reject_overlapping_farmer_boundary()
returns trigger language plpgsql security definer set search_path=public,extensions as $$
declare v_geojson jsonb; v_candidate geometry; v_overlap_count integer;
begin
  v_geojson:=coalesce(nullif(new.farm_polygon_geojson,'{}'::jsonb),new.farm_polygon);
  if v_geojson is null or jsonb_typeof(v_geojson)<>'object' or v_geojson='{}'::jsonb then return new; end if;
  v_candidate:=public.gaia_try_polygon_geojson(v_geojson);
  if v_candidate is null then raise exception 'Farm boundary rejected: invalid GeoJSON polygon.' using errcode='22023'; end if;
  with existing as (
    select fr.user_id owner_id,public.gaia_try_polygon_geojson(coalesce(nullif(fr.farm_polygon_geojson,'{}'::jsonb),fr.farm_polygon)) geom
    from public.farmer_registry fr where fr.user_id<>new.user_id and coalesce(nullif(fr.farm_polygon_geojson,'{}'::jsonb),fr.farm_polygon) is not null
    union all
    select f.user_id,case when ST_SRID(f.polygon)=4326 then ST_Force2D(f.polygon) when ST_SRID(f.polygon)=0 then ST_SetSRID(ST_Force2D(f.polygon),4326) else ST_Transform(ST_Force2D(f.polygon),4326) end
    from public.farms f where f.user_id is distinct from new.user_id and f.polygon is not null
    union all
    select fp.farmer_id,public.gaia_try_polygon_geojson(fp.polygon) from public.farm_plots fp where fp.farmer_id is distinct from new.user_id and fp.polygon is not null
  )
  select count(*) into v_overlap_count from existing where owner_id is not null and geom is not null and ST_Intersects(v_candidate,geom) and ST_Area(ST_Intersection(v_candidate,geom)::geography)>1.0;
  if v_overlap_count>0 then raise exception 'Farm boundary rejected: overlaps % existing registered farm boundary/boundaries.',v_overlap_count using errcode='23P01'; end if;
  return new;
end; $$;

create or replace function public.gaia_reject_overlapping_farm_table_boundary()
returns trigger language plpgsql security definer set search_path=public,extensions as $$
declare v_row jsonb:=to_jsonb(new); v_owner uuid; v_candidate geometry; v_overlap_count integer;
begin
  v_owner:=coalesce(nullif(v_row->>'user_id','')::uuid,nullif(v_row->>'farmer_id','')::uuid);
  if v_owner is null then raise exception 'Farm boundary rejected: farmer owner is required.' using errcode='23502'; end if;
  if tg_table_name='farms' then
    if new.polygon is null then return new; end if;
    v_candidate:=case when ST_SRID(new.polygon)=4326 then ST_Force2D(new.polygon) when ST_SRID(new.polygon)=0 then ST_SetSRID(ST_Force2D(new.polygon),4326) else ST_Transform(ST_Force2D(new.polygon),4326) end;
  else
    if v_row->'polygon' is null or v_row->'polygon'='null'::jsonb then return new; end if;
    v_candidate:=public.gaia_try_polygon_geojson(v_row->'polygon');
  end if;
  if v_candidate is null or not ST_IsValid(v_candidate) then raise exception 'Farm boundary rejected: invalid polygon geometry.' using errcode='22023'; end if;
  with existing as (
    select fr.user_id owner_id,public.gaia_try_polygon_geojson(coalesce(nullif(fr.farm_polygon_geojson,'{}'::jsonb),fr.farm_polygon)) geom
    from public.farmer_registry fr where fr.user_id is distinct from v_owner and coalesce(nullif(fr.farm_polygon_geojson,'{}'::jsonb),fr.farm_polygon) is not null
    union all
    select f.user_id,case when ST_SRID(f.polygon)=4326 then ST_Force2D(f.polygon) when ST_SRID(f.polygon)=0 then ST_SetSRID(ST_Force2D(f.polygon),4326) else ST_Transform(ST_Force2D(f.polygon),4326) end
    from public.farms f where f.user_id is distinct from v_owner and f.polygon is not null
    union all
    select fp.farmer_id,public.gaia_try_polygon_geojson(fp.polygon) from public.farm_plots fp where fp.farmer_id is distinct from v_owner and fp.polygon is not null
  )
  select count(*) into v_overlap_count from existing where owner_id is not null and geom is not null and ST_Intersects(v_candidate,geom) and ST_Area(ST_Intersection(v_candidate,geom)::geography)>1.0;
  if v_overlap_count>0 then raise exception 'Farm boundary rejected: overlaps % existing registered farm boundary/boundaries.',v_overlap_count using errcode='23P01'; end if;
  return new;
end; $$;

drop trigger if exists trg_gaia_reject_overlapping_farms on public.farms;
create trigger trg_gaia_reject_overlapping_farms before insert or update of polygon on public.farms for each row execute function public.gaia_reject_overlapping_farm_table_boundary();
drop trigger if exists trg_gaia_reject_overlapping_farm_plots on public.farm_plots;
create trigger trg_gaia_reject_overlapping_farm_plots before insert or update of polygon on public.farm_plots for each row execute function public.gaia_reject_overlapping_farm_table_boundary();
