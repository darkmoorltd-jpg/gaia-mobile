create or replace function public.tg_archive_farm_polygon()
returns trigger
language plpgsql
set search_path = public, extensions
as $$
begin
  if tg_op = 'UPDATE'
     and old.polygon is not null
     and new.polygon is distinct from old.polygon then
    insert into public.farm_polygon_history (
      farm_id, polygon, area_hectares, centroid_lat, centroid_lon
    ) values (
      old.id, ST_AsGeoJSON(old.polygon)::jsonb, old.area_hectares,
      old.centroid_lat, old.centroid_lng
    );
  end if;
  return new;
end;
$$;
