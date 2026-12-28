-- GAIA v1.2.1: make farm-boundary review identity and decision rationale auditable.
CREATE OR REPLACE FUNCTION gaia_private.admin_review_farm_boundary(
  p_farm_id uuid,
  p_decision text,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
declare
  v_farm public.farmer_farms%rowtype;
  v_agent uuid;
  v_event_type text;
  v_notes text := nullif(trim(coalesce(p_notes,'')),'');
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Ministry admin access required' using errcode='42501';
  end if;
  if p_decision not in ('approve','reject') then
    raise exception 'decision must be approve or reject' using errcode='22023';
  end if;
  if v_notes is null or length(v_notes)<10 then
    raise exception 'review rationale must contain at least 10 characters' using errcode='22023';
  end if;

  select * into v_farm from public.farmer_farms where id=p_farm_id for update;
  if not found then raise exception 'farm not found'; end if;
  if v_farm.boundary_status <> 'pending' then
    raise exception 'only pending farm boundaries can be reviewed (current status: %)',v_farm.boundary_status using errcode='55000';
  end if;

  if p_decision='approve' then
    if v_farm.polygon_geojson is null or v_farm.polygon_area_hectares is null
       or v_farm.polygon_area_hectares<=0 or v_farm.gps_lat is null or v_farm.gps_lon is null
       or v_farm.gps_accuracy_m is null or v_farm.gps_accuracy_m>20
       or v_farm.gps_captured_at is null then
      raise exception 'farm boundary approval blocked: complete server-validated polygon and GPS evidence are required' using errcode='23514';
    end if;
  end if;

  select fr.registered_by_agent into v_agent
  from public.farmer_registry fr where fr.user_id=v_farm.farmer_user_id;

  if p_decision='approve' then
    update public.farmer_farms set boundary_status='approved',
      boundary_verified_at=now(),boundary_verified_by=auth.uid(),
      boundary_rejection_reason=null,updated_at=now()
    where id=p_farm_id;
    update public.farmer_registry set
      farm_polygon_geojson=v_farm.polygon_geojson,
      polygon_area_hectares=v_farm.polygon_area_hectares,
      polygon_centroid_lat=v_farm.centroid_lat,
      polygon_centroid_lon=v_farm.centroid_lon,
      polygon_validated_at=now(),updated_at=now()
    where user_id=v_farm.farmer_user_id and exists(
      select 1 from public.farmer_farms f where f.id=p_farm_id and f.is_primary
    );
    v_event_type := 'approved';
  else
    update public.farmer_farms set boundary_status='rejected',
      boundary_verified_at=null,boundary_verified_by=null,
      boundary_rejection_reason=left(v_notes,1000),updated_at=now()
    where id=p_farm_id;
    v_event_type := 'rejected';
  end if;

  insert into public.gaia_farm_boundary_events(
    farm_id,farmer_user_id,actor_user_id,actor_role,event_type,status,notes,evidence
  ) values (
    p_farm_id,v_farm.farmer_user_id,auth.uid(),'ministry_admin',v_event_type,
    case when p_decision='approve' then 'approved' else 'rejected' end,
    left(v_notes,1000),jsonb_build_object('reviewed_agent_id',v_agent,
      'reviewed_polygon_area_hectares',v_farm.polygon_area_hectares,
      'reviewed_gps_accuracy_m',v_farm.gps_accuracy_m)
  );

  return jsonb_build_object('ok',true,'farm_id',p_farm_id,
    'status',case when p_decision='approve' then 'approved' else 'rejected' end);
end;
$function$;

COMMENT ON FUNCTION gaia_private.admin_review_farm_boundary(uuid,text,text) IS
'Admin-only farm boundary review. Requires a recorded rationale for approval/rejection and validates GPS/polygon evidence before approval.';
