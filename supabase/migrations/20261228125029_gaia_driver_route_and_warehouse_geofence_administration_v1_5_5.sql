-- GAIA Driver v1.5.5: auditable route and physical warehouse geofence administration.
create table if not exists public.gaia_driver_route_baseline_audit (
 id uuid primary key default gen_random_uuid(),
 route_baseline_id uuid not null references public.gaia_driver_route_baselines(id) on delete restrict,
 movement_id uuid not null references public.batch_movements(id) on delete restrict,
 actor_id uuid not null,
 action text not null check (action in ('created','replaced','deactivated')),
 route_source text not null,
 source_reference text not null,
 waypoint_count integer not null check (waypoint_count between 2 and 500),
 rationale text not null check (length(trim(rationale)) >= 10),
 created_at timestamptz not null default now()
);
alter table public.gaia_driver_route_baseline_audit enable row level security;
revoke all on public.gaia_driver_route_baseline_audit from anon, authenticated;
grant select on public.gaia_driver_route_baseline_audit to authenticated;
create policy gaia_driver_route_baseline_audit_admin_read on public.gaia_driver_route_baseline_audit
 for select to authenticated using (public.is_admin());

create table if not exists public.gaia_warehouse_geofence_audit (
 id uuid primary key default gen_random_uuid(),
 warehouse_unit_id uuid not null references public.warehouse_units(id) on delete restrict,
 company_id uuid not null references public.warehouse_companies(id) on delete restrict,
 actor_id uuid not null,
 action text not null check (action in ('provisioned','updated','disabled')),
 latitude numeric,
 longitude numeric,
 radius_m integer,
 location_source text not null,
 evidence_reference text not null,
 rationale text not null check (length(trim(rationale)) >= 10),
 created_at timestamptz not null default now()
);
alter table public.gaia_warehouse_geofence_audit enable row level security;
revoke all on public.gaia_warehouse_geofence_audit from anon, authenticated;
grant select on public.gaia_warehouse_geofence_audit to authenticated;
create policy gaia_warehouse_geofence_audit_admin_read on public.gaia_warehouse_geofence_audit
 for select to authenticated using (public.is_admin());

create or replace function public.gaia_reject_admin_audit_mutation()
returns trigger language plpgsql set search_path = ''
as $$
begin
 raise exception 'GAIA administration audit is append-only' using errcode='42501';
end $$;
drop trigger if exists gaia_route_audit_immutable on public.gaia_driver_route_baseline_audit;
create trigger gaia_route_audit_immutable before update or delete on public.gaia_driver_route_baseline_audit
 for each row execute function public.gaia_reject_admin_audit_mutation();
drop trigger if exists gaia_geofence_audit_immutable on public.gaia_warehouse_geofence_audit;
create trigger gaia_geofence_audit_immutable before update or delete on public.gaia_warehouse_geofence_audit
 for each row execute function public.gaia_reject_admin_audit_mutation();

create or replace function public.gaia_guard_warehouse_geofence_write()
returns trigger language plpgsql set search_path = ''
as $$
begin
 if (new.geofence_lat, new.geofence_lon, new.geofence_radius_m)
    is distinct from (old.geofence_lat, old.geofence_lon, old.geofence_radius_m)
    and current_user <> 'postgres' then
   raise exception 'warehouse geofence coordinates must be changed through the GAIA admin provisioning RPC' using errcode='42501';
 end if;
 return new;
end $$;
drop trigger if exists gaia_warehouse_geofence_admin_guard on public.warehouse_units;
create trigger gaia_warehouse_geofence_admin_guard before update on public.warehouse_units
 for each row execute function public.gaia_guard_warehouse_geofence_write();

