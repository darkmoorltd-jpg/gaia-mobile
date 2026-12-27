-- Agent-to-Ministry farm boundary verification pipeline.
-- Agent submissions are evidence only; only an authorised Ministry admin can approve.
alter table public.farmer_farms
  add column if not exists boundary_status text not null default 'not_submitted',
  add column if not exists gps_lat double precision,
  add column if not exists gps_lon double precision,
  add column if not exists gps_accuracy_m numeric(8,2),
  add column if not exists gps_captured_at timestamptz,
  add column if not exists boundary_submitted_at timestamptz,
  add column if not exists boundary_verified_at timestamptz,
  add column if not exists boundary_verified_by uuid,
  add column if not exists boundary_rejection_reason text;
alter table public.farmer_farms drop constraint if exists farmer_farms_boundary_status_check;
alter table public.farmer_farms add constraint farmer_farms_boundary_status_check
  check (boundary_status in ('not_submitted','pending','approved','rejected'));
create table if not exists public.gaia_farm_boundary_events (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.farmer_farms(id) on delete cascade,
  farmer_user_id uuid not null, actor_user_id uuid not null,
  actor_role text not null check (actor_role in ('agent','ministry_admin')),
  event_type text not null check (event_type in ('submitted','approved','rejected','resubmitted','invalidated')),
  status text not null check (status in ('pending','approved','rejected','invalidated')),
  gps_lat double precision, gps_lon double precision, gps_accuracy_m numeric(8,2),
  gps_captured_at timestamptz, polygon_area_hectares numeric(14,4),
  polygon_vertices_count integer, evidence jsonb not null default '{}'::jsonb,
  notes text, client_event_id uuid, created_at timestamptz not null default now()
);
create index if not exists gaia_farm_boundary_events_farm_created_idx on public.gaia_farm_boundary_events(farm_id,created_at desc);
create unique index if not exists gaia_farm_boundary_events_idempotency_idx
  on public.gaia_farm_boundary_events(farm_id,client_event_id) where client_event_id is not null;
alter table public.gaia_farm_boundary_events enable row level security;
revoke all on public.gaia_farm_boundary_events from anon,authenticated;
grant select on public.gaia_farm_boundary_events to authenticated;
create policy gaia_farm_boundary_events_read on public.gaia_farm_boundary_events
for select to authenticated using (
  public.is_admin() or exists(select 1 from public.farmer_registry fr
    where fr.user_id=gaia_farm_boundary_events.farmer_user_id and fr.registered_by_agent=(select auth.uid()))
);
drop policy if exists ff_agent on public.farmer_farms;
create policy ff_agent_read_assigned on public.farmer_farms for select to authenticated using (
  exists(select 1 from public.agents a join public.farmer_registry fr on fr.user_id=farmer_farms.farmer_user_id
    where a.user_id=(select auth.uid()) and a.status='active' and fr.registered_by_agent=(select auth.uid()))
);
create or replace function public.gaia_guard_farm_boundary_state()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if not public.is_admin() then
    if tg_op='INSERT' then
      new.boundary_status:='not_submitted'; new.boundary_verified_at:=null;
      new.boundary_verified_by:=null; new.boundary_rejection_reason:=null;
    elsif new.polygon_geojson is distinct from old.polygon_geojson then
      new.boundary_status:='not_submitted'; new.boundary_submitted_at:=null;
      new.boundary_verified_at:=null; new.boundary_verified_by:=null;
      new.boundary_rejection_reason:=null;
    elsif new.boundary_status is distinct from old.boundary_status
       or new.boundary_verified_at is distinct from old.boundary_verified_at
       or new.boundary_verified_by is distinct from old.boundary_verified_by then
      new.boundary_status:=old.boundary_status; new.boundary_verified_at:=old.boundary_verified_at;
      new.boundary_verified_by:=old.boundary_verified_by; new.boundary_rejection_reason:=old.boundary_rejection_reason;
    end if;
  end if;
  return new;
