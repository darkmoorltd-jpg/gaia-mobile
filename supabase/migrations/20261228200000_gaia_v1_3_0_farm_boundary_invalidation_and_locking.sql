-- GAIA v1.3.0: explicit invalidation and immutable approved-boundary protection.
ALTER TABLE public.farmer_farms
  ADD COLUMN IF NOT EXISTS boundary_invalidated_at timestamptz,
  ADD COLUMN IF NOT EXISTS boundary_invalidated_by uuid REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS boundary_invalidation_reason text;

ALTER TABLE public.farmer_farms
  DROP CONSTRAINT IF EXISTS farmer_farms_boundary_status_check;
ALTER TABLE public.farmer_farms
  ADD CONSTRAINT farmer_farms_boundary_status_check
  CHECK (boundary_status = ANY (ARRAY['not_submitted','pending','approved','rejected','invalidated']));

-- Remove the former AFTER trigger that silently converted approved geometry edits
-- into generic not_submitted state. Approved geometry must now be explicitly invalidated.
DROP TRIGGER IF EXISTS trg_gaia_audit_approved_farm_boundary_change ON public.farmer_farms;

CREATE OR REPLACE FUNCTION public.gaia_guard_farm_boundary_state()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $function$
DECLARE
  v_rpc text := current_setting('gaia.boundary_rpc', true);
  v_invalidation_rpc text := current_setting('gaia.boundary_invalidation_rpc', true);
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.boundary_status = 'approved' THEN
    IF NEW.polygon_geojson IS DISTINCT FROM OLD.polygon_geojson
       OR NEW.polygon_area_hectares IS DISTINCT FROM OLD.polygon_area_hectares
       OR NEW.polygon_perimeter_meters IS DISTINCT FROM OLD.polygon_perimeter_meters
       OR NEW.polygon_vertices_count IS DISTINCT FROM OLD.polygon_vertices_count
       OR NEW.centroid_lat IS DISTINCT FROM OLD.centroid_lat
       OR NEW.centroid_lon IS DISTINCT FROM OLD.centroid_lon THEN
      RAISE EXCEPTION 'approved farm geometry is locked; Ministry must explicitly invalidate the boundary before any geometry change'
        USING ERRCODE = '55000';
    END IF;
    IF NEW.boundary_status IS DISTINCT FROM OLD.boundary_status
       AND NOT (NEW.boundary_status = 'invalidated'
                AND v_invalidation_rpc = 'admin_invalidate'
                AND auth.uid() IS NOT NULL AND public.is_admin()) THEN
      RAISE EXCEPTION 'approved farm status can only change through the Ministry invalidation workflow'
        USING ERRCODE = '55000';
    END IF;
  END IF;

  IF v_invalidation_rpc = 'admin_invalidate' THEN
    IF auth.uid() IS NULL OR NOT public.is_admin()
       OR TG_OP <> 'UPDATE'
       OR OLD.boundary_status <> 'approved'
       OR NEW.boundary_status <> 'invalidated' THEN
      RAISE EXCEPTION 'invalid Ministry boundary invalidation context' USING ERRCODE = '42501';
    END IF;
    NEW.boundary_verified_at := NULL;
    NEW.boundary_verified_by := NULL;
    RETURN NEW;
  END IF;

  IF NOT public.is_admin() AND v_rpc IS DISTINCT FROM 'agent_submit' THEN
    IF TG_OP = 'INSERT' THEN
      NEW.boundary_status := 'not_submitted';
      NEW.boundary_verified_at := NULL;
      NEW.boundary_verified_by := NULL;
      NEW.boundary_rejection_reason := NULL;
      NEW.boundary_invalidated_at := NULL;
      NEW.boundary_invalidated_by := NULL;
      NEW.boundary_invalidation_reason := NULL;
    ELSIF NEW.polygon_geojson IS DISTINCT FROM OLD.polygon_geojson
       OR NEW.polygon_area_hectares IS DISTINCT FROM OLD.polygon_area_hectares
       OR NEW.polygon_perimeter_meters IS DISTINCT FROM OLD.polygon_perimeter_meters
       OR NEW.polygon_vertices_count IS DISTINCT FROM OLD.polygon_vertices_count
       OR NEW.centroid_lat IS DISTINCT FROM OLD.centroid_lat
       OR NEW.centroid_lon IS DISTINCT FROM OLD.centroid_lon THEN
      NEW.boundary_status := 'not_submitted';
      NEW.boundary_submitted_at := NULL;
      NEW.boundary_verified_at := NULL;
      NEW.boundary_verified_by := NULL;
      NEW.boundary_rejection_reason := NULL;
    ELSIF NEW.boundary_status IS DISTINCT FROM OLD.boundary_status
       OR NEW.boundary_verified_at IS DISTINCT FROM OLD.boundary_verified_at
       OR NEW.boundary_verified_by IS DISTINCT FROM OLD.boundary_verified_by THEN
      NEW.boundary_status := OLD.boundary_status;
      NEW.boundary_verified_at := OLD.boundary_verified_at;
      NEW.boundary_verified_by := OLD.boundary_verified_by;
      NEW.boundary_rejection_reason := OLD.boundary_rejection_reason;
    END IF;
  ELSIF v_rpc = 'agent_submit' THEN
    IF TG_OP = 'UPDATE' AND OLD.boundary_status = 'approved' THEN
      RAISE EXCEPTION 'approved farm cannot be resubmitted; Ministry invalidation is required first'
        USING ERRCODE = '55000';
    END IF;
    NEW.boundary_status := 'pending';
    NEW.boundary_verified_at := NULL;
    NEW.boundary_verified_by := NULL;
    NEW.boundary_rejection_reason := NULL;
    NEW.boundary_invalidated_at := NULL;
    NEW.boundary_invalidated_by := NULL;
    NEW.boundary_invalidation_reason := NULL;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION gaia_private.admin_invalidate_farm_boundary(
  p_farm_id uuid,
  p_notes text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $function$
DECLARE
  v_farm public.farmer_farms%ROWTYPE;
  v_notes text := nullif(trim(coalesce(p_notes,'')), '');
  v_agent uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Ministry admin access required' USING ERRCODE = '42501';
  END IF;
  IF v_notes IS NULL OR length(v_notes) < 10 THEN
    RAISE EXCEPTION 'invalidation rationale must contain at least 10 characters' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_farm
  FROM public.farmer_farms
  WHERE id = p_farm_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'farm not found'; END IF;
  IF v_farm.boundary_status <> 'approved' THEN
    RAISE EXCEPTION 'only an approved farm boundary can be invalidated (current status: %)', v_farm.boundary_status
      USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM public.batches b WHERE b.source_farm_id = p_farm_id) THEN
    RAISE EXCEPTION 'farm boundary cannot be invalidated while traceability batches reference this farm; resolve or migrate those origin records first'
      USING ERRCODE = '23514';
  END IF;

  SELECT fr.registered_by_agent INTO v_agent
  FROM public.farmer_registry fr
  WHERE fr.user_id = v_farm.farmer_user_id;

  PERFORM set_config('gaia.boundary_invalidation_rpc', 'admin_invalidate', true);
  UPDATE public.farmer_farms
  SET boundary_status = 'invalidated',
      boundary_verified_at = NULL,
      boundary_verified_by = NULL,
      boundary_invalidated_at = now(),
      boundary_invalidated_by = auth.uid(),
      boundary_invalidation_reason = left(v_notes, 1000),
      boundary_rejection_reason = NULL,
      updated_at = now()
  WHERE id = p_farm_id;
  PERFORM set_config('gaia.boundary_invalidation_rpc', '', true);

  IF v_farm.is_primary THEN
    UPDATE public.farmer_registry
    SET farm_polygon_geojson = NULL,
        polygon_area_hectares = NULL,
        polygon_centroid_lat = NULL,
        polygon_centroid_lon = NULL,
        polygon_validated_at = NULL,
        satellite_verified = false,
        updated_at = now()
    WHERE user_id = v_farm.farmer_user_id;
  END IF;

  INSERT INTO public.gaia_farm_boundary_events(
    farm_id, farmer_user_id, actor_user_id, actor_role, event_type, status,
    polygon_area_hectares, polygon_vertices_count, notes, evidence
  ) VALUES (
    p_farm_id, v_farm.farmer_user_id, auth.uid(), 'ministry_admin',
    'invalidated', 'invalidated', v_farm.polygon_area_hectares,
    v_farm.polygon_vertices_count, left(v_notes,1000),
    jsonb_build_object(
      'previous_status', v_farm.boundary_status,
      'previous_verified_at', v_farm.boundary_verified_at,
      'previous_verified_by', v_farm.boundary_verified_by,
      'previous_polygon_sha256', encode(extensions.digest(convert_to(v_farm.polygon_geojson::text,'UTF8'),'sha256'),'hex'),
      'reviewed_agent_id', v_agent,
      'invalidation_requires_fresh_gps_and_ministry_review', true
    )
  );

  RETURN jsonb_build_object('ok', true, 'farm_id', p_farm_id, 'status', 'invalidated');
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_invalidate_farm_boundary(
  p_farm_id uuid,
  p_notes text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Ministry admin access required' USING ERRCODE = '42501';
  END IF;
  RETURN gaia_private.admin_invalidate_farm_boundary(p_farm_id, p_notes);
END;
$function$;

REVOKE ALL ON FUNCTION gaia_private.admin_invalidate_farm_boundary(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION gaia_private.admin_invalidate_farm_boundary(uuid,text) TO postgres;
REVOKE ALL ON FUNCTION public.admin_invalidate_farm_boundary(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_invalidate_farm_boundary(uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION gaia_private.agent_submit_farm_boundary_evidence(
  p_farm_id uuid,
  p_gps_lat double precision,
  p_gps_lon double precision,
  p_gps_accuracy_m numeric,
  p_gps_captured_at timestamptz,
  p_client_event_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $function$
DECLARE
  v_agent uuid := auth.uid();
  v_farm public.farmer_farms%ROWTYPE;
  v_existing public.gaia_farm_boundary_events%ROWTYPE;
  v_geom public.geometry;
  v_point public.geometry;
  v_area_ha numeric(14,4);
  v_vertices integer;
  v_event_type text;
BEGIN
  IF v_agent IS NULL THEN RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.agents a WHERE a.user_id = v_agent AND a.status = 'active') THEN
    RAISE EXCEPTION 'active agent account required' USING ERRCODE = '42501';
  END IF;
  IF p_client_event_id IS NULL THEN RAISE EXCEPTION 'idempotency key required' USING ERRCODE = '22023'; END IF;

  SELECT ff.* INTO v_farm
  FROM public.farmer_farms ff
  JOIN public.farmer_registry fr ON fr.user_id = ff.farmer_user_id
  WHERE ff.id = p_farm_id AND fr.registered_by_agent = v_agent
  FOR UPDATE OF ff;
  IF NOT FOUND THEN RAISE EXCEPTION 'farm not assigned to this agent' USING ERRCODE = '42501'; END IF;

  SELECT e.* INTO v_existing
  FROM public.gaia_farm_boundary_events e
  WHERE e.farm_id = p_farm_id AND e.client_event_id = p_client_event_id
  LIMIT 1;
  IF FOUND THEN
    IF v_existing.gps_lat IS DISTINCT FROM p_gps_lat
       OR v_existing.gps_lon IS DISTINCT FROM p_gps_lon
       OR v_existing.gps_accuracy_m IS DISTINCT FROM p_gps_accuracy_m
       OR v_existing.gps_captured_at IS DISTINCT FROM p_gps_captured_at THEN
      RAISE EXCEPTION 'idempotency key was already used with different GPS evidence' USING ERRCODE = '22023';
    END IF;
    RETURN jsonb_build_object('ok', true, 'idempotent', true, 'farm_id', p_farm_id,
      'status', v_farm.boundary_status, 'event_id', v_existing.id);
  END IF;

  IF v_farm.boundary_status = 'approved' THEN
    RAISE EXCEPTION 'approved farm boundary is locked; Ministry invalidation is required before resubmission'
      USING ERRCODE = '55000';
  END IF;
  IF v_farm.boundary_status = 'pending' THEN
    RAISE EXCEPTION 'farm boundary already has a pending Ministry review; use the existing submission instead of replacing its evidence'
      USING ERRCODE = '55000';
  END IF;

  IF p_gps_lat IS NULL OR p_gps_lat NOT BETWEEN -90 AND 90
     OR p_gps_lon IS NULL OR p_gps_lon NOT BETWEEN -180 AND 180 THEN
    RAISE EXCEPTION 'valid farm GPS coordinates are required' USING ERRCODE = '22023';
  END IF;
  IF p_gps_accuracy_m IS NULL OR p_gps_accuracy_m <= 0 OR p_gps_accuracy_m > 20 THEN
    RAISE EXCEPTION 'GPS accuracy must be 20 metres or better' USING ERRCODE = '22023';
  END IF;
  IF p_gps_captured_at IS NULL OR p_gps_captured_at > now() + interval '5 minutes'
     OR p_gps_captured_at < now() - interval '24 hours' THEN
    RAISE EXCEPTION 'GPS capture timestamp is stale or invalid; recapture at the farm' USING ERRCODE = '22023';
  END IF;
  IF v_farm.polygon_geojson IS NULL OR jsonb_typeof(v_farm.polygon_geojson) <> 'object'
     OR v_farm.polygon_geojson->>'type' <> 'Polygon' THEN
    RAISE EXCEPTION 'a GeoJSON Polygon is required before submission' USING ERRCODE = '22023';
  END IF;

  v_geom := public.ST_SetSRID(public.ST_Force2D(public.ST_GeomFromGeoJSON(v_farm.polygon_geojson::text)),4326);
  IF public.ST_IsEmpty(v_geom) OR NOT public.ST_IsValid(v_geom)
     OR NOT public.ST_IsClosed(public.ST_ExteriorRing(v_geom)) OR public.ST_NPoints(v_geom) < 4 THEN
    RAISE EXCEPTION 'farm polygon is invalid, open, or has fewer than four boundary points' USING ERRCODE = '22023';
  END IF;
  v_area_ha := (public.ST_Area(v_geom::public.geography) / 10000.0)::numeric(14,4);
  IF v_area_ha < 0.01 OR v_area_ha > 10000 THEN
    RAISE EXCEPTION 'calculated farm area must be between 0.01 and 10000 hectares' USING ERRCODE = '22023';
  END IF;
  v_point := public.ST_SetSRID(public.ST_MakePoint(p_gps_lon,p_gps_lat),4326);
  IF public.ST_Distance(v_point::public.geography,v_geom::public.geography) > 150 THEN
    RAISE EXCEPTION 'captured GPS is more than 150 metres from the submitted farm boundary' USING ERRCODE = '22023';
  END IF;

  v_vertices := public.ST_NPoints(v_geom);
  v_event_type := CASE WHEN v_farm.boundary_status IN ('rejected','invalidated') THEN 'resubmitted' ELSE 'submitted' END;
  PERFORM set_config('gaia.boundary_rpc','agent_submit',true);
  UPDATE public.farmer_farms
  SET gps_lat = p_gps_lat,
      gps_lon = p_gps_lon,
      gps_accuracy_m = p_gps_accuracy_m,
      gps_captured_at = p_gps_captured_at,
      polygon_area_hectares = v_area_ha,
      polygon_perimeter_meters = public.ST_Perimeter(v_geom::public.geography),
      polygon_vertices_count = v_vertices,
      centroid_lat = public.ST_Y(public.ST_Centroid(v_geom)),
      centroid_lon = public.ST_X(public.ST_Centroid(v_geom)),
      boundary_status = 'pending',
      boundary_submitted_at = now(),
      boundary_verified_at = NULL,
      boundary_verified_by = NULL,
      boundary_rejection_reason = NULL,
      boundary_invalidated_at = NULL,
      boundary_invalidated_by = NULL,
      boundary_invalidation_reason = NULL,
      updated_at = now()
  WHERE id = p_farm_id;
  PERFORM set_config('gaia.boundary_rpc','',true);

  INSERT INTO public.gaia_farm_boundary_events(
    farm_id,farmer_user_id,actor_user_id,actor_role,event_type,status,gps_lat,gps_lon,
    gps_accuracy_m,gps_captured_at,polygon_area_hectares,polygon_vertices_count,evidence,client_event_id
  ) VALUES (
    p_farm_id,v_farm.farmer_user_id,v_agent,'agent',v_event_type,'pending',p_gps_lat,p_gps_lon,
    p_gps_accuracy_m,p_gps_captured_at,v_area_ha,v_vertices,
    jsonb_build_object('validation','server','gps_accuracy_max_m',20,'gps_boundary_distance_max_m',150),
    p_client_event_id
  ) RETURNING * INTO v_existing;

  RETURN jsonb_build_object('ok',true,'farm_id',p_farm_id,'status','pending',
    'area_hectares',v_area_ha,'vertices_count',v_vertices,'event_id',v_existing.id);
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'farm evidence idempotency key conflict; retry using the original event ID' USING ERRCODE = '23505';
  WHEN invalid_text_representation OR data_exception THEN
    RAISE EXCEPTION 'farm polygon could not be parsed or validated' USING ERRCODE = '22023';
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_list_pending_farm_boundaries(p_status text DEFAULT 'pending')
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  RETURN gaia_private.admin_list_pending_farm_boundaries(p_status);
END;
$function$;

CREATE OR REPLACE FUNCTION gaia_private.admin_list_pending_farm_boundaries(p_status text DEFAULT 'pending')
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $function$
DECLARE v_rows jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Ministry admin access required' USING ERRCODE = '42501';
  END IF;
  IF p_status NOT IN ('pending','approved','rejected','invalidated','all') THEN
    RAISE EXCEPTION 'invalid boundary status filter' USING ERRCODE = '22023';
  END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.submitted_at DESC NULLS LAST),'[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT ff.id AS farm_id,ff.farmer_user_id,ff.name AS farm_name,
      fr.full_name AS farmer_name,fr.state,fr.lga,fr.registered_by_agent AS agent_id,
      nullif(trim(coalesce(ap.first_name,'')||' '||coalesce(ap.last_name,'')),'') AS agent_name,
      ff.boundary_status AS status,ff.boundary_submitted_at AS submitted_at,
      ff.boundary_verified_at AS reviewed_at,ff.boundary_rejection_reason,
      ff.boundary_invalidated_at,ff.boundary_invalidated_by,ff.boundary_invalidation_reason,
      ff.polygon_area_hectares AS area_hectares,ff.polygon_vertices_count AS vertices_count,
      ff.centroid_lat,ff.centroid_lon,ff.gps_lat,ff.gps_lon,ff.gps_accuracy_m,
      ff.gps_captured_at,ff.is_primary,ff.polygon_geojson,
      coalesce((
        SELECT jsonb_agg(jsonb_build_object(
          'event_id',e.id,'event_type',e.event_type,'status',e.status,
          'actor_role',e.actor_role,'created_at',e.created_at,'notes',e.notes,
          'gps_accuracy_m',e.gps_accuracy_m,'gps_lat',e.gps_lat,'gps_lon',e.gps_lon,
          'polygon_area_hectares',e.polygon_area_hectares,
          'polygon_vertices_count',e.polygon_vertices_count,'evidence',e.evidence
        ) ORDER BY e.created_at ASC,e.id ASC)
        FROM public.gaia_farm_boundary_events e WHERE e.farm_id=ff.id
      ),'[]'::jsonb) AS event_history
    FROM public.farmer_farms ff
    JOIN public.farmer_registry fr ON fr.user_id=ff.farmer_user_id
    LEFT JOIN public.user_profiles ap ON ap.user_id=fr.registered_by_agent
    WHERE p_status='all' OR ff.boundary_status=p_status
    ORDER BY ff.boundary_submitted_at DESC NULLS LAST,ff.created_at DESC
    LIMIT 500
  ) t;
  RETURN v_rows;
END;
$function$;
