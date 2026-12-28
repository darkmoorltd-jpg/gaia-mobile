-- GAIA Driver v1.6.2 — GPS replay ordering, anomaly idempotency and offline evidence integrity.
ALTER TABLE public.gaia_driver_trajectory_events
 DROP CONSTRAINT IF EXISTS gaia_driver_trajectory_events_event_type_check;
ALTER TABLE public.gaia_driver_trajectory_events
 ADD CONSTRAINT gaia_driver_trajectory_events_event_type_check
 CHECK (event_type IN ('route_deviation','implausible_speed','geofence_candidate','out_of_order_location'));
CREATE UNIQUE INDEX IF NOT EXISTS gaia_driver_trajectory_location_event_unique
 ON public.gaia_driver_trajectory_events(location_id,event_type)
 WHERE location_id IS NOT NULL;
CREATE OR REPLACE FUNCTION public.gaia_record_driver_location(
 p_lat numeric,p_lon numeric,p_accuracy_m numeric,p_speed_kmh numeric,p_heading_deg numeric,
 p_recorded_at timestamptz,p_client_event_id text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE
 v_driver uuid:=(SELECT auth.uid()); v_batch uuid; v_unit uuid; v_move uuid;
 v_unit_lat numeric; v_unit_lon numeric; v_radius integer; v_distance numeric;
 v_delayed boolean; v_latest_recorded_at timestamptz; v_location_id bigint;
BEGIN
 IF v_driver IS NULL THEN RAISE EXCEPTION 'authentication required' USING ERRCODE='42501'; END IF;
 IF p_lat IS NULL OR p_lon IS NULL OR p_lat NOT BETWEEN -90 AND 90 OR p_lon NOT BETWEEN -180 AND 180 THEN RAISE EXCEPTION 'invalid coordinates'; END IF;
 IF p_accuracy_m IS NULL OR p_accuracy_m<0 OR p_accuracy_m>200 THEN RAISE EXCEPTION 'GPS accuracy must be between 0 and 200 metres'; END IF;
 IF p_speed_kmh IS NOT NULL AND (p_speed_kmh<0 OR p_speed_kmh>250) THEN RAISE EXCEPTION 'invalid speed'; END IF;
 IF p_heading_deg IS NOT NULL AND (p_heading_deg<0 OR p_heading_deg>=360) THEN RAISE EXCEPTION 'invalid heading'; END IF;
 IF p_recorded_at IS NULL OR p_recorded_at>now()+interval '2 minutes' OR p_recorded_at<now()-interval '24 hours' THEN RAISE EXCEPTION 'location timestamp outside 24-hour recovery window'; END IF;
 IF nullif(trim(coalesce(p_client_event_id,'')),'') IS NULL OR length(p_client_event_id)>160 THEN RAISE EXCEPTION 'client event id required'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.driver_profiles dp WHERE dp.user_id=v_driver AND dp.status IN ('approved','active')) THEN RAISE EXCEPTION 'driver is not approved or active' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.driver_shifts ds WHERE ds.driver_id=v_driver AND ds.ended_at IS NULL) THEN RAISE EXCEPTION 'no active driver shift' USING ERRCODE='42501'; END IF;
 SELECT bm.id,bm.batch_id,bm.warehouse_unit_id INTO v_move,v_batch,v_unit FROM public.batch_movements bm
 WHERE bm.driver_id=v_driver AND bm.status='in_transit' ORDER BY bm.dispatched_at DESC NULLS LAST LIMIT 1;
 SELECT max(dl.recorded_at) INTO v_latest_recorded_at FROM public.driver_locations dl WHERE dl.driver_id=v_driver;
 v_delayed:=p_recorded_at<now()-interval '10 minutes'
   OR (v_latest_recorded_at IS NOT NULL AND p_recorded_at<v_latest_recorded_at-interval '30 seconds');
 INSERT INTO public.driver_locations(driver_id,batch_id,lat,lon,accuracy_m,speed_kmh,heading_deg,recorded_at,client_event_id,is_delayed)
 VALUES(v_driver,v_batch,p_lat,p_lon,p_accuracy_m,p_speed_kmh,p_heading_deg,p_recorded_at,p_client_event_id,v_delayed)
 ON CONFLICT(driver_id,client_event_id) WHERE client_event_id IS NOT NULL DO NOTHING
 RETURNING id INTO v_location_id;
 IF v_location_id IS NULL THEN SELECT dl.id INTO v_location_id FROM public.driver_locations dl WHERE dl.driver_id=v_driver AND dl.client_event_id=p_client_event_id; END IF;
 IF v_delayed AND v_move IS NOT NULL AND v_location_id IS NOT NULL THEN
  INSERT INTO public.gaia_driver_trajectory_events(movement_id,driver_id,location_id,event_type,severity,measured_value,threshold_value,evidence)
  VALUES(v_move,v_driver,v_location_id,'out_of_order_location','warning',
   extract(epoch FROM(coalesce(v_latest_recorded_at,now())-p_recorded_at)),30,
   jsonb_build_object('recorded_at',p_recorded_at,'latest_server_recorded_at',v_latest_recorded_at,
    'delayed_by_age',p_recorded_at<now()-interval '10 minutes',
    'delayed_by_sequence',v_latest_recorded_at IS NOT NULL AND p_recorded_at<v_latest_recorded_at-interval '30 seconds',
    'server_received_at',now()))
  ON CONFLICT(location_id,event_type) WHERE location_id IS NOT NULL DO NOTHING;
 END IF;
 IF v_unit IS NOT NULL THEN SELECT wu.geofence_lat,wu.geofence_lon,wu.geofence_radius_m INTO v_unit_lat,v_unit_lon,v_radius FROM public.warehouse_units wu WHERE wu.id=v_unit; END IF;
 IF v_unit_lat IS NOT NULL AND v_unit_lon IS NOT NULL AND v_radius IS NOT NULL THEN
  v_distance:=6371000*2*asin(sqrt(power(sin(radians((v_unit_lat-p_lat)/2)),2)+cos(radians(p_lat))*cos(radians(v_unit_lat))*power(sin(radians((v_unit_lon-p_lon)/2)),2)));
 END IF;
 RETURN jsonb_build_object('ok',true,'batch_id',v_batch,'duplicate_safe',true,'delayed_evidence',v_delayed,
  'geofence_configured',v_distance IS NOT NULL,'geofence_distance_m',CASE WHEN v_distance IS NULL THEN NULL ELSE round(v_distance)::integer END,
  'geofence_candidate',(NOT v_delayed AND p_accuracy_m<=30 AND v_distance IS NOT NULL AND v_distance<=v_radius),
  'timestamp_sequence_checked',true,'gps_is_cryptographically_attested',false);