end; $$;
create trigger trg_gaia_guard_farm_boundary_state before insert or update on public.farmer_farms
for each row execute function public.gaia_guard_farm_boundary_state();
create or replace function public.agent_submit_farm_boundary_evidence(
 p_farm_id uuid,p_gps_lat double precision,p_gps_lon double precision,p_gps_accuracy_m numeric,
 p_gps_captured_at timestamptz,p_client_event_id uuid
) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare
 v_agent uuid:=auth.uid(); v_farm public.farmer_farms%rowtype; v_geom geometry; v_point geometry;
 v_area_ha numeric(14,4); v_vertices integer; v_event_type text;
begin
 if v_agent is null then raise exception 'authentication required' using errcode='42501'; end if;
 if not exists(select 1 from public.agents a where a.user_id=v_agent and a.status='active') then
   raise exception 'active agent account required' using errcode='42501'; end if;
 if p_client_event_id is null then raise exception 'idempotency key required' using errcode='22023'; end if;
 select ff.* into v_farm from public.farmer_farms ff join public.farmer_registry fr on fr.user_id=ff.farmer_user_id
 where ff.id=p_farm_id and fr.registered_by_agent=v_agent for update of ff;
 if not found then raise exception 'farm not assigned to this agent' using errcode='42501'; end if;
 if exists(select 1 from public.gaia_farm_boundary_events e where e.farm_id=p_farm_id and e.client_event_id=p_client_event_id) then
   return jsonb_build_object('ok',true,'idempotent',true,'status',v_farm.boundary_status); end if;
 if p_gps_lat is null or p_gps_lat not between -90 and 90 or p_gps_lon is null or p_gps_lon not between -180 and 180 then
   raise exception 'valid farm GPS coordinates are required' using errcode='22023'; end if;
 if p_gps_accuracy_m is null or p_gps_accuracy_m<=0 or p_gps_accuracy_m>20 then
   raise exception 'GPS accuracy must be 20 metres or better' using errcode='22023'; end if;
 if p_gps_captured_at is null or p_gps_captured_at>now()+interval '5 minutes' or p_gps_captured_at<now()-interval '24 hours' then
   raise exception 'GPS capture timestamp is stale or invalid; recapture at the farm' using errcode='22023'; end if;
 if v_farm.polygon_geojson is null or jsonb_typeof(v_farm.polygon_geojson)<>'object' or v_farm.polygon_geojson->>'type'<>'Polygon' then
   raise exception 'a GeoJSON Polygon is required before submission' using errcode='22023'; end if;
 v_geom:=ST_SetSRID(ST_Force2D(ST_GeomFromGeoJSON(v_farm.polygon_geojson::text)),4326);
 if ST_IsEmpty(v_geom) or not ST_IsValid(v_geom) or not ST_IsClosed(ST_ExteriorRing(v_geom)) or ST_NPoints(v_geom)<4 then
   raise exception 'farm polygon is invalid, open, or has fewer than four boundary points' using errcode='22023'; end if;
 v_area_ha:=(ST_Area(v_geom::geography)/10000.0)::numeric(14,4);
 if v_area_ha<0.01 or v_area_ha>10000 then raise exception 'calculated farm area must be between 0.01 and 10000 hectares' using errcode='22023'; end if;
 v_point:=ST_SetSRID(ST_MakePoint(p_gps_lon,p_gps_lat),4326);
 if ST_Distance(v_point::geography,v_geom::geography)>150 then
   raise exception 'captured GPS is more than 150 metres from the submitted farm boundary' using errcode='22023'; end if;
 v_vertices:=ST_NPoints(v_geom);
 v_event_type:=case when v_farm.boundary_status='rejected' then 'resubmitted' else 'submitted' end;
 update public.farmer_farms set gps_lat=p_gps_lat,gps_lon=p_gps_lon,gps_accuracy_m=p_gps_accuracy_m,gps_captured_at=p_gps_captured_at,
  polygon_area_hectares=v_area_ha,polygon_perimeter_meters=ST_Perimeter(v_geom::geography),polygon_vertices_count=v_vertices,
  centroid_lat=ST_Y(ST_Centroid(v_geom)),centroid_lon=ST_X(ST_Centroid(v_geom)),
  boundary_status='pending',boundary_submitted_at=now(),boundary_verified_at=null,boundary_verified_by=null,
  boundary_rejection_reason=null,updated_at=now() where id=p_farm_id;
 insert into public.gaia_farm_boundary_events(farm_id,farmer_user_id,actor_user_id,actor_role,event_type,status,
  gps_lat,gps_lon,gps_accuracy_m,gps_captured_at,polygon_area_hectares,polygon_vertices_count,evidence,client_event_id)
 values(p_farm_id,v_farm.farmer_user_id,v_agent,'agent',v_event_type,'pending',p_gps_lat,p_gps_lon,p_gps_accuracy_m,
  p_gps_captured_at,v_area_ha,v_vertices,jsonb_build_object('validation','server','gps_accuracy_max_m',20,'gps_boundary_distance_max_m',150),p_client_event_id);
 return jsonb_build_object('ok',true,'farm_id',p_farm_id,'status','pending','area_hectares',v_area_ha,'vertices_count',v_vertices);
