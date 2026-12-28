-- Enforce verified origin at movement creation and preserve origins already referenced by batches.
create or replace function public.gaia_guard_movement_batch_origin()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.batches b join public.farmer_farms f on f.id=b.source_farm_id
    where b.id=new.batch_id and f.boundary_status='verified' and f.boundary_verified_at is not null
      and f.boundary_verified_by is not null and f.polygon_geojson is not null
      and f.polygon_area_hectares>0 and b.farmer_id=f.farmer_user_id) then
    raise exception using errcode='23514',message='Movement blocked: batch does not have a verified farm origin';
  end if;
  return new;
end $$;
drop trigger if exists gaia_movement_verified_origin_guard on public.batch_movements;
create trigger gaia_movement_verified_origin_guard before insert or update of batch_id on public.batch_movements
for each row execute function public.gaia_guard_movement_batch_origin();

create or replace function public.gaia_guard_referenced_farm_origin()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if exists(select 1 from public.batches b where b.source_farm_id=old.id)
     and (new.boundary_status <> 'verified' or new.boundary_verified_at is null
       or new.boundary_verified_by is null or new.polygon_geojson is null
       or new.polygon_area_hectares is null or new.polygon_area_hectares<=0) then
    raise exception using errcode='23514',message='Farm origin cannot be invalidated while traceability batches reference it';
  end if;
  return new;
end $$;
drop trigger if exists gaia_referenced_farm_origin_guard on public.farmer_farms;
create trigger gaia_referenced_farm_origin_guard
before update of boundary_status,boundary_verified_at,boundary_verified_by,polygon_geojson,polygon_area_hectares
on public.farmer_farms for each row execute function public.gaia_guard_referenced_farm_origin();
revoke all on function public.gaia_guard_movement_batch_origin() from public,anon,authenticated;
revoke all on function public.gaia_guard_referenced_farm_origin() from public,anon,authenticated;