create or replace function public.gaia_set_warehouse_geofence(
 p_warehouse_unit_id uuid, p_lat numeric, p_lon numeric, p_radius_m integer,
 p_location_source text, p_evidence_reference text, p_rationale text
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_company uuid; v_old_lat numeric; v_old_lon numeric; v_old_radius integer;
 v_audit uuid; v_status text; v_verified_at timestamptz;
begin
 if auth.uid() is null or not public.is_admin() then
  raise exception 'admin authorization required' using errcode='42501';
 end if;
 if p_warehouse_unit_id is null or p_lat is null or p_lon is null
   or p_lat not between -90 and 90 or p_lon not between -180 and 180
   or p_radius_m not between 25 and 1000 then
  raise exception 'valid warehouse coordinates and radius (25-1000m) are required';
 end if;
 if p_location_source not in ('physical_site_survey','verified_site_gps','government_registry') then
  raise exception 'unsupported location provenance';
 end if;
 if length(trim(coalesce(p_evidence_reference,''))) < 8
   or length(trim(coalesce(p_rationale,''))) < 10 then
  raise exception 'evidence reference and review rationale are mandatory';
 end if;
 select wu.company_id,wu.geofence_lat,wu.geofence_lon,wu.geofence_radius_m,
        wc.verification_status,wc.verified_at
 into v_company,v_old_lat,v_old_lon,v_old_radius,v_status,v_verified_at
 from public.warehouse_units wu
 join public.warehouse_companies wc on wc.id=wu.company_id
 where wu.id=p_warehouse_unit_id
 for update of wu;
 if not found then raise exception 'warehouse unit not found'; end if;
 if v_status <> 'verified' or v_verified_at is null then
  raise exception 'warehouse company must be formally verified before geofence provisioning';
 end if;
 update public.warehouse_units
 set geofence_lat=p_lat,geofence_lon=p_lon,geofence_radius_m=p_radius_m
 where id=p_warehouse_unit_id;
 insert into public.gaia_warehouse_geofence_audit(
  warehouse_unit_id,company_id,actor_id,action,latitude,longitude,radius_m,
  location_source,evidence_reference,rationale
 ) values (
  p_warehouse_unit_id,v_company,auth.uid(),
  case when v_old_lat is null and v_old_lon is null and v_old_radius is null then 'provisioned' else 'updated' end,
  p_lat,p_lon,p_radius_m,p_location_source,trim(p_evidence_reference),trim(p_rationale)
 ) returning id into v_audit;
 return v_audit;
end $$;

create or replace function public.gaia_disable_warehouse_geofence(
 p_warehouse_unit_id uuid, p_rationale text
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_company uuid; v_audit uuid;
begin
 if auth.uid() is null or not public.is_admin() then
  raise exception 'admin authorization required' using errcode='42501';
 end if;
 if length(trim(coalesce(p_rationale,''))) < 10 then raise exception 'review rationale is mandatory'; end if;
 select company_id into v_company from public.warehouse_units where id=p_warehouse_unit_id for update;
 if not found then raise exception 'warehouse unit not found'; end if;
 update public.warehouse_units set geofence_lat=null,geofence_lon=null,geofence_radius_m=null
 where id=p_warehouse_unit_id;
 insert into public.gaia_warehouse_geofence_audit(
  warehouse_unit_id,company_id,actor_id,action,location_source,evidence_reference,rationale
 ) values(p_warehouse_unit_id,v_company,auth.uid(),'disabled','administrative_review','disabled_by_admin',trim(p_rationale))
 returning id into v_audit;
 return v_audit;
end $$;

create or replace function public.gaia_set_driver_route_baseline(
 p_movement_id uuid, p_waypoints jsonb, p_route_source text, p_source_reference text,
 p_rationale text
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid; v_driver uuid; v_item jsonb; v_existed boolean;
begin
 if auth.uid() is null or not public.is_admin() then
  raise exception 'admin authorization required' using errcode='42501';
 end if;
 if p_movement_id is null or jsonb_typeof(p_waypoints)<>'array'
   or jsonb_array_length(p_waypoints)<2 or jsonb_array_length(p_waypoints)>500 then
  raise exception 'route requires 2 to 500 ordered waypoints';
 end if;
 if p_route_source not in ('verified_provider','dispatcher_verified')
   or length(trim(coalesce(p_source_reference,'')))<8
   or length(trim(coalesce(p_rationale,'')))<10 then
  raise exception 'route provenance, source reference and rationale are mandatory';
 end if;
 for v_item in select value from jsonb_array_elements(p_waypoints) loop
  if not (v_item ? 'lat' and v_item ? 'lon')
    or (v_item->>'lat') !~ '^-?[0-9]+(\.[0-9]+)?$'
    or (v_item->>'lon') !~ '^-?[0-9]+(\.[0-9]+)?$'
    or (v_item->>'lat')::numeric not between -90 and 90
    or (v_item->>'lon')::numeric not between -180 and 180 then
   raise exception 'invalid route waypoint';
  end if;
 end loop;
 select bm.driver_id into v_driver from public.batch_movements bm
 where bm.id=p_movement_id and bm.status in ('assigned','in_transit')
 and bm.driver_id is not null;
 if v_driver is null then raise exception 'movement must have an assigned driver and be assigned or in transit'; end if;
 select exists(select 1 from public.gaia_driver_route_baselines where movement_id=p_movement_id) into v_existed;
 insert into public.gaia_driver_route_baselines(
  movement_id,driver_id,waypoints,route_source,source_reference,created_by,active
 ) values(p_movement_id,v_driver,p_waypoints,p_route_source,trim(p_source_reference),auth.uid(),true)
 on conflict(movement_id) do update set
  driver_id=excluded.driver_id,waypoints=excluded.waypoints,route_source=excluded.route_source,
  source_reference=excluded.source_reference,created_by=excluded.created_by,created_at=now(),active=true
 returning id into v_id;
 insert into public.gaia_driver_route_baseline_audit(
  route_baseline_id,movement_id,actor_id,action,route_source,source_reference,waypoint_count,rationale
 ) values(v_id,p_movement_id,auth.uid(),case when v_existed then 'replaced' else 'created' end,
  p_route_source,trim(p_source_reference),jsonb_array_length(p_waypoints),trim(p_rationale));
 return v_id;
end $$;

revoke all on function public.gaia_set_warehouse_geofence(uuid,numeric,numeric,integer,text,text,text) from public, anon;
grant execute on function public.gaia_set_warehouse_geofence(uuid,numeric,numeric,integer,text,text,text) to authenticated;
revoke all on function public.gaia_disable_warehouse_geofence(uuid,text) from public, anon;
grant execute on function public.gaia_disable_warehouse_geofence(uuid,text) to authenticated;
revoke all on function public.gaia_set_driver_route_baseline(uuid,jsonb,text,text,text) from public, anon;
grant execute on function public.gaia_set_driver_route_baseline(uuid,jsonb,text,text,text) to authenticated;