exception when invalid_text_representation or data_exception then
 raise exception 'farm polygon could not be parsed or validated' using errcode='22023';
end; $$;
create or replace function public.admin_review_farm_boundary(p_farm_id uuid,p_decision text,p_notes text default null)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_farm public.farmer_farms%rowtype; v_agent uuid; v_event_type text;
begin
 if auth.uid() is null or not public.is_admin() then raise exception 'Ministry admin access required' using errcode='42501'; end if;
 if p_decision not in ('approve','reject') then raise exception 'decision must be approve or reject' using errcode='22023'; end if;
 select * into v_farm from public.farmer_farms where id=p_farm_id for update;
 if not found then raise exception 'farm not found'; end if;
 if v_farm.boundary_status<>'pending' then raise exception 'only pending farm boundaries can be reviewed (current status: %)',v_farm.boundary_status using errcode='55000'; end if;
 select fr.registered_by_agent into v_agent from public.farmer_registry fr where fr.user_id=v_farm.farmer_user_id;
 if p_decision='approve' then
  update public.farmer_farms set boundary_status='approved',boundary_verified_at=now(),boundary_verified_by=auth.uid(),
   boundary_rejection_reason=null,updated_at=now() where id=p_farm_id;
  update public.farmer_registry set farm_polygon_geojson=v_farm.polygon_geojson,polygon_area_hectares=v_farm.polygon_area_hectares,
   polygon_centroid_lat=v_farm.centroid_lat,polygon_centroid_lon=v_farm.centroid_lon,polygon_validated_at=now(),updated_at=now()
  where user_id=v_farm.farmer_user_id and exists(select 1 from public.farmer_farms f where f.id=p_farm_id and f.is_primary);
  v_event_type:='approved';
 else
  update public.farmer_farms set boundary_status='rejected',boundary_verified_at=null,boundary_verified_by=null,
   boundary_rejection_reason=left(coalesce(nullif(trim(p_notes),''),'Boundary evidence requires correction.'),1000),updated_at=now()
  where id=p_farm_id;
  v_event_type:='rejected';
 end if;
 insert into public.gaia_farm_boundary_events(farm_id,farmer_user_id,actor_user_id,actor_role,event_type,status,notes,evidence)
 values(p_farm_id,v_farm.farmer_user_id,auth.uid(),'ministry_admin',v_event_type,
  case when p_decision='approve' then 'approved' else 'rejected' end,left(p_notes,1000),jsonb_build_object('reviewed_agent_id',v_agent));
 return jsonb_build_object('ok',true,'farm_id',p_farm_id,'status',case when p_decision='approve' then 'approved' else 'rejected' end);
end; $$;
revoke all on function public.gaia_guard_farm_boundary_state() from public,anon,authenticated;
revoke all on function public.agent_submit_farm_boundary_evidence(uuid,double precision,double precision,numeric,timestamptz,uuid) from public,anon;
revoke all on function public.admin_review_farm_boundary(uuid,text,text) from public,anon;
grant execute on function public.agent_submit_farm_boundary_evidence(uuid,double precision,double precision,numeric,timestamptz,uuid) to authenticated;
grant execute on function public.admin_review_farm_boundary(uuid,text,text) to authenticated;
comment on table public.gaia_farm_boundary_events is 'Append-only evidence and Ministry review audit trail for each registered farm boundary.';
