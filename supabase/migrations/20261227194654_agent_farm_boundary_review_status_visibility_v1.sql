create or replace function public.agent_list_farmer_farms(p_farmer_id uuid)
returns json language plpgsql security definer set search_path=public as $$
declare v_agent_id uuid:=auth.uid();v_farms json;
begin
 if v_agent_id is null then raise exception 'auth required' using errcode='42501'; end if;
 if not exists(select 1 from public.farmer_registry where user_id=p_farmer_id and registered_by_agent=v_agent_id)
    and not public.is_admin() then raise exception 'not authorised' using errcode='42501'; end if;
 select coalesce(json_agg(row_to_json(t) order by is_primary desc,created_at),'[]'::json)
 into v_farms from (
  select id,name,polygon_geojson,polygon_area_hectares,polygon_perimeter_meters,polygon_vertices_count,
   centroid_lat,centroid_lon,is_primary,created_at,updated_at,boundary_status,boundary_submitted_at,
   boundary_verified_at,boundary_rejection_reason,gps_accuracy_m,gps_captured_at
  from public.farmer_farms where farmer_user_id=p_farmer_id
 ) t;
 return v_farms;
end; $$;