END;
$function$;
CREATE OR REPLACE FUNCTION public.gaia_assess_driver_trajectory(p_client_event_id text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE
 v_driver uuid:=(SELECT auth.uid()); v_loc public.driver_locations%ROWTYPE; v_prev public.driver_locations%ROWTYPE;
 v_move uuid; v_route public.gaia_driver_route_baselines%ROWTYPE; v_point jsonb; v_next jsonb;
 v_count int; v_idx int:=0; v_lat numeric; v_lon numeric; v_lat1 numeric; v_lon1 numeric;
 v_lat2 numeric; v_lon2 numeric; v_px numeric; v_py numeric; v_ax numeric; v_ay numeric;
 v_bx numeric; v_by numeric; v_dx numeric; v_dy numeric; v_t numeric; v_dist numeric;
 v_min numeric:=null; v_speed numeric; v_route_flag boolean:=false; v_speed_flag boolean:=false;
BEGIN
 IF v_driver IS NULL THEN RAISE EXCEPTION 'authentication required' USING ERRCODE='42501'; END IF;
 SELECT * INTO v_loc FROM public.driver_locations WHERE driver_id=v_driver AND client_event_id=p_client_event_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'location event not found'; END IF;
 IF v_loc.is_delayed OR v_loc.accuracy_m>50 THEN RETURN jsonb_build_object('assessed',false,'reason','delayed_or_low_quality_gps'); END IF;
 SELECT bm.id INTO v_move FROM public.batch_movements bm WHERE bm.driver_id=v_driver AND bm.status='in_transit' ORDER BY bm.dispatched_at DESC NULLS LAST LIMIT 1;
 IF v_move IS NULL THEN RETURN jsonb_build_object('assessed',false,'reason','no_active_movement'); END IF;
 SELECT * INTO v_prev FROM public.driver_locations dl WHERE dl.driver_id=v_driver AND dl.id<>v_loc.id AND dl.recorded_at<v_loc.recorded_at AND dl.is_delayed=false AND dl.accuracy_m<=50 ORDER BY dl.recorded_at DESC LIMIT 1;
 IF v_prev.id IS NOT NULL AND v_loc.recorded_at-v_prev.recorded_at BETWEEN interval '1 second' AND interval '15 minutes' THEN
  v_speed:=(6371000*2*asin(sqrt(power(sin(radians((v_loc.lat-v_prev.lat)/2)),2)+cos(radians(v_prev.lat))*cos(radians(v_loc.lat))*power(sin(radians((v_loc.lon-v_prev.lon)/2)),2))))/1000/extract(epoch FROM(v_loc.recorded_at-v_prev.recorded_at))*3600;
  IF v_speed>160 THEN
   v_speed_flag:=true;
   INSERT INTO public.gaia_driver_trajectory_events(movement_id,driver_id,location_id,event_type,severity,measured_value,threshold_value,evidence)
   VALUES(v_move,v_driver,v_loc.id,'implausible_speed','high',round(v_speed,2),160,jsonb_build_object('previous_location_id',v_prev.id,'interval_seconds',extract(epoch FROM(v_loc.recorded_at-v_prev.recorded_at))))
   ON CONFLICT(location_id,event_type) WHERE location_id IS NOT NULL DO NOTHING;
  END IF;
 END IF;
 SELECT * INTO v_route FROM public.gaia_driver_route_baselines WHERE movement_id=v_move AND active=true;
 IF v_route.id IS NOT NULL THEN
  v_lat:=v_loc.lat; v_lon:=v_loc.lon; v_px:=v_lon*cos(radians(v_lat))*111320; v_py:=v_lat*110540;
  v_count:=jsonb_array_length(v_route.waypoints);
  FOR v_idx IN 0..v_count-2 LOOP
   v_point:=v_route.waypoints->v_idx; v_next:=v_route.waypoints->(v_idx+1);
   v_lat1:=(v_point->>'lat')::numeric; v_lon1:=(v_point->>'lon')::numeric; v_lat2:=(v_next->>'lat')::numeric; v_lon2:=(v_next->>'lon')::numeric;
   v_ax:=v_lon1*cos(radians(v_lat))*111320; v_ay:=v_lat1*110540; v_bx:=v_lon2*cos(radians(v_lat))*111320; v_by:=v_lat2*110540;
   v_dx:=v_bx-v_ax; v_dy:=v_by-v_ay;
   IF v_dx*v_dx+v_dy*v_dy=0 THEN v_t:=0; ELSE v_t:=greatest(0,least(1,((v_px-v_ax)*v_dx+(v_py-v_ay)*v_dy)/(v_dx*v_dx+v_dy*v_dy))); END IF;
   v_dist:=sqrt(power(v_px-(v_ax+v_t*v_dx),2)+power(v_py-(v_ay+v_t*v_dy),2));
   IF v_min IS NULL OR v_dist<v_min THEN v_min:=v_dist; END IF;
  END LOOP;
  IF v_min>500 THEN
   v_route_flag:=true;
   INSERT INTO public.gaia_driver_trajectory_events(movement_id,driver_id,location_id,event_type,severity,measured_value,threshold_value,evidence)
   VALUES(v_move,v_driver,v_loc.id,'route_deviation','warning',round(v_min,2),500,jsonb_build_object('route_baseline_id',v_route.id,'route_source',v_route.route_source,'gps_accuracy_m',v_loc.accuracy_m))
   ON CONFLICT(location_id,event_type) WHERE location_id IS NOT NULL DO NOTHING;
  END IF;
 END IF;
 IF v_loc.batch_id IS NOT NULL AND EXISTS(
  SELECT 1 FROM public.batch_movements bm JOIN public.warehouse_units wu ON wu.id=bm.warehouse_unit_id
  WHERE bm.id=v_move AND wu.geofence_lat IS NOT NULL AND wu.geofence_lon IS NOT NULL AND wu.geofence_radius_m IS NOT NULL
   AND 6371000*2*asin(sqrt(power(sin(radians((wu.geofence_lat-v_loc.lat)/2)),2)+cos(radians(v_loc.lat))*cos(radians(wu.geofence_lat))*power(sin(radians((wu.geofence_lon-v_loc.lon)/2)),2)))<=wu.geofence_radius_m
 ) THEN
  INSERT INTO public.gaia_driver_trajectory_events(movement_id,driver_id,location_id,event_type,severity,evidence)
  SELECT v_move,v_driver,v_loc.id,'geofence_candidate','info',jsonb_build_object('requires_independent_receiver_acceptance',true)
  WHERE NOT EXISTS(SELECT 1 FROM public.gaia_driver_trajectory_events e WHERE e.location_id=v_loc.id AND e.event_type='geofence_candidate')
  ON CONFLICT(location_id,event_type) WHERE location_id IS NOT NULL DO NOTHING;
 END IF;
 RETURN jsonb_build_object('assessed',true,'route_configured',v_route.id IS NOT NULL,'route_distance_m',CASE WHEN v_min IS NULL THEN NULL ELSE round(v_min)::int END,
  'route_deviation',v_route_flag,'implausible_speed',v_speed_flag,'speed_kmh',CASE WHEN v_speed IS NULL THEN NULL ELSE round(v_speed,2) END,
  'geofence_is_advisory',true,'gps_is_cryptographically_attested',false);
END;
$function$;
REVOKE ALL ON FUNCTION public.gaia_record_driver_location(numeric,numeric,numeric,numeric,numeric,timestamptz,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.gaia_record_driver_location(numeric,numeric,numeric,numeric,numeric,timestamptz,text) TO authenticated,service_role;
REVOKE ALL ON FUNCTION public.gaia_assess_driver_trajectory(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.gaia_assess_driver_trajectory(text) TO authenticated,service_role;
DO $$ BEGIN
 IF has_function_privilege('anon','public.gaia_record_driver_location(numeric,numeric,numeric,numeric,numeric,timestamptz,text)','execute') OR has_function_privilege('anon','public.gaia_assess_driver_trajectory(text)','execute') THEN RAISE EXCEPTION 'anonymous GPS access remains'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_indexes WHERE schemaname='public' AND indexname='gaia_driver_trajectory_location_event_unique') THEN RAISE EXCEPTION 'trajectory event idempotency index missing'; END IF;
END $$;