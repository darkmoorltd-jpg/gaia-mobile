alter table public.gaia_farm_boundary_events drop constraint if exists gaia_farm_boundary_events_actor_role_check;
alter table public.gaia_farm_boundary_events add constraint gaia_farm_boundary_events_actor_role_check
 check(actor_role in ('agent','farmer','ministry_admin','system'));
create or replace function public.gaia_audit_approved_farm_boundary_change()
returns trigger language plpgsql security definer set search_path=public as $$
declare v_actor uuid:=auth.uid();v_role text;
begin
 if old.boundary_status='approved' and new.polygon_geojson is distinct from old.polygon_geojson then
  v_role:=case when public.is_admin() then 'ministry_admin'
   when exists(select 1 from public.agents a where a.user_id=v_actor) then 'agent'
   when v_actor=new.farmer_user_id then 'farmer' else 'system' end;
  insert into public.gaia_farm_boundary_events(farm_id,farmer_user_id,actor_user_id,actor_role,event_type,status,
   polygon_area_hectares,polygon_vertices_count,notes,evidence)
  values(new.id,new.farmer_user_id,coalesce(v_actor,new.created_by_agent,new.farmer_user_id),v_role,
   'invalidated','invalidated',old.polygon_area_hectares,old.polygon_vertices_count,
   'Previously approved farm boundary geometry was changed; fresh evidence and Ministry review are required.',
   jsonb_build_object('previous_verified_at',old.boundary_verified_at,'previous_verified_by',old.boundary_verified_by));
  if old.is_primary then
   update public.farmer_registry set polygon_validated_at=null,satellite_verified=false,updated_at=now()
   where user_id=old.farmer_user_id;
  end if;
 end if;
 return new;
end; $$;
drop trigger if exists trg_gaia_audit_approved_farm_boundary_change on public.farmer_farms;
create trigger trg_gaia_audit_approved_farm_boundary_change after update of polygon_geojson on public.farmer_farms
for each row execute function public.gaia_audit_approved_farm_boundary_change();
revoke all on function public.gaia_audit_approved_farm_boundary_change() from public,anon,authenticated;
