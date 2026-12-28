create or replace function gaia_private.admin_list_pending_farm_boundaries(p_status text default 'pending')
returns jsonb language plpgsql security definer set search_path=public
as $function$
declare v_rows jsonb;
begin
 if auth.uid() is null or not public.is_admin() then
  raise exception 'Ministry admin access required' using errcode='42501';
 end if;
 if p_status not in ('pending','approved','rejected','all') then
  raise exception 'invalid boundary status filter' using errcode='22023';
 end if;
 select coalesce(jsonb_agg(to_jsonb(t) order by t.submitted_at desc nulls last),'[]'::jsonb)
 into v_rows
 from (
  select ff.id as farm_id,ff.farmer_user_id,ff.name as farm_name,
   fr.full_name as farmer_name,fr.state,fr.lga,fr.registered_by_agent as agent_id,
   nullif(trim(coalesce(ap.first_name,'')||' '||coalesce(ap.last_name,'')),'') as agent_name,
   ff.boundary_status as status,ff.boundary_submitted_at as submitted_at,
   ff.boundary_verified_at as reviewed_at,ff.boundary_rejection_reason,
   ff.polygon_area_hectares as area_hectares,ff.polygon_vertices_count as vertices_count,
   ff.centroid_lat,ff.centroid_lon,ff.gps_lat,ff.gps_lon,ff.gps_accuracy_m,
   ff.gps_captured_at,ff.is_primary,ff.polygon_geojson,
   coalesce((
    select jsonb_agg(jsonb_build_object(
     'event_id',e.id,'event_type',e.event_type,'status',e.status,
     'actor_role',e.actor_role,'created_at',e.created_at,'notes',e.notes,
     'gps_accuracy_m',e.gps_accuracy_m,'gps_lat',e.gps_lat,'gps_lon',e.gps_lon,
     'polygon_area_hectares',e.polygon_area_hectares,
     'polygon_vertices_count',e.polygon_vertices_count,'evidence',e.evidence
    ) order by e.created_at asc,e.id asc)
    from public.gaia_farm_boundary_events e where e.farm_id=ff.id
   ),'[]'::jsonb) as event_history
  from public.farmer_farms ff
  join public.farmer_registry fr on fr.user_id=ff.farmer_user_id
  left join public.user_profiles ap on ap.user_id=fr.registered_by_agent
  where p_status='all' or ff.boundary_status=p_status
  order by ff.boundary_submitted_at desc nulls last,ff.created_at desc
  limit 500
 ) t;
 return v_rows;
end;
$function$;
