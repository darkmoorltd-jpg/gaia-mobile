-- GAIA v1.2.5: bind farm evidence idempotency keys to an immutable payload.
-- The existing unique (farm_id, client_event_id) index remains the concurrency backstop.
create or replace function gaia_private.agent_submit_farm_boundary_evidence(
  p_farm_id uuid,
  p_gps_lat double precision,
  p_gps_lon double precision,
  p_gps_accuracy_m numeric,
  p_gps_captured_at timestamptz,
  p_client_event_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_agent uuid := auth.uid();
  v_farm public.farmer_farms%rowtype;
  v_existing public.gaia_farm_boundary_events%rowtype;
  v_geom public.geometry;
  v_point public.geometry;
  v_area_ha numeric(14,4);
  v_vertices integer;
  v_event_type text;
begin
  if v_agent is null then
    raise exception 'authentication required' using errcode='42501';
  end if;
  if not exists(select 1 from public.agents a where a.user_id=v_agent and a.status='active') then
    raise exception 'active agent account required' using errcode='42501';
  end if;
  if p_client_event_id is null then
    raise exception 'idempotency key required' using errcode='22023';
  end if;

  -- Lock the farm before checking the idempotency key. Concurrent replays for
  -- the same farm serialize here; the unique index is the final DB safeguard.
  select ff.* into v_farm
  from public.farmer_farms ff
  join public.farmer_registry fr on fr.user_id=ff.farmer_user_id
  where ff.id=p_farm_id and fr.registered_by_agent=v_agent
  for update of ff;
  if not found then
    raise exception 'farm not assigned to this agent' using errcode='42501';
  end if;

  select e.* into v_existing
  from public.gaia_farm_boundary_events e
  where e.farm_id=p_farm_id and e.client_event_id=p_client_event_id
  limit 1;
  if found then
    if v_existing.gps_lat is distinct from p_gps_lat
       or v_existing.gps_lon is distinct from p_gps_lon
       or v_existing.gps_accuracy_m is distinct from p_gps_accuracy_m
       or v_existing.gps_captured_at is distinct from p_gps_captured_at then
      raise exception 'idempotency key was already used with different GPS evidence'
        using errcode='22023';
    end if;
    return jsonb_build_object(
      'ok',true,'idempotent',true,'farm_id',p_farm_id,
      'status',v_farm.boundary_status,'event_id',v_existing.id
    );
  end if;

  if p_gps_lat is null or p_gps_lat not between -90 and 90
     or p_gps_lon is null or p_gps_lon not between -180 and 180 then
    raise exception 'valid farm GPS coordinates are required' using errcode='22023';
  end if;
  if p_gps_accuracy_m is null or p_gps_accuracy_m<=0 or p_gps_accuracy_m>20 then
    raise exception 'GPS accuracy must be 20 metres or better' using errcode='22023';
  end if;
  if p_gps_captured_at is null or p_gps_captured_at>now()+interval '5 minutes'
     or p_gps_captured_at<now()-interval '24 hours' then
    raise exception 'GPS capture timestamp is stale or invalid; recapture at the farm' using errcode='22023';
  end if;
  if v_farm.polygon_geojson is null or jsonb_typeof(v_farm.polygon_geojson)<>'object'
     or v_farm.polygon_geojson->>'type'<>'Polygon' then
    raise exception 'a GeoJSON Polygon is required before submission' using errcode='22023';
  end if;

  v_geom:=public.ST_SetSRID(public.ST_Force2D(public.ST_GeomFromGeoJSON(v_farm.polygon_geojson::text)),4326);
  if public.ST_IsEmpty(v_geom) or not public.ST_IsValid(v_geom)
     or not public.ST_IsClosed(public.ST_ExteriorRing(v_geom))
     or public.ST_NPoints(v_geom)<4 then
    raise exception 'farm polygon is invalid, open, or has fewer than four boundary points' using errcode='22023';
  end if;
  v_area_ha:=(public.ST_Area(v_geom::public.geography)/10000.0)::numeric(14,4);
  if v_area_ha<0.01 or v_area_ha>10000 then
    raise exception 'calculated farm area must be between 0.01 and 10000 hectares' using errcode='22023';
  end if;
  v_point:=public.ST_SetSRID(public.ST_MakePoint(p_gps_lon,p_gps_lat),4326);
  if public.ST_Distance(v_point::public.geography,v_geom::public.geography)>150 then
    raise exception 'captured GPS is more than 150 metres from the submitted farm boundary' using errcode='22023';
  end if;

  v_vertices:=public.ST_NPoints(v_geom);
  v_event_type:=case when v_farm.boundary_status='rejected' then 'resubmitted' else 'submitted' end;
  perform set_config('gaia.boundary_rpc','agent_submit',true);
  update public.farmer_farms set
    gps_lat=p_gps_lat,gps_lon=p_gps_lon,gps_accuracy_m=p_gps_accuracy_m,gps_captured_at=p_gps_captured_at,
    polygon_area_hectares=v_area_ha,
    polygon_perimeter_meters=public.ST_Perimeter(v_geom::public.geography),
    polygon_vertices_count=v_vertices,
    centroid_lat=public.ST_Y(public.ST_Centroid(v_geom)),
    centroid_lon=public.ST_X(public.ST_Centroid(v_geom)),
    boundary_status='pending',boundary_submitted_at=now(),boundary_verified_at=null,
    boundary_verified_by=null,boundary_rejection_reason=null,updated_at=now()
  where id=p_farm_id;
  perform set_config('gaia.boundary_rpc','',true);

  insert into public.gaia_farm_boundary_events(
    farm_id,farmer_user_id,actor_user_id,actor_role,event_type,status,gps_lat,gps_lon,
    gps_accuracy_m,gps_captured_at,polygon_area_hectares,polygon_vertices_count,evidence,client_event_id
  ) values (
    p_farm_id,v_farm.farmer_user_id,v_agent,'agent',v_event_type,'pending',p_gps_lat,p_gps_lon,
    p_gps_accuracy_m,p_gps_captured_at,v_area_ha,v_vertices,
    jsonb_build_object('validation','server','gps_accuracy_max_m',20,'gps_boundary_distance_max_m',150),
    p_client_event_id
  )
  returning * into v_existing;

  return jsonb_build_object(
    'ok',true,'farm_id',p_farm_id,'status','pending',
    'area_hectares',v_area_ha,'vertices_count',v_vertices,'event_id',v_existing.id
  );
exception
  when unique_violation then
    -- Normally unreachable because the farm row lock serializes same-farm keys.
    -- Keep the unique index as a final guard against any future alternate writer.
    raise exception 'farm evidence idempotency key conflict; retry using the original event ID'
      using errcode='23505';
  when invalid_text_representation or data_exception then
    raise exception 'farm polygon could not be parsed or validated' using errcode='22023';
end;
$function$;

comment on function gaia_private.agent_submit_farm_boundary_evidence(uuid,double precision,double precision,numeric,timestamptz,uuid)
is 'Agent farm evidence submission. Same farm/client event ID and same GPS payload returns the original event; reuse with changed GPS payload is rejected. Farm-row lock plus unique index prevents duplicate events.';
