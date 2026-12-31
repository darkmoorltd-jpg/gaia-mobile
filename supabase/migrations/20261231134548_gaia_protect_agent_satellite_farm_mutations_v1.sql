-- Protect canonical satellite rows derived from Agent/Ministry-controlled farmer_farms.
-- Only the SECURITY DEFINER bridge may mutate or remove the linked farm/plot records.

do $$
declare
  v_definition text;
  v_old text;
  v_new text;
begin
  select pg_get_functiondef('gaia_private.sync_farmer_farm_satellite_bridge()'::regprocedure)
    into v_definition;

  v_old := E'  v_country_code text;\nbegin\n';
  v_new := E'  v_country_code text;\n  v_previous_bridge_setting text;\nbegin\n  v_previous_bridge_setting := current_setting(''gaia.farm_bridge_sync'', true);\n  perform set_config(''gaia.farm_bridge_sync'', ''on'', true);\n';
  if position(v_old in v_definition)=0 then
    raise exception 'Could not locate satellite bridge declaration block';
  end if;
  v_definition := replace(v_definition,v_old,v_new);

  v_old := 'return new;';
  v_new := 'perform set_config(''gaia.farm_bridge_sync'', coalesce(v_previous_bridge_setting, ''''), true);' || E'\n' || 'return new;';
  if position(v_old in v_definition)=0 then
    raise exception 'Could not locate satellite bridge return statements';
  end if;
  v_definition := replace(v_definition,v_old,v_new);
  execute v_definition;
end $$;

create or replace function gaia_private.guard_source_farmer_farm_canonical_write()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_source_id uuid;
begin
  if tg_op = 'DELETE' then
    v_source_id := old.source_farmer_farm_id;
  elsif tg_op = 'UPDATE' then
    v_source_id := coalesce(old.source_farmer_farm_id, new.source_farmer_farm_id);
  else
    v_source_id := new.source_farmer_farm_id;
  end if;

  if v_source_id is not null
     and current_setting('gaia.farm_bridge_sync', true) is distinct from 'on' then
    raise exception 'This Agent-registered farm boundary is controlled by the Agent/Ministry verification workflow.'
      using errcode = '42501';
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

revoke all on function gaia_private.guard_source_farmer_farm_canonical_write() from public, anon, authenticated;

drop trigger if exists a_guard_source_farmer_farm_insert on public.farms;
drop trigger if exists a_guard_source_farmer_farm_update on public.farms;
drop trigger if exists a_guard_source_farmer_farm_delete on public.farms;
create trigger a_guard_source_farmer_farm_insert
before insert on public.farms
for each row execute function gaia_private.guard_source_farmer_farm_canonical_write();
create trigger a_guard_source_farmer_farm_update
before update of user_id,name,crop,boundary,area_hectares,perimeter_m,centroid_lat,centroid_lng,
  polygon,completed,state,lga,community,ward,country_code,source_farmer_farm_id
on public.farms
for each row execute function gaia_private.guard_source_farmer_farm_canonical_write();
create trigger a_guard_source_farmer_farm_delete
before delete on public.farms
for each row execute function gaia_private.guard_source_farmer_farm_canonical_write();

drop trigger if exists a_guard_source_farmer_plot_insert on public.farm_plots;
drop trigger if exists a_guard_source_farmer_plot_update on public.farm_plots;
drop trigger if exists a_guard_source_farmer_plot_delete on public.farm_plots;
create trigger a_guard_source_farmer_plot_insert
before insert on public.farm_plots
for each row execute function gaia_private.guard_source_farmer_farm_canonical_write();
create trigger a_guard_source_farmer_plot_update
before update of farm_id,farmer_id,created_by,plot_name,polygon,crop,area_hectares,perimeter_m,
  perimeter_meters,centroid_lat,centroid_lon,vertices_count,status,is_active,source_farmer_farm_id
on public.farm_plots
for each row execute function gaia_private.guard_source_farmer_farm_canonical_write();
create trigger a_guard_source_farmer_plot_delete
before delete on public.farm_plots
for each row execute function gaia_private.guard_source_farmer_farm_canonical_write();
